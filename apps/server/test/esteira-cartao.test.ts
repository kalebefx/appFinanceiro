// Esteira 2 da busca (Tarefa 7 da S02): compra no cartão, transferência, fatura e parcela (RN08–RN10, RN19, RN21).
// Tudo com o Meu Pluggy de mentira: nenhuma chamada sai do computador, nenhum dado real.
import { randomUUID } from 'node:crypto';
import { detalharMes } from '@appfinanceiro/core';
import { describe, expect, test } from 'vitest';
import { buscarNoBanco } from '../src/banco/esteira/buscar';
import { comandoLigarBanco } from '../src/comandos/banco';
import { comandoCriar } from '../src/comandos/cadastro';
import { cadastroCartoes } from '../src/comandos/cartoes';
import { cadastroComprasParceladas } from '../src/comandos/compras-parceladas';
import { desfazer } from '../src/comandos/desfazer';
import { executarComando } from '../src/comandos/executar';
import { abrirBanco, type Banco } from '../src/db/abrir';
import { carregarDadosSobra } from '../src/sobra/carregar';
import {
  contaFalsa,
  criarPluggyFalso,
  itemFalso,
  transacaoFalsa,
  type ItemDoFalso,
  type PluggyFalso,
  type TransacaoFalsa,
} from './pluggy-falso';

type Linha = Record<string, unknown>;

// O CPF de mentira de quem usa o app: o titular das duas conexões.
const TITULAR = '12345678909';
const PAGAMENTO_DE_CARTAO = 'Credit card payment';

// Fecha dia 25 e vence dia 5 (o exemplo da RN08).
const NUBANK = { apelido: 'Nubank', dia_fechamento: 25, dia_vencimento: 5 };

/** O meio-dia de São Paulo (15h UTC) de um dia `AAAA-MM-DD`. */
const meioDia = (data: string) => `${data}T15:00:00.000Z`;
const quando = (data: string) => new Date(meioDia(data));

interface Preparo {
  db: Banco;
  pluggy: PluggyFalso;
}

/**
 * Dois bancos ligados em 01/01/2027, com os lançamentos desde essa data: o Inter, com a conta `inter-cc`, e o
 * Nubank, com a conta `nu-cc` e o cartão `nu-cartao`.
 */
function preparar(): Preparo {
  const db = abrirBanco(':memory:');
  const itens: Record<string, ItemDoFalso> = {
    'item-inter': {
      item: itemFalso('item-inter', 'Inter'),
      contas: [contaFalsa('inter-cc', { nome: 'Conta Inter' })],
      documento: TITULAR,
    },
    'item-nubank': {
      item: itemFalso('item-nubank', 'Nubank'),
      contas: [
        contaFalsa('nu-cc', { nome: 'Conta Nubank' }),
        contaFalsa('nu-cartao', {
          tipo: 'cartao',
          nome: 'Nubank Mastercard',
          saldo_centavos: 0,
          dia_fechamento: 25,
          dia_vencimento: 5,
        }),
      ],
      documento: TITULAR,
    },
  };
  const pluggy = criarPluggyFalso({ itens });
  for (const [itemId, dados] of Object.entries(itens)) {
    executarComando(
      db,
      comandoLigarBanco(dados, '2027-01-01', momento('2027-01-01')),
      { item_id_pluggy: itemId, data_inicio: '2027-01-01' },
      pessoa(),
    );
  }
  return { db, pluggy };
}

function momento(hoje: string) {
  return { agora: meioDia(hoje), hoje, mes: hoje.slice(0, 7) };
}

const pessoa = () => ({ chave: randomUUID(), quem: 'pessoa' as const });

function contaBanco(db: Banco, contaIdPluggy: string): number {
  const { id } = db.$client
    .prepare('SELECT id FROM conta_banco WHERE conta_id_pluggy = ?')
    .get(contaIdPluggy) as { id: number };
  return id;
}

function cadastrarCartao(
  db: Banco,
  cartao: object = { ...NUBANK, conta_banco_id: contaBanco(db, 'nu-cartao') },
) {
  const r = executarComando(db, comandoCriar(cadastroCartoes, momento('2027-01-01')), cartao, pessoa());
  return r.resultado['id'] as number;
}

