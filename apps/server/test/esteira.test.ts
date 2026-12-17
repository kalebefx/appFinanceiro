// Esteira 1 da busca (Tarefa 6 da S02): bruto, interpretado, repetidos e o que sumiu (RN20, RN22, RN27).
// Tudo com o Meu Pluggy de mentira: nenhuma chamada sai do computador, nenhum dado real.
import { randomUUID } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { buscarNoBanco } from '../src/banco/esteira/buscar';
import { comandoDesligarBanco, comandoLigarBanco } from '../src/comandos/banco';
import { comandoPerguntarCategoria } from '../src/comandos/revisao';
import { desfazer } from '../src/comandos/desfazer';
import { executarComando } from '../src/comandos/executar';
import { abrirBanco, type Banco } from '../src/db/abrir';
import { ErroApi } from '../src/erros';
import {
  contaFalsa,
  criarPluggyFalso,
  itemFalso,
  transacaoFalsa,
  type PluggyFalso,
  type TransacaoFalsa,
} from './pluggy-falso';

type Linha = Record<string, unknown>;

// O meio-dia de São Paulo (15h UTC) de cada dia de dezembro de 2026.
function dia(d: number, hora = 15): Date {
  return new Date(Date.UTC(2026, 11, d, hora));
}

interface Preparo {
  db: Banco;
  pluggy: PluggyFalso;
}

/**
 * Um banco ligado com a conta corrente `conta-a`, a poupança `conta-b` e o cartão `cartao-a` (fecha dia 3),
 * ligado em `ligadoEm` com os lançamentos desde `dataInicio`.
 */
function preparar(dataInicio = '2026-12-01', ligadoEm = dia(1)): Preparo {
  const db = abrirBanco(':memory:');
  const dados = {
    item: itemFalso('item-a', 'Banco de Mentira'),
    contas: [
      contaFalsa('conta-a', { nome: 'Conta Corrente', saldo_centavos: 100000 }),
      contaFalsa('conta-b', { nome: 'Poupança', saldo_centavos: 5000 }),
      contaFalsa('cartao-a', {
        tipo: 'cartao',
        nome: 'Cartão Roxo',
        saldo_centavos: 0,
        dia_fechamento: 3,
        dia_vencimento: 10,
      }),
    ],
    documento: '12345678909',
  };
  const pluggy = criarPluggyFalso({ itens: { 'item-a': dados } });
  executarComando(
    db,
    comandoLigarBanco(dados, ligadoEm.toISOString().slice(0, 10), {
      agora: ligadoEm.toISOString(),
      hoje: ligadoEm.toISOString().slice(0, 10),
      mes: ligadoEm.toISOString().slice(0, 7),
    }),
    { item_id_pluggy: 'item-a', data_inicio: dataInicio },
    { chave: randomUUID(), quem: 'pessoa' },
  );
  return { db, pluggy };
}

function transacao(t: Partial<TransacaoFalsa> & Pick<TransacaoFalsa, 'id' | 'data_hora'>) {
  return transacaoFalsa({ conta_id: 'conta-a', valor_centavos: -4500, ...t });
}

function todos(db: Banco, sql: string, ...params: unknown[]): Linha[] {
  return db.$client.prepare(sql).all(...params) as Linha[];
}

const lancamentos = (db: Banco) => todos(db, 'SELECT * FROM lancamento ORDER BY id');
const brutos = (db: Banco) => todos(db, 'SELECT * FROM lancamento_bruto ORDER BY id');
const execucoes = (db: Banco) => todos(db, "SELECT * FROM execucao WHERE rotina = 'busca' ORDER BY id");
const operacoesDaBusca = (db: Banco) => todos(db, "SELECT * FROM operacao WHERE quem = 'busca' ORDER BY id");

function lancamentoDoBruto(db: Banco, transacaoId: string): Linha {
  const linha = db.$client
    .prepare(
      `SELECT l.* FROM lancamento l JOIN lancamento_bruto b ON b.id = l.lancamento_bruto_id
       WHERE b.transacao_id_pluggy = ?`,
    )
    .get(transacaoId) as Linha | undefined;
  if (!linha) throw new Error(`Sem lançamento para ${transacaoId}.`);
  return linha;
}

