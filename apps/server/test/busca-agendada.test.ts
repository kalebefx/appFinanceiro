// Agendador da busca, "Atualizar agora" e os avisos do banco (Tarefa 9 da S02; RF44, RF59, RF66, RNF11).
// Tudo com o Meu Pluggy de mentira: nenhuma chamada sai do computador, nenhum dado real.
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { comandoLigarBanco } from '../src/comandos/banco';
import { executarComando } from '../src/comandos/executar';
import type { Banco } from '../src/db/abrir';
import type { Rclone } from '../src/rotinas/backup';
import { iniciarAgendador } from '../src/rotinas/agendador';
import { conferirBanco } from '../src/rotinas/busca';
import { criarAppDeTeste, pedir } from './ajuda';
import { contaFalsa, criarPluggyFalso, itemFalso, type PluggyFalso } from './pluggy-falso';

type Linha = Record<string, unknown>;

// 15/12/2026, meio-dia em São Paulo (15h UTC).
const AGORA = new Date('2026-12-15T15:00:00.000Z');
const HORA = 60 * 60 * 1000;
const antes = (horas: number) => new Date(AGORA.getTime() - horas * HORA).toISOString();

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** Um banco ligado ontem, com a conta `conta-a`; a Pluggy diz que atualizou há 3 horas. */
function ligarBanco(db: Banco, pluggy: PluggyFalso, item = itemFalso('item-a', 'Banco de Mentira')) {
  const dados = { item, contas: [contaFalsa('conta-a')], documento: null };
  pluggy.cenario.itens['item-a'] = dados;
  const ontem = antes(24);
  executarComando(
    db,
    comandoLigarBanco(dados, '2026-12-14', { agora: ontem, hoje: '2026-12-14', mes: '2026-12' }),
    { item_id_pluggy: 'item-a', data_inicio: '2026-12-01' },
    { chave: randomUUID(), quem: 'pessoa' },
  );
  return dados;
}

async function preparar(item?: Parameters<typeof itemFalso>[2]) {
  const pluggy = criarPluggyFalso();
  const { app, db, cookie } = await criarAppDeTeste({ pluggy, agora: () => AGORA });
  const dados = ligarBanco(
    db,
    pluggy,
    itemFalso('item-a', 'Banco de Mentira', { ultima_atualizacao_em: antes(3), ...item }),
  );
  return { app, db, cookie, pluggy, dados };
}

const buscas = (db: Banco) =>
  db.$client.prepare("SELECT * FROM execucao WHERE rotina = 'busca' ORDER BY id").all() as Linha[];

function gravarBusca(db: Banco, inicio: string, resultado: 'ok' | 'falhou' | 'rodando') {
  db.$client
    .prepare(
      `INSERT INTO execucao (criado_em, rotina, gatilho, inicio_em, fim_em, resultado, erro)
       VALUES (?, 'busca', 'agenda', ?, ?, ?, ?)`,
    )
    .run(
      inicio,
      inicio,
      resultado === 'rodando' ? null : inicio,
      resultado,
      resultado === 'falhou' ? 'fora' : null,
    );
}

async function avisos(app: Awaited<ReturnType<typeof preparar>>['app'], cookie: string, tipo?: string) {
  const r = await pedir(app, 'GET', '/api/v1/estado', { cookie });
  expect(r.status).toBe(200);
  const corpo = (await r.json()) as { avisos: { tipo: string; mensagem: string }[] } & Linha;
  return { corpo, avisos: tipo ? corpo.avisos.filter((a) => a.tipo === tipo) : corpo.avisos };
}

test('RF66 busca quando a Pluggy atualizou depois da última busca', async () => {
  const { db, pluggy } = await preparar({
    status: 'UPDATED',
    autorizacao_vence_em: '2027-06-01T00:00:00.000Z',
  });
  gravarBusca(db, antes(20), 'ok');

  await conferirBanco(db, { pluggy }, AGORA);

  const [, nova] = buscas(db);
  expect(nova).toMatchObject({ gatilho: 'agenda', resultado: 'sem_novidade' });
  // O que a Pluggy disse do item fica na conexão.
  const conexao = db.$client.prepare('SELECT * FROM conexao_pluggy').get() as Linha;
  expect(conexao).toMatchObject({
    status_pluggy: 'UPDATED',
    ultima_atualizacao_pluggy_em: antes(3),
    autorizacao_vence_em: '2027-06-01T00:00:00.000Z',
  });
});