/** Uma transação na data `data`, ao meio-dia de São Paulo. */
function transacao(t: Omit<TransacaoFalsa, 'data_hora'> & { data: string }) {
  const { data, ...resto } = t;
  return transacaoFalsa({ ...resto, data_hora: meioDia(data) });
}

/** Uma compra no cartão do Nubank. */
function compra(id: string, data: string, valor: number, cartao: TransacaoFalsa['cartao'] = {}) {
  return transacao({ id, conta_id: 'nu-cartao', data, valor_centavos: -valor, cartao });
}

function todos(db: Banco, sql: string, ...params: unknown[]): Linha[] {
  return db.$client.prepare(sql).all(...params) as Linha[];
}

const perguntas = (db: Banco, tipo: string) =>
  todos(db, 'SELECT * FROM pergunta WHERE tipo = ? ORDER BY id', tipo);

function lancamentoDe(db: Banco, transacaoId: string): Linha {
  const linha = db.$client
    .prepare(
      `SELECT l.* FROM lancamento l JOIN lancamento_bruto b ON b.id = l.lancamento_bruto_id
       WHERE b.transacao_id_pluggy = ?`,
    )
    .get(transacaoId) as Linha | undefined;
  if (!linha) throw new Error(`Sem lançamento para ${transacaoId}.`);
  return linha;
}

function operacaoDe(db: Banco, comando: string): Linha {
  const op = db.$client.prepare('SELECT * FROM operacao WHERE comando = ? ORDER BY id DESC').get(comando) as
    Linha | undefined;
  if (!op) throw new Error(`Sem operação ${comando}.`);
  return op;
}

async function buscar(p: Preparo, hoje: string): Promise<void> {
  const r = await buscarNoBanco(p.db, p.pluggy, quando(hoje), 'agenda');
  const execucao = p.db.$client
    .prepare('SELECT resultado, erro FROM execucao WHERE id = ?')
    .get(r.execucao_id);
  expect(execucao).not.toMatchObject({ resultado: 'falhou' });
}

describe('RN19 transferência entre contas próprias', () => {
  test('RN19 Pix de R$ 500 do Inter para o Nubank: os dois lados ficam fora da conta', async () => {
    const p = preparar();
    p.pluggy.cenario.lancamentos = [
      transacao({
        id: 'sai',
        conta_id: 'inter-cc',
        data: '2027-01-10',
        valor_centavos: -50000,
        documento: TITULAR,
      }),
      transacao({
        id: 'entra',
        conta_id: 'nu-cc',
        data: '2027-01-10',
        valor_centavos: 50000,
        documento: TITULAR,
      }),
    ];

    await buscar(p, '2027-01-11');

    for (const lado of ['sai', 'entra']) {
      expect(lancamentoDe(p.db, lado)).toMatchObject({
        estado: 'fora_da_conta',
        motivo_fora: 'transferencia',
        estado_definido_por: 'regra',
      });
    }
    expect(operacaoDe(p.db, 'separar_transferencia')['quem']).toBe('busca');
    // As duas contas são conectadas: o dinheiro só mudou de bolso, e não há o que perguntar.
    expect(perguntas(p.db, 'transferencia_propria')).toEqual([]);
  });

  test('RN19 Pix para o próprio CPF em conta não conectada fica fora e pergunta uma vez', async () => {
    const p = preparar();
    p.pluggy.cenario.lancamentos = [
      transacao({
        id: 'pix',
        conta_id: 'inter-cc',
        data: '2027-01-10',
        valor_centavos: -30000,
        documento: TITULAR,
      }),
    ];

    await buscar(p, '2027-01-11');
    await buscar(p, '2027-01-12');

    const pix = lancamentoDe(p.db, 'pix');
    expect(pix).toMatchObject({ estado: 'fora_da_conta', motivo_fora: 'transferencia' });
    const lista = perguntas(p.db, 'transferencia_propria');
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({
      lancamento_id: pix['id'],
      texto: 'A transferência de R$ 300 foi para outra conta sua?',
      opcoes_json: JSON.stringify(['É minha', 'Foi gasto']),
      criada_por: 'busca',
      resposta: null,
    });

    // Desfazer devolve o Pix para a conta e leva a pergunta junto.
    desfazer(p.db, operacaoDe(p.db, 'separar_transferencia')['id'] as number, pessoa());
    expect(lancamentoDe(p.db, 'pix')).toMatchObject({ estado: 'interpretado', motivo_fora: null });
    expect(perguntas(p.db, 'transferencia_propria')).toEqual([]);
  });

  test('RN19 Pix para outra pessoa com o mesmo nome conta como gasto', async () => {
    const p = preparar();
    p.pluggy.cenario.lancamentos = [
      transacao({
        id: 'pix',
        conta_id: 'inter-cc',
        data: '2027-01-10',
        valor_centavos: -30000,
        documento: '98765432100',
        nome: 'Pessoa de Mentira',
      }),
    ];

    await buscar(p, '2027-01-11');

    expect(lancamentoDe(p.db, 'pix')).toMatchObject({ estado: 'interpretado', motivo_fora: null });
    expect(perguntas(p.db, 'transferencia_propria')).toEqual([]);
  });

  test('RN19 transferência que a Pluggy marca como da mesma pessoa fica fora da conta', async () => {
    const p = preparar();
    p.pluggy.cenario.lancamentos = [
      transacao({
        id: 'ted',
        conta_id: 'inter-cc',
        data: '2027-01-10',
        valor_centavos: -20000,
        documento: null,
        categoria: 'Same person transfer - TED',
      }),
    ];

    await buscar(p, '2027-01-11');

    expect(lancamentoDe(p.db, 'ted')).toMatchObject({
      estado: 'fora_da_conta',
      motivo_fora: 'transferencia',
    });
    expect(perguntas(p.db, 'transferencia_propria')).toEqual([]);
  });
});