/** A pessoa dá a categoria (como faria pela tela): só para montar o cenário. */
function classificarPelaPessoa(db: Banco, lancamentoId: unknown): number {
  const { id } = db.$client
    .prepare("SELECT id FROM categoria WHERE tipo = 'gasto' ORDER BY id LIMIT 1")
    .get() as {
    id: number;
  };
  db.$client
    .prepare("UPDATE lancamento SET categoria_id = ?, categoria_definida_por = 'pessoa' WHERE id = ?")
    .run(id, lancamentoId);
  return id;
}

function operacaoDe(db: Banco, comando: string): Linha {
  const op = db.$client.prepare('SELECT * FROM operacao WHERE comando = ? ORDER BY id DESC').get(comando) as
    Linha | undefined;
  if (!op) throw new Error(`Sem operação ${comando}.`);
  return op;
}

const pessoa = () => ({ chave: randomUUID(), quem: 'pessoa' as const });

/** A revisão pergunta a categoria (como a IA faria): só para montar o cenário. */
function perguntarCategoria(db: Banco, lancamentoId: unknown): void {
  executarComando(
    db,
    comandoPerguntarCategoria,
    { lancamento_id: Number(lancamentoId), opcoes: ['Comida', 'Outro'], criada_por: 'ia' },
    { chave: randomUUID(), quem: 'ia' },
  );
}

