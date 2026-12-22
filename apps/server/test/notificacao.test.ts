// Notificação no celular (Tarefa 11 da S02; RF27, RF46, RF66): a da revisão do dia, uma de falha a mais,
// a assinatura de cada aparelho e o horário em /configuracao. Com um Enviador de mentira: nada sai do computador.
import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { buscarNoBanco } from '../src/banco/esteira/buscar';
import { comandoLigarBanco } from '../src/comandos/banco';
import { executarComando } from '../src/comandos/executar';
import type { Banco } from '../src/db/abrir';
import type { Enviador } from '../src/push/enviar';
import { rodarRevisao } from '../src/revisao/ia-lote';
import { rodarNotificacao } from '../src/rotinas/notificacao';
import { abrirSessaoDeTeste, criarAppDeTeste, pedir } from './ajuda';
import { contaFalsa, criarPluggyFalso, itemFalso, transacaoFalsa } from './pluggy-falso';

type Linha = Record<string, unknown>;

// 16/12/2026 em São Paulo (UTC−3): `as(8)` é 08:00 de lá.
const as = (hora: number, minuto = 0) => new Date(Date.UTC(2026, 11, 16, hora + 3, minuto));
const CHAVE_PUBLICA = 'chave-publica-de-mentira';

function assinatura(nome: string) {
  return {
    endpoint: `https://push.exemplo.test/${nome}`,
    keys: { p256dh: 'p256dh-de-mentira', auth: 'auth' },
  };
}

/** O serviço de push de mentira: guarda o que mandou; os endpoints em `sumidos` respondem 410. */
function enviadorFalso(sumidos: string[] = []) {
  const enviados: { endpoint: string; titulo: string; corpo: string; url: string }[] = [];
  const enviar: Enviador = (a, conteudo) => {
    const { endpoint } = a as { endpoint: string };
    if (sumidos.some((s) => endpoint.endsWith(s))) return Promise.resolve('sumiu');
    enviados.push({ endpoint, ...conteudo });
    return Promise.resolve('ok');
  };
  return { enviar, enviados };
}

/** O app com a chave pública do push e dois aparelhos com a notificação ligada. */
async function preparar() {
  const pronto = await criarAppDeTeste({ chavePublicaPush: CHAVE_PUBLICA, agora: () => as(7) });
  const { app, cookie } = pronto;
  for (const [c, nome] of [
    [cookie, 'celular'],
    [abrirSessaoDeTeste(pronto.db, as(7), 'outro'), 'tablet'],
  ] as const) {
    const r = await pedir(app, 'PUT', '/api/v1/sessao/push', {
      cookie: c,
      corpo: { assinatura: assinatura(nome) },
    });
    expect(r.status).toBe(204);
  }
  // A cópia de segurança das 3h de hoje: sem ela, o aviso do backup mandaria a notificação de falha.
  gravarBackup(pronto.db, as(3), 'ok');
  return pronto;
}

function perguntar(db: Banco, quantas: number) {
  for (let i = 0; i < quantas; i++) {
    db.$client
      .prepare(
        `INSERT INTO pergunta (criado_em, tipo, texto, opcoes_json, chave, criada_por)
         VALUES (?, 'aviso', 'Confira.', '["Ok"]', ?, 'busca')`,
      )
      .run(as(6).toISOString(), `teste:${i}`);
  }
}

function revisaoTerminou(db: Banco, quando: Date) {
  db.$client
    .prepare(
      `INSERT INTO execucao (criado_em, rotina, gatilho, inicio_em, fim_em, resultado)
       VALUES (?, 'revisao', 'agenda', ?, ?, 'ok')`,
    )
    .run(quando.toISOString(), quando.toISOString(), quando.toISOString());
}

const notificacoes = (db: Banco) =>
  db.$client.prepare("SELECT * FROM execucao WHERE rotina = 'notificacao' ORDER BY id").all() as Linha[];

test('RF46 dia sem nada para conferir não manda notificação', async () => {
  const { db } = await preparar();
  revisaoTerminou(db, as(6));
  const { enviar, enviados } = enviadorFalso();

  await rodarNotificacao(db, enviar, as(8));

  expect(enviados).toEqual([]);
  expect(notificacoes(db)).toEqual([]);
});