describe('RN08 compra do banco no cartão', () => {
  test('RN08 compra do banco em 25/01 pesa em março', async () => {
    const p = preparar();
    const cartaoId = cadastrarCartao(p.db);
    p.pluggy.cenario.lancamentos = [compra('c24', '2027-01-24', 10000), compra('c25', '2027-01-25', 10000)];

    await buscar(p, '2027-01-26');

    expect(lancamentoDe(p.db, 'c24')).toMatchObject({
      forma_pagamento: 'cartao',
      cartao_id: cartaoId,
      mes_caixa: '2027-02',
    });
    expect(lancamentoDe(p.db, 'c25')).toMatchObject({ cartao_id: cartaoId, mes_caixa: '2027-03' });
    expect(operacaoDe(p.db, 'compra_no_cartao')['quem']).toBe('busca');
  });

  test('RN08 vencimento que a Pluggy manda vale mais que a conta', async () => {
    const p = preparar();
    cadastrarCartao(p.db);
    // Pela conta, a compra de 25/01 cairia em março; o banco diz que a fatura dela vence em 05/02.
    p.pluggy.cenario.lancamentos = [compra('c25', '2027-01-25', 10000, { fatura_vencimento: '2027-02-05' })];

    await buscar(p, '2027-01-26');

    expect(lancamentoDe(p.db, 'c25')['mes_caixa']).toBe('2027-02');
  });

  test('RN08 estorno no cartão volta na fatura, não vira entrada no mês da data', async () => {
    const p = preparar();
    const cartaoId = cadastrarCartao(p.db);
    // A compra de 10/01 e o estorno dela em 20/01: os dois na fatura que vence em 05/02.
    p.pluggy.cenario.lancamentos = [
      compra('c10', '2027-01-10', 10000),
      transacao({
        id: 'estorno',
        conta_id: 'nu-cartao',
        data: '2027-01-20',
        valor_centavos: 10000,
        cartao: {},
      }),
    ];

    await buscar(p, '2027-01-21');

    expect(lancamentoDe(p.db, 'estorno')).toMatchObject({
      sentido: 'entra',
      cartao_id: cartaoId,
      mes_caixa: '2027-02',
    });
    const livre = (mes: string) => detalharMes(carregarDadosSobra(p.db, '2027-01-21'), mes).livre_centavos;
    // Antes, o estorno era R$ 100 de entrada em janeiro, e fevereiro ficava com a compra inteira.
    expect(livre('2027-01')).toBe(0);
    expect(livre('2027-02')).toBe(0);
  });

  test('cartão sem cadastro: compra no mês da data e pede o cadastro uma vez', async () => {
    const p = preparar();
    p.pluggy.cenario.lancamentos = [compra('c1', '2027-01-25', 10000), compra('c2', '2027-01-26', 5000)];

    await buscar(p, '2027-01-27');
    p.pluggy.cenario.lancamentos.push(compra('c3', '2027-01-27', 2000));
    await buscar(p, '2027-01-28');

    for (const c of ['c1', 'c2', 'c3']) {
      expect(lancamentoDe(p.db, c)).toMatchObject({
        forma_pagamento: 'outro',
        cartao_id: null,
        mes_caixa: '2027-01',
      });
    }
    const avisos = perguntas(p.db, 'aviso');
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatchObject({
      chave: `cartao_sem_cadastro:${contaBanco(p.db, 'nu-cartao')}`,
      texto: 'Cadastre o cartão Nubank Mastercard para as compras caírem no mês certo.',
      criada_por: 'busca',
    });
  });
});