describe('esteira 1: bruto e interpretado', () => {
  test('interpreta: origem banco, a conferir, mês da data, Pix, conta e saldo', async () => {
    const { db, pluggy } = preparar();
    pluggy.cenario.lancamentos = [
      transacao({
        id: 't1',
        data_hora: '2026-12-10T15:00:00.000Z',
        valor_centavos: -4500,
        descricao: 'PADARIA',
      }),
      transacao({ id: 't2', data_hora: '2026-12-11T15:00:00.000Z', valor_centavos: 200000 }),
      transacaoFalsa({
        id: 't3',
        conta_id: 'cartao-a',
        data_hora: '2026-12-12T15:00:00.000Z',
        valor_centavos: -9990,
        cartao: {},
      }),
    ];
    pluggy.cenario.itens['item-a']!.contas[0]!.saldo_centavos = 87650;

    const r = await buscarNoBanco(db, pluggy, dia(16), 'agenda');

    expect(r.novos).toBe(3);
    const [t1, t2, t3] = ['t1', 't2', 't3'].map((t) => lancamentoDoBruto(db, t));
    expect(t1).toMatchObject({
      origem: 'banco',
      sentido: 'sai',
      valor_centavos: 4500,
      data: '2026-12-10',
      mes_caixa: '2026-12',
      descricao: 'PADARIA',
      forma_pagamento: 'pix',
      conferido: 0,
      estado: 'interpretado',
    });
    expect(t1!['conta_banco_id']).not.toBeNull();
    expect(t2).toMatchObject({ sentido: 'entra', valor_centavos: 200000, forma_pagamento: 'pix' });
    // Cartão sem `cartao` cadastrado: fica `outro`, no mês da data, e a revisão pede o cadastro (modelo de dados,
    // item 9; esteira-cartao.test.ts).
    expect(t3).toMatchObject({ sentido: 'sai', forma_pagamento: 'outro', cartao_id: null });

    const conta = db.$client
      .prepare("SELECT * FROM conta_banco WHERE conta_id_pluggy = 'conta-a'")
      .get() as Linha;
    expect(conta['saldo_centavos']).toBe(87650);
    expect(conta['saldo_em']).toBe(dia(16).toISOString());

    const [exec] = execucoes(db);
    expect(exec).toMatchObject({ resultado: 'ok', novos: 3, gatilho: 'agenda', erro: null });
    expect(operacoesDaBusca(db).map((o) => o['comando'])).toEqual([
      'trazer_do_banco',
      'trazer_do_banco',
      'trazer_do_banco',
      'pedir_cadastro_do_cartao',
    ]);
  });

  test('RN27 compra às 22h de 31/01 fica em janeiro', async () => {
    const { db, pluggy } = preparar('2027-01-01', new Date('2027-01-01T15:00:00.000Z'));
    pluggy.cenario.lancamentos = [transacao({ id: 't1', data_hora: '2027-02-01T01:00:00.000Z' })];

    await buscarNoBanco(db, pluggy, new Date('2027-02-01T15:00:00.000Z'), 'agenda');

    expect(lancamentoDoBruto(db, 't1')).toMatchObject({ data: '2027-01-31', mes_caixa: '2027-01' });
    // O bruto guarda o carimbo como veio.
    expect(brutos(db)[0]!['data_hora_pluggy']).toBe('2027-02-01T01:00:00.000Z');
  });

  test('transação antes da data_inicio não entra', async () => {
    const { db, pluggy } = preparar('2026-12-10', dia(15));
    pluggy.cenario.lancamentos = [
      transacao({ id: 'antes', data_hora: '2026-12-09T15:00:00.000Z' }),
      // 01h UTC de 10/12 é 22h de 09/12 em São Paulo: ainda antes da data de início.
      transacao({ id: 'noite-antes', data_hora: '2026-12-10T01:00:00.000Z' }),
      transacao({ id: 'dentro', data_hora: '2026-12-10T15:00:00.000Z' }),
    ];

    await buscarNoBanco(db, pluggy, dia(16), 'agenda');

    expect(brutos(db).map((b) => b['transacao_id_pluggy'])).toEqual(['dentro']);
    expect(lancamentos(db)).toHaveLength(1);
    // Na primeira busca, pede desde a data de início.
    expect(pluggy.chamadas).toContain('lancamentos:conta-a:2026-12-10');
  });

  test('transação de R$ 0,00 grava o bruto e não vira lançamento', async () => {
    const { db, pluggy } = preparar();
    pluggy.cenario.lancamentos = [
      transacao({ id: 'zero', data_hora: '2026-12-10T15:00:00.000Z', valor_centavos: 0 }),
    ];

    const r = await buscarNoBanco(db, pluggy, dia(16), 'agenda');

    expect(brutos(db)).toHaveLength(1);
    expect(lancamentos(db)).toHaveLength(0);
    expect(r.novos).toBe(0);
    expect(execucoes(db)[0]).toMatchObject({ resultado: 'sem_novidade', novos: 0 });
  });

  test('o bruto gravado pela busca não guarda número de cartão nem de conta', async () => {
    const { db, pluggy } = preparar();
    pluggy.cenario.lancamentos = [
      transacao({ id: 't1', data_hora: '2026-12-10T15:00:00.000Z' }),
      transacaoFalsa({
        id: 't2',
        conta_id: 'cartao-a',
        data_hora: '2026-12-10T15:00:00.000Z',
        valor_centavos: -1000,
        cartao: { parcela: { numero: 1, total: 2 } },
      }),
    ];

    await buscarNoBanco(db, pluggy, dia(16), 'agenda');

    for (const b of brutos(db)) {
      expect(b['dados_json']).not.toMatch(/cardNumber|accountNumber|branchNumber/);
    }
  });
});