test('RF27 às 8h com 3 perguntas manda "3 coisas para conferir." para cada aparelho', async () => {
  const { db } = await preparar();
  revisaoTerminou(db, as(6));
  perguntar(db, 3);
  const { enviar, enviados } = enviadorFalso();

  await rodarNotificacao(db, enviar, as(7, 59));
  expect(enviados).toEqual([]);
  await rodarNotificacao(db, enviar, as(8));

  const conteudo = { titulo: 'appFinanceiro', corpo: '3 coisas para conferir.', url: '/?aba=revisao' };
  expect(enviados).toEqual([
    { endpoint: assinatura('celular').endpoint, ...conteudo },
    { endpoint: assinatura('tablet').endpoint, ...conteudo },
  ]);
  expect(notificacoes(db)).toMatchObject([{ resultado: 'ok', novos: 3, gatilho: 'agenda' }]);
});

test('RF27 uma coisa só fica no singular', async () => {
  const { db } = await preparar();
  revisaoTerminou(db, as(6));
  perguntar(db, 1);
  const { enviar, enviados } = enviadorFalso();

  await rodarNotificacao(db, enviar, as(8));

  expect(enviados[0]?.corpo).toBe('1 coisa para conferir.');
});

test('RF27 conta os lançamentos do banco que o Está tudo certo confere, não os que saíram da conta', async () => {
  const { db } = await preparar();
  const dados = {
    item: itemFalso('item-a', 'Banco de Mentira'),
    contas: [contaFalsa('conta-a')],
    documento: null,
  };
  executarComando(
    db,
    comandoLigarBanco(dados, '2026-12-15', {
      agora: as(1).toISOString(),
      hoje: '2026-12-16',
      mes: '2026-12',
    }),
    { item_id_pluggy: 'item-a', data_inicio: '2026-12-15' },
    { chave: randomUUID(), quem: 'pessoa' },
  );
  const pluggy = criarPluggyFalso({ itens: { 'item-a': dados } });
  pluggy.cenario.lancamentos = ['fica', 'conferido', 'sumiu'].map((id, i) =>
    transacaoFalsa({ id, conta_id: 'conta-a', valor_centavos: -4500 - i, data_hora: as(2).toISOString() }),
  );
  await buscarNoBanco(db, pluggy, as(5), 'agenda');
  const marcar = db.$client.prepare(
    `UPDATE lancamento SET conferido = ?, estado = ? WHERE lancamento_bruto_id =
       (SELECT id FROM lancamento_bruto WHERE transacao_id_pluggy = ?)`,
  );
  marcar.run(1, 'interpretado', 'conferido');
  marcar.run(0, 'sumiu', 'sumiu');
  revisaoTerminou(db, as(6));
  const { enviar, enviados } = enviadorFalso();

  await rodarNotificacao(db, enviar, as(8));

  expect(enviados[0]?.corpo).toBe('1 coisa para conferir.');
});

test('a revisão de verdade, sem a IA, libera a notificação do dia', async () => {
  const { db } = await preparar();
  perguntar(db, 2);
  const { enviar, enviados } = enviadorFalso();

  await rodarNotificacao(db, enviar, as(8));
  expect(enviados).toEqual([]);
  await rodarRevisao(db, null, as(9));
  await rodarNotificacao(db, enviar, as(9, 1));

  expect(enviados.map((e) => e.corpo)).toEqual(['2 coisas para conferir.', '2 coisas para conferir.']);
});

test('RF66 horário 21:30 manda às 21:30', async () => {
  const { app, db, cookie } = await preparar();
  const r = await pedir(app, 'PATCH', '/api/v1/configuracao', {
    cookie,
    chave: randomUUID(),
    corpo: { horario_notificacao: '21:30' },
  });
  expect(r.status).toBe(200);
  revisaoTerminou(db, as(6));
  perguntar(db, 2);
  const { enviar, enviados } = enviadorFalso();

  await rodarNotificacao(db, enviar, as(8));
  await rodarNotificacao(db, enviar, as(21, 29));
  expect(enviados).toEqual([]);
  await rodarNotificacao(db, enviar, as(21, 30));
  expect(enviados).toHaveLength(2);
});