describe('RN10 pagamento da fatura', () => {
  // R$ 800 em compras na fatura que vence em 05/02 (fecha 25/01).
  const comprasDeJaneiro = () => [compra('c1', '2027-01-12', 50000), compra('c2', '2027-01-20', 30000)];

  function pagamento(valor: number) {
    return transacao({
      id: 'pagamento',
      conta_id: 'inter-cc',
      data: '2027-02-05',
      valor_centavos: -valor,
      documento: '18236120000158',
      categoria: PAGAMENTO_DE_CARTAO,
    });
  }

  test('RN10 pagamento de R$ 950 fica fora da conta e só R$ 150 contam', async () => {
    const p = preparar();
    const cartaoId = cadastrarCartao(p.db);
    p.pluggy.cenario.lancamentos = [
      ...comprasDeJaneiro(),
      pagamento(95000),
      // O mesmo dinheiro chegando no cartão: só mudou de bolso.
      transacao({
        id: 'credito',
        conta_id: 'nu-cartao',
        data: '2027-02-05',
        valor_centavos: 95000,
        categoria: PAGAMENTO_DE_CARTAO,
        cartao: {},
      }),
    ];

    await buscar(p, '2027-02-06');

    expect(lancamentoDe(p.db, 'pagamento')).toMatchObject({
      estado: 'fora_da_conta',
      motivo_fora: 'fatura',
      fatura_cartao_id: cartaoId,
      fatura_mes: '2027-02',
      mes_caixa: '2027-02',
      ligacao_definida_por: 'regra',
    });
    expect(operacaoDe(p.db, 'ligar_fatura')['quem']).toBe('busca');
    expect(lancamentoDe(p.db, 'credito')).toMatchObject({
      estado: 'fora_da_conta',
      motivo_fora: 'transferencia',
    });

    const linhas = detalharMes(carregarDadosSobra(p.db, '2027-02-06'), '2027-02').linhas;
    expect(linhas.find((l) => l.tipo === 'fatura_sem_registro')).toMatchObject({
      previsto_centavos: 15000,
      estado: 'a_conferir',
    });
    const avisos = perguntas(p.db, 'aviso');
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatchObject({
      chave: `fatura_sem_registro:${cartaoId}:2027-02`,
      texto: 'R$ 150 da fatura do Nubank sem compras registradas.',
    });
    // As compras (R$ 800) e a parte sem registro (R$ 150): o pagamento não conta de novo.
    expect(linhas.find((l) => l.tipo === 'dia_a_dia')?.real_centavos).toBe(95000);
  });

  test('RN10 fatura com estorno: o aviso e a parte sem registro saem das compras já descontadas', async () => {
    const p = preparar();
    const cartaoId = cadastrarCartao(p.db);
    // R$ 800 em compras, R$ 100 de estorno na mesma fatura e R$ 950 pagos: R$ 250 sem registro.
    p.pluggy.cenario.lancamentos = [
      ...comprasDeJaneiro(),
      transacao({
        id: 'estorno',
        conta_id: 'nu-cartao',
        data: '2027-01-22',
        valor_centavos: 10000,
        cartao: {},
      }),
      pagamento(95000),
    ];

    await buscar(p, '2027-02-06');

    expect(lancamentoDe(p.db, 'estorno')).toMatchObject({ cartao_id: cartaoId, mes_caixa: '2027-02' });
    const fevereiro = detalharMes(carregarDadosSobra(p.db, '2027-02-06'), '2027-02');
    expect(fevereiro.entradas_certas_centavos).toBe(0);
    expect(fevereiro.linhas.find((l) => l.tipo === 'fatura_sem_registro')?.real_centavos).toBe(25000);
    expect(perguntas(p.db, 'aviso')).toEqual([
      expect.objectContaining({ texto: 'R$ 250 da fatura do Nubank sem compras registradas.' }),
    ]);
    // Sai o que foi pago: R$ 800 − R$ 100 das compras + R$ 250 sem registro.
    expect(fevereiro.linhas.find((l) => l.tipo === 'dia_a_dia')?.real_centavos).toBe(95000);
  });

  test('RN10 com dois cartões, vale o que tem o total mais perto do valor pago', async () => {
    const p = preparar();
    const nubank = cadastrarCartao(p.db);
    cadastrarCartao(p.db, { apelido: 'Outro', dia_fechamento: 28, dia_vencimento: 7 });
    p.pluggy.cenario.lancamentos = [...comprasDeJaneiro(), pagamento(95000)];

    await buscar(p, '2027-02-06');

    expect(lancamentoDe(p.db, 'pagamento')).toMatchObject({
      fatura_cartao_id: nubank,
      fatura_mes: '2027-02',
    });
    expect(perguntas(p.db, 'ligacao')).toEqual([]);
  });

  test('RN10 com dois cartões, o pagamento sem cartão claro vira pergunta', async () => {
    const p = preparar();
    cadastrarCartao(p.db);
    cadastrarCartao(p.db, { apelido: 'Outro', dia_fechamento: 28, dia_vencimento: 7 });
    // Nenhuma compra registrada em nenhum dos dois: os dois estão igualmente perto.
    p.pluggy.cenario.lancamentos = [pagamento(95000)];

    await buscar(p, '2027-02-06');

    const pago = lancamentoDe(p.db, 'pagamento');
    // Até a pessoa responder, o valor inteiro conta, a conferir (RN10).
    expect(pago).toMatchObject({ estado: 'interpretado', fatura_cartao_id: null });
    const lista = perguntas(p.db, 'ligacao');
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject({
      lancamento_id: pago['id'],
      texto: 'O pagamento de fatura de R$ 950 é de qual cartão?',
      opcoes_json: JSON.stringify(['Nubank', 'Outro']),
      entrada_id: null,
      conta_fixa_id: null,
    });
  });
});