test('banco religado relê desde a data de início o tempo em que ficou desligado', async () => {
  const { db, pluggy } = preparar();
  await buscarNoBanco(db, pluggy, dia(4), 'agenda');
  const conexao = db.$client.prepare('SELECT id FROM conexao_pluggy').get() as { id: number };
  const momento = (d: Date) => ({
    agora: d.toISOString(),
    hoje: d.toISOString().slice(0, 10),
    mes: '2026-12',
  });
  executarComando(db, comandoDesligarBanco(conexao.id, momento(dia(5))), {}, pessoa());
  pluggy.cenario.lancamentos = [transacao({ id: 'desligado', data_hora: '2026-12-06T15:00:00.000Z' })];
  // Com o banco desligado, a busca roda e dá certo sem ler nada: a última busca boa fica em 18/12.
  await buscarNoBanco(db, pluggy, dia(18), 'agenda');

  const dados = { ...pluggy.cenario.itens['item-a']! };
  executarComando(
    db,
    comandoLigarBanco(dados, '2026-12-20', momento(dia(20))),
    { item_id_pluggy: 'item-a', data_inicio: '2026-12-01' },
    pessoa(),
  );
  pluggy.chamadas.length = 0;
  await buscarNoBanco(db, pluggy, dia(20, 16), 'agenda');

  expect(pluggy.chamadas).toContain('lancamentos:conta-a:2026-12-01');
  expect(lancamentoDoBruto(db, 'desligado')).toMatchObject({ estado: 'interpretado' });
  // Religada, a conta refaz o saldo inicial: o lançamento relido não vira aviso de saldo.
  expect(
    db.$client
      .prepare("SELECT saldo_inicial_centavos FROM conta_banco WHERE conta_id_pluggy = 'conta-a'")
      .get(),
  ).toEqual({ saldo_inicial_centavos: 104500 });
  expect(todos(db, "SELECT id FROM pergunta WHERE chave LIKE 'saldo:%'")).toEqual([]);
});

describe('esteira 1: repetidos (RN20)', () => {
  test('RN20 a mesma transação lida duas vezes grava um bruto e um lançamento', async () => {
    const { db, pluggy } = preparar();
    pluggy.cenario.lancamentos = [transacao({ id: 't1', data_hora: '2026-12-15T13:00:00.000Z' })];

    await buscarNoBanco(db, pluggy, dia(15), 'agenda');
    const segunda = await buscarNoBanco(db, pluggy, dia(16), 'pessoa');

    expect(brutos(db)).toHaveLength(1);
    expect(lancamentos(db)).toHaveLength(1);
    expect(segunda.novos).toBe(0);
    expect(execucoes(db)[1]).toMatchObject({ resultado: 'sem_novidade', gatilho: 'pessoa' });
    // A segunda busca só marca que viu de novo.
    expect(brutos(db)[0]!['visto_por_ultimo_em']).toBe(dia(16).toISOString());
  });

  test('RN20 pendente na segunda e confirmado na terça com outro id: um gasto só', async () => {
    const { db, pluggy } = preparar();
    pluggy.cenario.lancamentos = [
      transacao({ id: 'pendente', data_hora: '2026-12-14T15:00:00.000Z', pendente: true }),
    ];
    await buscarNoBanco(db, pluggy, dia(14, 20), 'agenda');
    const categoria = classificarPelaPessoa(db, lancamentoDoBruto(db, 'pendente')['id']);

    // Na terça, o pendente some e chega o confirmado, com outro id e a data do dia seguinte.
    pluggy.cenario.lancamentos = [transacao({ id: 'confirmado', data_hora: '2026-12-15T10:00:00.000Z' })];
    await buscarNoBanco(db, pluggy, dia(15, 20), 'agenda');

    const pendente = lancamentoDoBruto(db, 'pendente');
    const confirmado = lancamentoDoBruto(db, 'confirmado');
    expect(pendente).toMatchObject({
      estado: 'juntado',
      juntado_com_id: confirmado['id'],
      estado_definido_por: 'regra',
    });
    expect(confirmado).toMatchObject({
      estado: 'interpretado',
      categoria_id: categoria,
      categoria_definida_por: 'pessoa',
    });
    // Um gasto só conta: o confirmado.
    expect(lancamentos(db).filter((l) => l['estado'] === 'interpretado')).toHaveLength(1);

    // Juntar tem Desfazer, e volta os dois lançamentos inteiros.
    desfazer(db, operacaoDe(db, 'juntar_repetido')['id'] as number, pessoa());
    expect(lancamentoDoBruto(db, 'pendente')).toMatchObject({ estado: 'interpretado', juntado_com_id: null });
    expect(lancamentoDoBruto(db, 'confirmado')).toMatchObject({ categoria_id: null });
  });

  test('RN20 a pergunta aberta do pendente passa para o confirmado', async () => {
    const { db, pluggy } = preparar();
    pluggy.cenario.lancamentos = [
      transacao({ id: 'pendente', data_hora: '2026-12-14T15:00:00.000Z', pendente: true }),
    ];
    await buscarNoBanco(db, pluggy, dia(14, 20), 'agenda');
    perguntarCategoria(db, lancamentoDoBruto(db, 'pendente')['id']);

    pluggy.cenario.lancamentos = [transacao({ id: 'confirmado', data_hora: '2026-12-15T10:00:00.000Z' })];
    await buscarNoBanco(db, pluggy, dia(15, 20), 'agenda');

    // Uma pergunta só, e no lançamento que conta: responder classifica o confirmado.
    const perguntas = todos(db, "SELECT * FROM pergunta WHERE tipo = 'categoria'");
    expect(perguntas).toHaveLength(1);
    expect(perguntas[0]).toMatchObject({ lancamento_id: lancamentoDoBruto(db, 'confirmado')['id'] });

    // O Desfazer do juntar devolve a pergunta ao pendente.
    desfazer(db, operacaoDe(db, 'juntar_repetido')['id'] as number, pessoa());
    expect(todos(db, "SELECT * FROM pergunta WHERE tipo = 'categoria'")[0]).toMatchObject({
      lancamento_id: lancamentoDoBruto(db, 'pendente')['id'],
    });
  });

  test('RN20 pendente e confirmado com documentos diferentes não são juntados', async () => {
    const { db, pluggy } = preparar();
    pluggy.cenario.lancamentos = [
      transacao({
        id: 'pendente',
        data_hora: '2026-12-14T15:00:00.000Z',
        pendente: true,
        documento: '11111111000111',
      }),
      transacao({ id: 'outro', data_hora: '2026-12-14T16:00:00.000Z', documento: '22222222000122' }),
    ];
    await buscarNoBanco(db, pluggy, dia(14, 20), 'agenda');

    expect(lancamentos(db).every((l) => l['estado'] === 'interpretado')).toBe(true);
  });

  test('RN20 dois cafés de R$ 5 confirmados no mesmo dia são dois gastos', async () => {
    const { db, pluggy } = preparar();
    pluggy.cenario.lancamentos = [
      transacao({
        id: 'cafe-1',
        data_hora: '2026-12-15T12:00:00.000Z',
        valor_centavos: -500,
        descricao: 'CAFE',
      }),
      transacao({
        id: 'cafe-2',
        data_hora: '2026-12-15T12:30:00.000Z',
        valor_centavos: -500,
        descricao: 'CAFE',
      }),
    ];

    await buscarNoBanco(db, pluggy, dia(15, 20), 'agenda');

    expect(lancamentos(db).map((l) => l['estado'])).toEqual(['interpretado', 'interpretado']);
    expect(operacoesDaBusca(db).some((o) => o['comando'] === 'juntar_repetido')).toBe(false);
  });
});