test('revisão que termina depois do horário manda quando termina', async () => {
  const { db } = await preparar();
  perguntar(db, 2);
  const { enviar, enviados } = enviadorFalso();

  await rodarNotificacao(db, enviar, as(8));
  expect(enviados).toEqual([]);

  revisaoTerminou(db, as(11));
  await rodarNotificacao(db, enviar, as(11, 1));
  expect(enviados).toHaveLength(2);
});

test('manda uma vez só por dia', async () => {
  const { db } = await preparar();
  revisaoTerminou(db, as(6));
  perguntar(db, 2);
  const { enviar, enviados } = enviadorFalso();

  await rodarNotificacao(db, enviar, as(8));
  await rodarNotificacao(db, enviar, as(8, 1));
  await rodarNotificacao(db, enviar, as(15));
  expect(enviados).toHaveLength(2);

  // No dia seguinte, de novo.
  revisaoTerminou(db, as(30));
  await rodarNotificacao(db, enviar, as(32));
  expect(enviados).toHaveLength(4);
});

test('backup que falhou depois das 8h manda uma notificação a mais, e só uma', async () => {
  const { db } = await preparar();
  revisaoTerminou(db, as(6));
  perguntar(db, 1);
  const { enviar, enviados } = enviadorFalso();

  await rodarNotificacao(db, enviar, as(8));
  expect(enviados).toHaveLength(2);

  gravarBackup(db, as(9), 'falhou');
  await rodarNotificacao(db, enviar, as(9, 1));
  await rodarNotificacao(db, enviar, as(9, 2));
  await rodarNotificacao(db, enviar, as(20));

  expect(enviados.slice(2)).toEqual([
    expect.objectContaining({ corpo: 'A cópia de segurança não roda desde 16/12.', url: '/' }),
    expect.objectContaining({ corpo: 'A cópia de segurança não roda desde 16/12.', url: '/' }),
  ]);
  expect(notificacoes(db)).toHaveLength(2);
});

test('aviso de falha não espera a revisão: num dia sem nada para conferir, avisa depois do horário', async () => {
  const { db } = await preparar();
  gravarBackup(db, as(5), 'falhou');
  const { enviar, enviados } = enviadorFalso();

  await rodarNotificacao(db, enviar, as(7));
  expect(enviados).toEqual([]);
  await rodarNotificacao(db, enviar, as(8));
  expect(enviados.map((e) => e.corpo)).toEqual([
    'A cópia de segurança não roda desde 16/12.',
    'A cópia de segurança não roda desde 16/12.',
  ]);
});

test('assinatura que sumiu é apagada da sessão', async () => {
  const { db } = await preparar();
  revisaoTerminou(db, as(6));
  perguntar(db, 1);
  const { enviar, enviados } = enviadorFalso(['tablet']);

  await rodarNotificacao(db, enviar, as(8));

  expect(enviados.map((e) => e.endpoint)).toEqual([assinatura('celular').endpoint]);
  const assinaturas = db.$client
    .prepare('SELECT push_assinatura_json FROM sessao ORDER BY id')
    .all()
    .map((l) => (l as Linha)['push_assinatura_json']);
  expect(assinaturas).toEqual([JSON.stringify(assinatura('celular')), null]);
});

test('serviço de push fora fica na execução como falhou, sem derrubar nada', async () => {
  const { db } = await preparar();
  revisaoTerminou(db, as(6));
  perguntar(db, 1);
  const enviar: Enviador = () => Promise.reject(new Error('push fora do ar'));

  await rodarNotificacao(db, enviar, as(8));

  expect(notificacoes(db)).toMatchObject([{ resultado: 'falhou', erro: 'push fora do ar', novos: 1 }]);
});