test('GET /estado diz quando a última busca terminou, e null enquanto ela roda', async () => {
  const { app, db, cookie } = await preparar();
  gravarBusca(db, antes(5), 'ok');
  expect((await avisos(app, cookie)).corpo['ultima_busca']).toEqual({
    inicio_em: antes(5),
    fim_em: antes(5),
    resultado: 'ok',
    erro: null,
  });
  gravarBusca(db, antes(1), 'rodando');
  expect((await avisos(app, cookie)).corpo['ultima_busca']).toMatchObject({
    resultado: 'rodando',
    fim_em: null,
  });
});

test('RF66 não busca de novo se a Pluggy não atualizou', async () => {
  const { db, pluggy } = await preparar();

  await conferirBanco(db, { pluggy }, AGORA);
  await conferirBanco(db, { pluggy }, new Date(AGORA.getTime() + HORA));

  expect(buscas(db)).toHaveLength(1);
});

test('busca e Atualizar agora ao mesmo tempo: o segundo dá CONFLITO', async () => {
  const { app, db, cookie, pluggy } = await preparar();
  // A Pluggy demora: a busca do agendador fica no meio enquanto a pessoa toca em "Atualizar agora".
  let soltar!: () => void;
  const segura = new Promise<void>((r) => (soltar = r));
  const lancamentos = pluggy.lancamentos.bind(pluggy);
  pluggy.lancamentos = async (...args) => {
    await segura;
    return lancamentos(...args);
  };
  const doAgendador = conferirBanco(db, { pluggy }, AGORA);
  await vi.waitFor(() => expect(buscas(db)).toHaveLength(1));

  const r = await pedir(app, 'POST', '/api/v1/banco/atualizar', { cookie });

  expect(r.status).toBe(409);
  expect(await r.json()).toEqual({
    erro: { codigo: 'CONFLITO', mensagem: 'Já tem uma busca no banco rodando. Espere ela terminar.' },
  });
  soltar();
  await doAgendador;
  expect(buscas(db)).toMatchObject([{ gatilho: 'agenda', resultado: 'sem_novidade' }]);
});

test('Atualizar agora responde 202 com a execução e busca por trás, e depois chama a revisão', async () => {
  const aoTerminarBusca = vi.fn(() => Promise.resolve());
  const pluggy = criarPluggyFalso();
  const { app, db, cookie } = await criarAppDeTeste({ pluggy, agora: () => AGORA, aoTerminarBusca });
  ligarBanco(db, pluggy);

  const r = await pedir(app, 'POST', '/api/v1/banco/atualizar', { cookie });

  expect(r.status).toBe(202);
  const { execucao_id } = (await r.json()) as { execucao_id: number };
  await vi.waitFor(() => expect(aoTerminarBusca).toHaveBeenCalledOnce());
  expect(buscas(db)).toMatchObject([{ id: execucao_id, gatilho: 'pessoa', resultado: 'sem_novidade' }]);
});

test('busca presa em rodando vira falhou quando o servidor sobe', async () => {
  const { db, pluggy } = await preparar();
  gravarBusca(db, antes(5), 'rodando');
  db.$client
    .prepare(
      `INSERT INTO execucao (criado_em, rotina, gatilho, inicio_em, resultado) VALUES (?, 'revisao', 'agenda', ?, 'rodando')`,
    )
    .run(antes(5), antes(5));
  vi.spyOn(console, 'error').mockImplementation(() => {});

  const parar = iniciarAgendador(
    db,
    { pastaBackups: tmpdir(), rcloneDestino: 'backup:', pluggy: null },
    () => AGORA,
  );
  parar();

  expect(buscas(db)[0]).toMatchObject({ resultado: 'falhou', erro: 'O servidor parou no meio da busca.' });
  expect(db.$client.prepare("SELECT resultado, erro FROM execucao WHERE rotina = 'revisao'").get()).toEqual({
    resultado: 'falhou',
    erro: 'O servidor parou no meio da revisão.',
  });
  // E não trava a próxima.
  await conferirBanco(db, { pluggy }, AGORA);
  expect(buscas(db)[1]).toMatchObject({ resultado: 'sem_novidade' });
});