describe('esteira 1: o que sumiu (RN22)', () => {
  test('RN22 compra pendente cancelada some da conta e avisa se estava classificada', async () => {
    const { db, pluggy } = preparar();
    pluggy.cenario.lancamentos = [
      transacao({
        id: 'cancelada',
        data_hora: '2026-12-14T15:00:00.000Z',
        valor_centavos: -12000,
        pendente: true,
      }),
      transacao({
        id: 'sem-categoria',
        data_hora: '2026-12-14T16:00:00.000Z',
        valor_centavos: -3000,
        pendente: true,
      }),
      transacao({ id: 'fica', data_hora: '2026-12-14T17:00:00.000Z', valor_centavos: -700 }),
    ];
    await buscarNoBanco(db, pluggy, dia(14, 20), 'agenda');
    classificarPelaPessoa(db, lancamentoDoBruto(db, 'cancelada')['id']);

    // Na quarta, as duas pendentes não vêm mais.
    pluggy.cenario.lancamentos = pluggy.cenario.lancamentos.filter((l) => l.id === 'fica');
    await buscarNoBanco(db, pluggy, dia(16), 'agenda');

    const cancelada = lancamentoDoBruto(db, 'cancelada');
    expect(cancelada).toMatchObject({ estado: 'sumiu', estado_definido_por: 'regra' });
    expect(lancamentoDoBruto(db, 'sem-categoria')).toMatchObject({ estado: 'sumiu' });
    expect(lancamentoDoBruto(db, 'fica')).toMatchObject({ estado: 'interpretado' });
    const bruto = brutos(db).find((b) => b['transacao_id_pluggy'] === 'cancelada');
    expect(bruto?.['sumiu_em']).toBe(dia(16).toISOString());

    // Só a classificada pela pessoa avisa.
    const perguntas = todos(db, 'SELECT * FROM pergunta');
    expect(perguntas).toHaveLength(1);
    expect(perguntas[0]).toMatchObject({
      tipo: 'aviso',
      texto: 'A compra de R$ 120 foi cancelada pelo banco.',
      lancamento_id: cancelada['id'],
      criada_por: 'busca',
    });

    // Marcar como "sumiu" tem Desfazer, e o aviso vai junto.
    const op = db.$client
      .prepare("SELECT id FROM operacao WHERE comando = 'marcar_sumiu' ORDER BY id")
      .get() as { id: number };
    desfazer(db, op.id, pessoa());
    expect(lancamentoDoBruto(db, 'cancelada')).toMatchObject({ estado: 'interpretado' });
    expect(todos(db, 'SELECT * FROM pergunta')).toHaveLength(0);

    // A busca seguinte não marca de novo o que a pessoa desfez.
    await buscarNoBanco(db, pluggy, dia(17), 'agenda');
    expect(lancamentoDoBruto(db, 'cancelada')).toMatchObject({ estado: 'interpretado' });
  });

  test('RN22 a pergunta aberta da compra que sumiu sai da revisão', async () => {
    const { db, pluggy } = preparar();
    pluggy.cenario.lancamentos = [
      transacao({ id: 'cancelada', data_hora: '2026-12-14T15:00:00.000Z', pendente: true }),
    ];
    await buscarNoBanco(db, pluggy, dia(14, 20), 'agenda');
    perguntarCategoria(db, lancamentoDoBruto(db, 'cancelada')['id']);

    pluggy.cenario.lancamentos = [];
    await buscarNoBanco(db, pluggy, dia(16), 'agenda');
    expect(lancamentoDoBruto(db, 'cancelada')).toMatchObject({ estado: 'sumiu' });
    expect(todos(db, 'SELECT * FROM pergunta')).toHaveLength(0);

    // O Desfazer traz a pergunta de volta.
    desfazer(db, operacaoDe(db, 'marcar_sumiu')['id'] as number, pessoa());
    expect(todos(db, "SELECT * FROM pergunta WHERE tipo = 'categoria'")).toHaveLength(1);
  });

  test('RN22 lançamento de 10 dias atrás que some continua contando', async () => {
    const { db, pluggy } = preparar();
    pluggy.cenario.lancamentos = [transacao({ id: 'antiga', data_hora: '2026-12-06T15:00:00.000Z' })];
    await buscarNoBanco(db, pluggy, dia(6, 20), 'agenda');
    await buscarNoBanco(db, pluggy, dia(15), 'agenda');

    pluggy.cenario.lancamentos = [];
    await buscarNoBanco(db, pluggy, dia(16), 'agenda');

    expect(lancamentoDoBruto(db, 'antiga')).toMatchObject({ estado: 'interpretado' });
    expect(brutos(db)[0]!['sumiu_em']).toBeNull();
  });

  test('RN22 no cartão relê a fatura aberta inteira', async () => {
    const { db, pluggy } = preparar();
    // O cartão fecha dia 3: em 16/12, a fatura aberta começou em 03/12.
    pluggy.cenario.lancamentos = [
      transacaoFalsa({
        id: 'compra',
        conta_id: 'cartao-a',
        data_hora: '2026-12-05T15:00:00.000Z',
        valor_centavos: -8000,
        cartao: {},
      }),
    ];
    await buscarNoBanco(db, pluggy, dia(5, 20), 'agenda');
    await buscarNoBanco(db, pluggy, dia(15), 'agenda');

    pluggy.cenario.lancamentos = [];
    pluggy.chamadas.length = 0;
    await buscarNoBanco(db, pluggy, dia(16), 'agenda');

    expect(pluggy.chamadas).toContain('lancamentos:cartao-a:2026-12-03');
    expect(pluggy.chamadas).toContain('lancamentos:conta-a:2026-12-09');
    expect(lancamentoDoBruto(db, 'compra')).toMatchObject({ estado: 'sumiu' });
  });
});