test('trocar o horário não põe as colunas da senha antiga no registro de operações', async () => {
  const { app, db, cookie } = await preparar();
  // Um banco que já existia antes do login com Google ainda tem o hash guardado.
  db.$client.prepare("UPDATE configuracao SET senha_hash = 'hash-antigo'").run();

  const r = await pedir(app, 'PATCH', '/api/v1/configuracao', {
    cookie,
    chave: randomUUID(),
    corpo: { horario_notificacao: '07:15', tema: 'escuro' },
  });

  expect(r.status).toBe(200);
  const { operacao_id, item } = (await r.json()) as { operacao_id: number; item: Linha };
  expect(item).toEqual({ horario_notificacao: '07:15', tema: 'escuro' });
  const itens = db.$client.prepare('SELECT antes_json, depois_json FROM operacao_item').all() as Linha[];
  expect(itens).toHaveLength(1);
  for (const texto of Object.values(itens[0] ?? {})) {
    expect(String(texto)).not.toMatch(/senha|tentativas|bloqueado/);
  }

  // O Desfazer volta o horário e o tema, e não encosta no resto da linha.
  const desfeito = await pedir(app, 'POST', `/api/v1/operacoes/${operacao_id}/desfazer`, {
    cookie,
    chave: randomUUID(),
  });
  expect(desfeito.status).toBe(200);
  expect(await (await pedir(app, 'GET', '/api/v1/configuracao', { cookie })).json()).toEqual({
    horario_notificacao: '08:00',
    tema: 'sistema',
  });
  const { senha_hash } = db.$client.prepare('SELECT senha_hash FROM configuracao').get() as Linha;
  expect(senha_hash).toBe('hash-antigo');
});

test('horário fora do formato dá VALIDACAO', async () => {
  const { app, cookie } = await preparar();

  const r = await pedir(app, 'PATCH', '/api/v1/configuracao', {
    cookie,
    chave: randomUUID(),
    corpo: { horario_notificacao: '25:00' },
  });

  expect(r.status).toBe(400);
});

test('GET /sessao/push devolve a chave pública do servidor', async () => {
  const { app, cookie } = await preparar();

  const r = await pedir(app, 'GET', '/api/v1/sessao/push', { cookie });

  expect(await r.json()).toEqual({ chave_publica: CHAVE_PUBLICA });
});

test('assinatura sem o endereço do serviço de push dá VALIDACAO', async () => {
  const { app, cookie } = await preparar();

  const r = await pedir(app, 'PUT', '/api/v1/sessao/push', {
    cookie,
    corpo: { assinatura: { endpoint: 'http://inseguro.test', keys: { p256dh: 'a', auth: 'b' } } },
  });

  expect(r.status).toBe(400);
});

test('sem as chaves VAPID não manda nada e o estado avisa', async () => {
  const { app, db, cookie } = await criarAppDeTeste({ agora: () => as(9) });
  revisaoTerminou(db, as(6));
  perguntar(db, 1);

  await rodarNotificacao(db, null, as(8));
  expect(notificacoes(db)).toEqual([]);
  expect(await (await pedir(app, 'GET', '/api/v1/sessao/push', { cookie })).json()).toEqual({
    chave_publica: null,
  });
  // Sem banco ligado, sem aviso: só a revisão do banco manda notificação.
  const avisos = async () =>
    ((await (await pedir(app, 'GET', '/api/v1/estado', { cookie })).json()) as { avisos: Linha[] }).avisos;
  expect(await avisos()).not.toContainEqual(expect.objectContaining({ tipo: 'configuracao' }));

  const dados = {
    item: itemFalso('item-a', 'Banco de Mentira'),
    contas: [contaFalsa('conta-a')],
    documento: null,
  };
  executarComando(
    db,
    comandoLigarBanco(dados, '2026-12-16', {
      agora: as(9).toISOString(),
      hoje: '2026-12-16',
      mes: '2026-12',
    }),
    { item_id_pluggy: 'item-a' },
    { chave: randomUUID(), quem: 'pessoa' },
  );
  expect(await avisos()).toContainEqual({
    tipo: 'configuracao',
    mensagem: 'Falta a chave VAPID_CHAVE_PUBLICA no servidor: as notificações não chegam.',
  });
});

function gravarBackup(db: Banco, inicio: Date, resultado: 'ok' | 'falhou') {
  db.$client
    .prepare(
      `INSERT INTO execucao (criado_em, rotina, gatilho, inicio_em, fim_em, resultado, erro)
       VALUES (?, 'backup', 'agenda', ?, ?, ?, ?)`,
    )
    .run(
      inicio.toISOString(),
      inicio.toISOString(),
      inicio.toISOString(),
      resultado,
      resultado === 'falhou' ? 'o Drive não respondeu' : null,
    );
}