test('RF44 busca que falhou vira aviso no estado', async () => {
  const { app, db, cookie, pluggy } = await preparar();
  gravarBusca(db, antes(20), 'ok');
  pluggy.cenario.falharNaConta.add('conta-a');
  vi.spyOn(console, 'error').mockImplementation(() => {});

  expect((await pedir(app, 'POST', '/api/v1/banco/atualizar', { cookie })).status).toBe(202);
  await vi.waitFor(() => expect(buscas(db)[1]?.resultado).toBe('falhou'));

  const { corpo, avisos: doBanco } = await avisos(app, cookie, 'banco');
  expect(doBanco).toEqual([{ tipo: 'banco', mensagem: 'O banco não atualiza desde 14/12.' }]);
  expect(corpo['ultima_busca']).toMatchObject({
    resultado: 'falhou',
    erro: expect.any(String),
    fim_em: expect.any(String),
  });
});

test('RNF11 30 horas sem atualizar vira aviso, mesmo sem erro', async () => {
  const { app, db, cookie } = await preparar();
  gravarBusca(db, antes(29), 'ok');
  expect((await avisos(app, cookie, 'banco')).avisos).toEqual([]);

  // A última busca boa foi há 31 horas.
  db.$client.prepare("UPDATE execucao SET inicio_em = ? WHERE rotina = 'busca'").run(antes(31));
  expect((await avisos(app, cookie, 'banco')).avisos).toEqual([
    { tipo: 'banco', mensagem: 'O banco não atualiza desde 14/12.' },
  ]);
});

test('RNF11 a Pluggy há mais de 30 horas sem atualizar vira aviso, mesmo com a busca em dia', async () => {
  const { app, db, cookie } = await preparar({ ultima_atualizacao_em: antes(40) });
  gravarBusca(db, antes(1), 'ok');

  expect((await avisos(app, cookie, 'banco')).avisos).toEqual([
    { tipo: 'banco', mensagem: 'O banco não atualiza desde 13/12.' },
  ]);
});

test('RF44 o banco que pediu para entrar de novo vira aviso', async () => {
  const { app, db, cookie } = await preparar({ status: 'LOGIN_ERROR' });
  gravarBusca(db, antes(1), 'ok');

  expect((await avisos(app, cookie, 'banco')).avisos).toEqual([
    { tipo: 'banco', mensagem: 'O Banco de Mentira pediu para entrar de novo no Meu Pluggy.' },
  ]);
});

test('RF59 autorização vencendo em 5 dias vira aviso', async () => {
  const { app, db, cookie } = await preparar({ autorizacao_vence_em: '2026-12-20T12:00:00.000Z' });
  gravarBusca(db, antes(1), 'ok');

  expect((await avisos(app, cookie, 'autorizacao')).avisos).toEqual([
    {
      tipo: 'autorizacao',
      mensagem: 'A autorização do Banco de Mentira vence em 5 dias. Renove no Meu Pluggy.',
    },
  ]);
});

test('RF59 autorização com mais de 7 dias não avisa', async () => {
  const { app, db, cookie } = await preparar({ autorizacao_vence_em: '2026-12-23T12:00:00.000Z' });
  gravarBusca(db, antes(1), 'ok');

  expect((await avisos(app, cookie, 'autorizacao')).avisos).toEqual([]);
});

test('RNF11 passou do horário e a revisão de hoje não rodou vira aviso', async () => {
  const { app, db, cookie } = await preparar();
  expect((await avisos(app, cookie, 'revisao')).avisos).toEqual([
    { tipo: 'revisao', mensagem: 'A revisão de hoje não rodou.' },
  ]);

  db.$client
    .prepare(
      `INSERT INTO execucao (criado_em, rotina, gatilho, inicio_em, fim_em, resultado)
       VALUES (?, 'revisao', 'agenda', ?, ?, 'ok')`,
    )
    .run(antes(2), antes(2), antes(2));
  const { corpo, avisos: daRevisao } = await avisos(app, cookie, 'revisao');
  expect(daRevisao).toEqual([]);
  expect(corpo['ultima_revisao']).toMatchObject({ resultado: 'ok' });
});