describe('esteira 1: tudo ou nada', () => {
  test('busca que falha na segunda conta não grava nada e fica como falhou', async () => {
    const { db, pluggy } = preparar();
    pluggy.cenario.lancamentos = [
      transacao({ id: 'na-a', data_hora: '2026-12-10T15:00:00.000Z' }),
      transacao({ id: 'na-b', conta_id: 'conta-b', data_hora: '2026-12-10T15:00:00.000Z' }),
    ];
    pluggy.cenario.falharNaConta.add('conta-b');

    // Não lança erro: a busca nunca derruba o servidor.
    const r = await buscarNoBanco(db, pluggy, dia(16), 'agenda');

    expect(r.novos).toBe(0);
    expect(brutos(db)).toHaveLength(0);
    expect(lancamentos(db)).toHaveLength(0);
    expect(operacoesDaBusca(db)).toHaveLength(0);
    const [exec] = execucoes(db);
    expect(exec).toMatchObject({ id: r.execucao_id, resultado: 'falhou' });
    expect(String(exec!['erro'])).not.toBe('');
    expect(exec!['fim_em']).not.toBeNull();
    // Nem o saldo muda pela metade.
    const conta = db.$client
      .prepare("SELECT * FROM conta_banco WHERE conta_id_pluggy = 'conta-a'")
      .get() as Linha;
    expect(conta['saldo_em']).toBe(dia(1).toISOString());
  });

  test('a busca seguinte pega o que faltou, sem repetir', async () => {
    const { db, pluggy } = preparar();
    pluggy.cenario.lancamentos = [
      transacao({ id: 'na-a', data_hora: '2026-12-10T15:00:00.000Z' }),
      transacao({ id: 'na-b', conta_id: 'conta-b', data_hora: '2026-12-10T15:00:00.000Z' }),
    ];
    await buscarNoBanco(db, pluggy, dia(11), 'agenda'); // a primeira, que dá certo
    pluggy.cenario.lancamentos.push(
      transacao({ id: 'nova-a', data_hora: '2026-12-12T15:00:00.000Z' }),
      transacao({ id: 'nova-b', conta_id: 'conta-b', data_hora: '2026-12-12T15:00:00.000Z' }),
    );
    pluggy.cenario.falharNaConta.add('conta-b');
    await buscarNoBanco(db, pluggy, dia(12, 20), 'agenda'); // cai no meio

    pluggy.cenario.falharNaConta.clear();
    const r = await buscarNoBanco(db, pluggy, dia(13), 'agenda');

    expect(r.novos).toBe(2);
    expect(
      brutos(db)
        .map((b) => b['transacao_id_pluggy'])
        .sort(),
    ).toEqual(['na-a', 'na-b', 'nova-a', 'nova-b']);
    expect(lancamentos(db)).toHaveLength(4);
    expect(execucoes(db).map((e) => e['resultado'])).toEqual(['ok', 'falhou', 'ok']);
  });

  test('um comando que falha no meio volta a busca inteira', async () => {
    const { db, pluggy } = preparar();
    pluggy.cenario.lancamentos = [
      transacao({ id: 'boa', data_hora: '2026-12-10T15:00:00.000Z', descricao: 'BOA' }),
      transacao({ id: 'quebra', data_hora: '2026-12-11T15:00:00.000Z', descricao: 'QUEBRA' }),
    ];
    // Um defeito de mentira: o banco recusa o segundo lançamento.
    db.$client.exec(`CREATE TRIGGER quebra BEFORE INSERT ON lancamento WHEN NEW.descricao = 'QUEBRA'
      BEGIN SELECT RAISE(ABORT, 'defeito de mentira'); END`);

    const r = await buscarNoBanco(db, pluggy, dia(16), 'agenda');

    expect(brutos(db)).toHaveLength(0);
    expect(lancamentos(db)).toHaveLength(0);
    expect(operacoesDaBusca(db)).toHaveLength(0);
    expect(execucoes(db)[0]).toMatchObject({ id: r.execucao_id, resultado: 'falhou' });
    expect(String(execucoes(db)[0]!['erro'])).toContain('defeito de mentira');
  });

  test('com uma busca rodando, outra dá CONFLITO', async () => {
    const { db, pluggy } = preparar();
    const agora = dia(16).toISOString();
    db.$client
      .prepare(
        `INSERT INTO execucao (criado_em, rotina, gatilho, inicio_em, resultado) VALUES (?, 'busca', 'agenda', ?, 'rodando')`,
      )
      .run(agora, agora);

    await expect(buscarNoBanco(db, pluggy, dia(16), 'pessoa')).rejects.toMatchObject({ codigo: 'CONFLITO' });
    expect(pluggy.chamadas.some((c) => c.startsWith('lancamentos:'))).toBe(false);
  });

  test('nada fica órfão: todo bruto termina com exatamente um lançamento', async () => {
    const { db, pluggy } = preparar();
    pluggy.cenario.lancamentos = [
      transacao({ id: 'pendente', data_hora: '2026-12-14T15:00:00.000Z', pendente: true }),
      transacao({
        id: 'cancelada',
        data_hora: '2026-12-14T15:30:00.000Z',
        valor_centavos: -999,
        pendente: true,
      }),
      transacao({ id: 'normal', data_hora: '2026-12-13T15:00:00.000Z', valor_centavos: 15000 }),
      transacao({ id: 'zero', data_hora: '2026-12-13T16:00:00.000Z', valor_centavos: 0 }),
    ];
    await buscarNoBanco(db, pluggy, dia(14, 20), 'agenda');
    pluggy.cenario.lancamentos = [
      transacao({ id: 'confirmado', data_hora: '2026-12-15T10:00:00.000Z' }),
      transacao({ id: 'normal', data_hora: '2026-12-13T15:00:00.000Z', valor_centavos: 15000 }),
      transacao({ id: 'zero', data_hora: '2026-12-13T16:00:00.000Z', valor_centavos: 0 }),
    ];
    await buscarNoBanco(db, pluggy, dia(16), 'agenda');

    const porBruto = todos(
      db,
      `SELECT b.transacao_id_pluggy AS id, b.valor_centavos AS valor, count(l.id) AS quantos, max(l.estado) AS estado
       FROM lancamento_bruto b LEFT JOIN lancamento l ON l.lancamento_bruto_id = b.id
       GROUP BY b.id ORDER BY b.id`,
    );
    expect(porBruto).toHaveLength(5);
    for (const b of porBruto) {
      // O de R$ 0,00 não mexe em dinheiro: fica só no bruto (decisão de 15/12/2026).
      expect(b['quantos']).toBe(b['valor'] === 0 ? 0 : 1);
    }
    expect(Object.fromEntries(porBruto.map((b) => [b['id'], b['estado']]))).toEqual({
      pendente: 'juntado',
      cancelada: 'sumiu',
      normal: 'interpretado',
      zero: null,
      confirmado: 'interpretado',
    });
  });

  test('desfazer o trazer_do_banco dá CONFLITO', async () => {
    const { db, pluggy } = preparar();
    pluggy.cenario.lancamentos = [transacao({ id: 't1', data_hora: '2026-12-10T15:00:00.000Z' })];
    await buscarNoBanco(db, pluggy, dia(16), 'agenda');

    const op = operacaoDe(db, 'trazer_do_banco');
    let erro: unknown;
    try {
      desfazer(db, op['id'] as number, pessoa());
    } catch (e) {
      erro = e;
    }
    expect(erro).toBeInstanceOf(ErroApi);
    expect(erro).toMatchObject({
      codigo: 'CONFLITO',
      message: 'O que veio do banco não some. Para tirar da conta, exclua o lançamento.',
    });
    expect(lancamentos(db)).toHaveLength(1);
  });
});