describe('RN09 parcela que vem do banco', () => {
  test('RN09 parcela pendente que confirma com o mesmo id liga na compra', async () => {
    const p = preparar();
    cadastrarCartao(p.db);
    const parcela = compra('parcela', '2027-01-10', 20000, { parcela: { numero: 3, total: 5 } });
    p.pluggy.cenario.lancamentos = [{ ...parcela, pendente: true }];

    await buscar(p, '2027-01-11');
    // Pendente é provisório (RN20): ainda sem compra parcelada.
    expect(lancamentoDe(p.db, 'parcela')['compra_parcelada_id']).toBeNull();

    p.pluggy.cenario.lancamentos = [parcela];
    await buscar(p, '2027-01-12');

    expect(lancamentoDe(p.db, 'parcela')).toMatchObject({ numero_parcela: 3, mes_caixa: '2027-02' });
    expect(todos(p.db, 'SELECT id FROM compra_parcelada')).toHaveLength(1);
  });

  test('RN09 duas compras iguais no mesmo cartão: cada parcela liga numa compra', async () => {
    const p = preparar();
    const cartaoId = cadastrarCartao(p.db);
    const fone = {
      descricao: 'Fone',
      numero_parcelas: 3,
      total_centavos: 30000,
      cartao_id: cartaoId,
      data_compra: '2026-12-10',
    };
    for (let i = 0; i < 2; i++) {
      executarComando(p.db, comandoCriar(cadastroComprasParceladas, momento('2027-01-01')), fone, pessoa());
    }
    p.pluggy.cenario.lancamentos = [
      compra('p-a', '2027-01-10', 10000, { parcela: { numero: 2, total: 3 } }),
      compra('p-b', '2027-01-10', 10000, { parcela: { numero: 2, total: 3 } }),
    ];

    await buscar(p, '2027-01-11');

    const compras = [lancamentoDe(p.db, 'p-a'), lancamentoDe(p.db, 'p-b')].map(
      (l) => l['compra_parcelada_id'],
    );
    expect(new Set(compras).size).toBe(2);
  });

  test('RN09 parcela 3 de 5 sem cadastro cria a compra e liga na parcela 3', async () => {
    const p = preparar();
    const cartaoId = cadastrarCartao(p.db);
    // Compra de 10/01: a fatura vence em 05/02, então a parcela 3 pesa em fevereiro e a 1ª pesou em dezembro.
    p.pluggy.cenario.lancamentos = [
      compra('parcela', '2027-01-10', 20000, { parcela: { numero: 3, total: 5 } }),
    ];

    await buscar(p, '2027-01-11');

    const compras = todos(p.db, 'SELECT * FROM compra_parcelada');
    expect(compras).toHaveLength(1);
    expect(compras[0]).toMatchObject({
      cartao_id: cartaoId,
      numero_parcelas: 5,
      valor_parcela_centavos: 20000,
      primeira_parcela_centavos: 20000,
      primeiro_mes: '2026-12',
    });
    expect(lancamentoDe(p.db, 'parcela')).toMatchObject({
      compra_parcelada_id: compras[0]!['id'],
      numero_parcela: 3,
      mes_caixa: '2027-02',
      ligacao_definida_por: 'regra',
    });

    // Desfazer leva a compra e a ligação juntas.
    desfazer(p.db, operacaoDe(p.db, 'criar_parcelado_do_banco')['id'] as number, pessoa());
    expect(todos(p.db, 'SELECT * FROM compra_parcelada WHERE excluido_em IS NULL')).toEqual([]);
    expect(lancamentoDe(p.db, 'parcela')).toMatchObject({ compra_parcelada_id: null, numero_parcela: null });
  });

  test('RN21 parcela do banco liga na compra parcelada cadastrada à mão', async () => {
    const p = preparar();
    const cartaoId = cadastrarCartao(p.db);
    // Fone de R$ 300 em 3x, comprado em 10/12: 1ª parcela em janeiro (fatura que vence em 05/01).
    const fone = executarComando(
      p.db,
      comandoCriar(cadastroComprasParceladas, momento('2027-01-01')),
      {
        descricao: 'Fone',
        numero_parcelas: 3,
        total_centavos: 30000,
        cartao_id: cartaoId,
        data_compra: '2026-12-10',
      },
      pessoa(),
    ).resultado['id'];
    // O banco traz a parcela 2, com 3 centavos a mais, na fatura de fevereiro.
    p.pluggy.cenario.lancamentos = [
      compra('parcela', '2027-01-10', 10003, { parcela: { numero: 2, total: 3 } }),
    ];

    await buscar(p, '2027-01-11');

    expect(todos(p.db, 'SELECT id FROM compra_parcelada')).toHaveLength(1);
    expect(lancamentoDe(p.db, 'parcela')).toMatchObject({
      compra_parcelada_id: fone,
      numero_parcela: 2,
      mes_caixa: '2027-02',
    });
    expect(operacaoDe(p.db, 'ligar_parcela')['quem']).toBe('busca');
  });
});