test('sem banco ligado, nada de aviso do banco nem da revisão', async () => {
  const { app, cookie } = await criarAppDeTeste({ pluggy: criarPluggyFalso(), agora: () => AGORA });

  const { corpo, avisos: todos } = await avisos(app, cookie);
  expect(todos.filter((a) => a.tipo !== 'backup')).toEqual([]);
  expect(corpo).toMatchObject({ ultima_busca: null, ultima_revisao: null });
});

test('conta nova que a Pluggy passa a mandar vira aviso na revisão, uma vez só', async () => {
  const { db, pluggy, dados } = await preparar();
  dados.contas.push(contaFalsa('conta-nova', { nome: 'Poupança' }));

  await conferirBanco(db, { pluggy }, AGORA);
  dados.item.ultima_atualizacao_em = new Date(AGORA.getTime() + HORA).toISOString();
  await conferirBanco(db, { pluggy }, new Date(AGORA.getTime() + 2 * HORA));

  const perguntas = db.$client.prepare('SELECT tipo, texto, chave, criada_por FROM pergunta').all();
  expect(perguntas).toEqual([
    {
      tipo: 'aviso',
      texto:
        'O Banco de Mentira mandou uma conta nova, Poupança. Para ela entrar, desligue e ligue o banco de novo.',
      chave: 'conta_nova:conta-nova',
      criada_por: 'busca',
    },
  ]);
});

test('a Pluggy fora na conferência não derruba nada e fica no log', async () => {
  const { db, pluggy } = await preparar();
  pluggy.cenario.fora = true;
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});

  await conferirBanco(db, { pluggy }, AGORA);

  expect(buscas(db)).toEqual([]);
  expect(log).toHaveBeenCalled();
});

test('o agendador confere o banco de hora em hora e o desligar limpa o relógio', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  const { db, pluggy } = await preparar();
  // Meio-dia: o backup do dia também tenta, e falha sem Drive; aqui só a conferência do banco importa.
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const pasta = mkdtempSync(join(tmpdir(), 'appfinanceiro-backup-'));
  let agora = AGORA;
  const parar = iniciarAgendador(
    db,
    { pastaBackups: pasta, rcloneDestino: 'backup:', pluggy, rclone: rcloneQueNaoCopia() },
    () => agora,
  );

  await vi.advanceTimersByTimeAsync(60_000);
  await vi.waitFor(() => expect(buscas(db)).toHaveLength(1));
  const itens = () => pluggy.chamadas.filter((c) => c.startsWith('item:')).length;
  expect(itens()).toBe(1);

  agora = new Date(AGORA.getTime() + 30 * 60_000);
  await vi.advanceTimersByTimeAsync(30 * 60_000);
  expect(itens()).toBe(1);

  agora = new Date(AGORA.getTime() + HORA + 60_000);
  await vi.advanceTimersByTimeAsync(31 * 60_000);
  await vi.waitFor(() => expect(itens()).toBe(2));

  parar();
  expect(vi.getTimerCount()).toBe(0);
  rmSync(pasta, { recursive: true, force: true });
});

test('o backup continua rodando às 3h', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  const pasta = mkdtempSync(join(tmpdir(), 'appfinanceiro-backup-'));
  const { db, pluggy } = await preparar();
  const enviados: string[] = [];
  const rclone: Rclone = {
    tipoDoRemoto: () => Promise.resolve('crypt'),
    copiar: (_origem, destino) => Promise.resolve(void enviados.push(destino)),
    listar: () => Promise.resolve([]),
    apagar: () => Promise.resolve(),
  };
  const parar = iniciarAgendador(
    db,
    { pastaBackups: pasta, rcloneDestino: 'backup:', pluggy, rclone },
    () => new Date('2026-12-15T06:00:00.000Z'),
  );

  await vi.advanceTimersByTimeAsync(60_000);
  // Depois da cópia, o teste de restauração tenta baixar o que subiu (restauracao.test.ts).
  await vi.waitFor(() => expect(enviados[0]).toBe('backup:diario/2026-12-15.db'));
  parar();
  rmSync(pasta, { recursive: true, force: true });
});

function rcloneQueNaoCopia(): Rclone {
  return {
    tipoDoRemoto: () => Promise.resolve('crypt'),
    copiar: () => Promise.reject(new Error('sem Drive no teste')),
    listar: () => Promise.resolve([]),
    apagar: () => Promise.resolve(),
  };
}
