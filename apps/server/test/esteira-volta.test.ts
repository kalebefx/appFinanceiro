// O que muda depois que a busca já leu: o cartão ligado ao banco depois das compras (RN08, RN10), a compra que
// some e volta (RN22) e a pendente que confirma com outro valor (RN20). Tudo com o Meu Pluggy de mentira.
import { randomUUID } from 'node:crypto';
import { detalharMes } from '@appfinanceiro/core';
import { describe, expect, test } from 'vitest';
import { buscarNoBanco } from '../src/banco/esteira/buscar';
import { comandoLigarBanco } from '../src/comandos/banco';
import { comandoCriar, comandoExcluir } from '../src/comandos/cadastro';
import { cadastroCartoes } from '../src/comandos/cartoes';
import { desfazer } from '../src/comandos/desfazer';
import { executarComando } from '../src/comandos/executar';
import { comandoExcluirLancamento } from '../src/comandos/lancamentos';
import { comandoDarBaixa } from '../src/comandos/baixas';
import { cadastroContasFixas } from '../src/comandos/contas-fixas';
import { abrirBanco, type Banco } from '../src/db/abrir';
import { carregarDadosSobra } from '../src/sobra/carregar';
import {
  contaFalsa,
  criarPluggyFalso,
  itemFalso,
  transacaoFalsa,
  type PluggyFalso,
  type TransacaoFalsa,
} from './pluggy-falso';

type Linha = Record<string, unknown>;
interface Preparo {
  db: Banco;
  pluggy: PluggyFalso;
}

const meioDia = (data: string) => `${data}T15:00:00.000Z`;
const momento = (hoje: string) => ({ agora: meioDia(hoje), hoje, mes: hoje.slice(0, 7) });
const pessoa = () => ({ chave: randomUUID(), quem: 'pessoa' as const });

/** Um banco ligado em 01/01/2027, com a conta `cc` e o cartão `cartao`, que fecha dia 25 e vence dia 5. */
function preparar(): Preparo {
  const db = abrirBanco(':memory:');
  const dados = {
    item: itemFalso('item', 'Nubank'),
    contas: [
      contaFalsa('cc'),
      contaFalsa('cartao', { tipo: 'cartao', nome: 'Mastercard', dia_fechamento: 25, dia_vencimento: 5 }),
    ],
    documento: '12345678909',
  };
  executarComando(
    db,
    comandoLigarBanco(dados, '2027-01-01', momento('2027-01-01')),
    { item_id_pluggy: 'item', data_inicio: '2027-01-01' },
    pessoa(),
  );
  return { db, pluggy: criarPluggyFalso({ itens: { item: dados } }) };
}

const contaDoCartao = (db: Banco) =>
  db.$client.prepare("SELECT id FROM conta_banco WHERE conta_id_pluggy = 'cartao'").pluck().get() as number;

function cadastrarCartao(db: Banco, hoje: string) {
  return executarComando(
    db,
    comandoCriar(cadastroCartoes, momento(hoje)),
    { apelido: 'Nubank', dia_fechamento: 25, dia_vencimento: 5, conta_banco_id: contaDoCartao(db) },
    pessoa(),
  );
}

function transacao({ data, ...t }: Omit<TransacaoFalsa, 'data_hora'> & { data: string }) {
  return transacaoFalsa({ ...t, data_hora: meioDia(data) });
}
const compra = (id: string, data: string, valor: number, extra: Partial<TransacaoFalsa> = {}) =>
  transacao({ id, conta_id: 'cartao', data, valor_centavos: -valor, cartao: {}, ...extra });
const pagamento = (data: string, valor: number) =>
  transacao({
    id: 'pagamento',
    conta_id: 'cc',
    data,
    valor_centavos: -valor,
    categoria: 'Credit card payment',
  });

async function buscar(p: Preparo, hoje: string): Promise<void> {
  const { execucao_id } = await buscarNoBanco(p.db, p.pluggy, new Date(meioDia(hoje)), 'agenda');
  const r = p.db.$client.prepare('SELECT resultado, erro FROM execucao WHERE id = ?').get(execucao_id);
  expect(r).not.toMatchObject({ resultado: 'falhou' });
}

const lancamentoDe = (db: Banco, transacaoId: string) =>
  db.$client
    .prepare(
      `SELECT l.* FROM lancamento l JOIN lancamento_bruto b ON b.id = l.lancamento_bruto_id
       WHERE b.transacao_id_pluggy = ?`,
    )
    .get(transacaoId) as Linha;
const operacoes = (db: Banco) => db.$client.prepare('SELECT count(*) FROM operacao').pluck().get() as number;
const avisos = (db: Banco) =>
  db.$client
    .prepare("SELECT texto FROM pergunta WHERE chave LIKE 'sumiu:%' OR chave LIKE 'fatura%'")
    .pluck()
    .all();
function saiEm(db: Banco, mes: string, hoje: string): number {
  const m = detalharMes(carregarDadosSobra(db, hoje), mes);
  return m.fixas_centavos + m.parcelas_centavos + m.dia_a_dia_centavos;
}
function operacaoDe(db: Banco, comando: string): number {
  return db.$client
    .prepare('SELECT id FROM operacao WHERE comando = ? ORDER BY id DESC')
    .pluck()
    .get(comando) as number;
}

describe('o cartão ligado ao banco depois das compras (RN08, RN10)', () => {
  test('RN10 a fatura paga não conta duas vezes: as compras e o pagamento que esperavam entram nela', async () => {
    const p = preparar();
    p.pluggy.cenario.lancamentos = [compra('c1', '2027-01-12', 50000), compra('c2', '2027-01-20', 30000)];
    await buscar(p, '2027-01-21');
    p.pluggy.cenario.lancamentos.push(pagamento('2027-02-05', 80000));
    await buscar(p, '2027-02-05');

    cadastrarCartao(p.db, '2027-02-06');
    await buscar(p, '2027-02-06');

    for (const id of ['c1', 'c2']) {
      expect(lancamentoDe(p.db, id)).toMatchObject({ forma_pagamento: 'cartao', mes_caixa: '2027-02' });
    }
    expect(lancamentoDe(p.db, 'pagamento')).toMatchObject({ motivo_fora: 'fatura', fatura_mes: '2027-02' });
    expect(saiEm(p.db, '2027-01', '2027-02-06')).toBe(0);
    expect(saiEm(p.db, '2027-02', '2027-02-06')).toBe(80000);
    expect(avisos(p.db).filter((t) => String(t).includes('sem compras'))).toEqual([]);
  });

  test('RN10 a pergunta "é de qual cartão?" acompanha os cartões que existem', async () => {
    const p = preparar();
    const outro = (apelido: string) =>
      executarComando(
        p.db,
        comandoCriar(cadastroCartoes, momento('2027-01-15')),
        { apelido, dia_fechamento: 1, dia_vencimento: 8 },
        pessoa(),
      );
    const opcoes = () =>
      p.db.$client.prepare("SELECT opcoes_json FROM pergunta WHERE chave LIKE 'fatura:%'").pluck().all();
    outro('Inter');
    // Dia 20 está a mais de 10 dias do vencimento: a busca pergunta.
    p.pluggy.cenario.lancamentos = [pagamento('2027-01-20', 80000)];
    await buscar(p, '2027-01-20');
    expect(opcoes()).toEqual(['["Inter"]']);

    outro('Itaú');
    await buscar(p, '2027-01-21');
    expect(opcoes()).toEqual(['["Inter","Itaú"]']);
  });

  test('RN09 a parcela que esperava o cartão vira compra parcelada', async () => {
    const p = preparar();
    p.pluggy.cenario.lancamentos = [
      compra('fone', '2027-01-12', 10000, { cartao: { parcela: { numero: 1, total: 3 } } }),
    ];
    await buscar(p, '2027-01-13');
    cadastrarCartao(p.db, '2027-01-14');
    await buscar(p, '2027-01-14');

    expect(lancamentoDe(p.db, 'fone')).toMatchObject({ numero_parcela: 1, mes_caixa: '2027-02' });
    expect(saiEm(p.db, '2027-04', '2027-01-14')).toBe(10000);
  });

  test('RN26 recolhe uma vez só: o que a pessoa desfaz fica desfeito', async () => {
    const p = preparar();
    p.pluggy.cenario.lancamentos = [compra('c1', '2027-01-12', 50000)];
    await buscar(p, '2027-01-13');
    cadastrarCartao(p.db, '2027-01-14');
    await buscar(p, '2027-01-14');
    desfazer(p.db, operacaoDe(p.db, 'compra_no_cartao'), pessoa());
    const antes = operacoes(p.db);
    await buscar(p, '2027-01-15');

    expect(lancamentoDe(p.db, 'c1')).toMatchObject({ cartao_id: null, mes_caixa: '2027-01' });
    expect(operacoes(p.db)).toBe(antes);
  });

  test('RN06 a compra que já era a baixa de uma conta fixa entra no cartão e fica no mês dela', async () => {
    const p = preparar();
    p.pluggy.cenario.lancamentos = [compra('tv', '2027-01-12', 5000)];
    await buscar(p, '2027-01-13');
    const fixa = executarComando(
      p.db,
      comandoCriar(cadastroContasFixas, momento('2027-01-13')),
      { nome: 'Streaming', valor_centavos: 5000, valor_varia: 0, tipo: 'moradia', dia_vencimento: 12 },
      pessoa(),
    ).resultado['id'] as number;
    executarComando(
      p.db,
      comandoDarBaixa('2027-01-13'),
      { tipo: 'conta_fixa', id: fixa, mes: '2027-01', lancamento_id: lancamentoDe(p.db, 'tv')['id'] },
      pessoa(),
    );
    const cartao = cadastrarCartao(p.db, '2027-01-14').resultado['id'];
    await buscar(p, '2027-01-14');

    expect(lancamentoDe(p.db, 'tv')).toMatchObject({
      cartao_id: cartao,
      conta_fixa_id: fixa,
      mes_caixa: '2027-01',
    });
  });

  test('RF16 o cartão excluído solta a conta do banco, e outro cadastro pode usá-la', async () => {
    const p = preparar();
    p.pluggy.cenario.lancamentos = [compra('c1', '2027-01-12', 50000)];
    const primeiro = cadastrarCartao(p.db, '2027-01-12').resultado['id'] as number;
    await buscar(p, '2027-01-13');
    executarComando(p.db, comandoExcluir(cadastroCartoes, primeiro, momento('2027-01-14')), {}, pessoa());

    expect(() => cadastrarCartao(p.db, '2027-01-14')).not.toThrow();
  });
});

describe('a compra que some e volta (RN22)', () => {
  test('RN22 volta a contar, com a categoria da pessoa, para conferir de novo', async () => {
    const p = preparar();
    p.pluggy.cenario.lancamentos = [
      transacao({ id: 'x', conta_id: 'cc', data: '2027-01-10', valor_centavos: -12000 }),
    ];
    await buscar(p, '2027-01-11');
    p.db.$client
      .prepare("UPDATE lancamento SET categoria_id = 1, categoria_definida_por = 'pessoa', conferido = 1")
      .run();
    const guardados = p.pluggy.cenario.lancamentos;
    p.pluggy.cenario.lancamentos = [];
    await buscar(p, '2027-01-12');
    expect(lancamentoDe(p.db, 'x')).toMatchObject({ estado: 'sumiu' });
    expect(avisos(p.db)).toEqual(['A compra de R$ 120 foi cancelada pelo banco.']);

    p.pluggy.cenario.lancamentos = guardados;
    await buscar(p, '2027-01-13');
    expect(lancamentoDe(p.db, 'x')).toMatchObject({ estado: 'interpretado', categoria_id: 1, conferido: 0 });
    expect(avisos(p.db)).toEqual([]);

    // Se some de novo, sai de novo, com o aviso.
    p.pluggy.cenario.lancamentos = [];
    await buscar(p, '2027-01-14');
    expect(lancamentoDe(p.db, 'x')).toMatchObject({ estado: 'sumiu' });
    expect(avisos(p.db)).toHaveLength(1);
  });

  test('RN22 volta mesmo se já saiu da janela de 7 dias', async () => {
    const p = preparar();
    const x = transacao({ id: 'x', conta_id: 'cc', data: '2027-01-10', valor_centavos: -12000 });
    p.pluggy.cenario.lancamentos = [x];
    await buscar(p, '2027-01-15');
    p.pluggy.cenario.lancamentos = [];
    await buscar(p, '2027-01-16');
    expect(lancamentoDe(p.db, 'x')).toMatchObject({ estado: 'sumiu' });
    p.pluggy.cenario.lancamentos = [x];
    await buscar(p, '2027-01-19');
    expect(lancamentoDe(p.db, 'x')).toMatchObject({ estado: 'interpretado' });
  });

  test('RN23 volta avulsa se a conta fixa dela já foi paga por outro lançamento', async () => {
    const p = preparar();
    p.pluggy.cenario.lancamentos = [
      transacao({ id: 'x', conta_id: 'cc', data: '2027-01-10', valor_centavos: -9000 }),
    ];
    await buscar(p, '2027-01-10');
    const fixa = executarComando(
      p.db,
      comandoCriar(cadastroContasFixas, momento('2027-01-10')),
      { nome: 'Academia', valor_centavos: 9000, valor_varia: 0, tipo: 'moradia', dia_vencimento: 10 },
      pessoa(),
    ).resultado['id'] as number;
    const darBaixa = (extra: object) =>
      executarComando(
        p.db,
        comandoDarBaixa('2027-01-12'),
        { tipo: 'conta_fixa', id: fixa, mes: '2027-01', ...extra },
        pessoa(),
      );
    darBaixa({ lancamento_id: lancamentoDe(p.db, 'x')['id'] });
    const guardados = p.pluggy.cenario.lancamentos;
    p.pluggy.cenario.lancamentos = [];
    await buscar(p, '2027-01-11');
    darBaixa({ data: '2027-01-12', valor_centavos: 20000 });
    p.pluggy.cenario.lancamentos = guardados;
    await buscar(p, '2027-01-13');

    expect(lancamentoDe(p.db, 'x')).toMatchObject({
      estado: 'interpretado',
      conta_fixa_id: null,
      ligacao_definida_por: null,
      mes_caixa: '2027-01',
    });
  });
});

describe('a pendente que confirma com outro valor (RN20)', () => {
  test('RN20 excluir a pendente já juntada na confirmada dá CONFLITO', async () => {
    const p = preparar();
    const cafe = (id: string, pendente: boolean) =>
      transacao({ id, conta_id: 'cc', data: '2027-01-10', valor_centavos: -500, pendente });
    p.pluggy.cenario.lancamentos = [cafe('antes', true)];
    await buscar(p, '2027-01-10');
    p.pluggy.cenario.lancamentos = [cafe('depois', false)];
    await buscar(p, '2027-01-11');
    const id = Number(lancamentoDe(p.db, 'antes')['id']);

    expect(() => executarComando(p.db, comandoExcluirLancamento(id), {}, pessoa())).toThrow(
      'já está fora da conta',
    );
  });

  const posto = (valor: number, pendente: boolean) =>
    transacao({ id: 'posto', conta_id: 'cc', data: '2027-01-10', valor_centavos: -valor, pendente });

  test('RN20 com o mesmo id, vale o valor do banco, para conferir de novo', async () => {
    const p = preparar();
    p.pluggy.cenario.lancamentos = [posto(100, true)];
    await buscar(p, '2027-01-10');
    p.pluggy.cenario.lancamentos = [posto(18000, false)];
    await buscar(p, '2027-01-11');

    expect(lancamentoDe(p.db, 'posto')).toMatchObject({ valor_centavos: 18000, conferido: 0 });
    expect(p.db.$client.prepare('SELECT valor_centavos FROM lancamento_bruto').pluck().get()).toBe(-18000);
  });

  test('RN26 o valor que a pessoa corrigiu continua', async () => {
    const p = preparar();
    p.pluggy.cenario.lancamentos = [posto(100, true)];
    await buscar(p, '2027-01-10');
    p.db.$client.prepare('UPDATE lancamento SET valor_centavos = 17500').run();
    p.pluggy.cenario.lancamentos = [posto(18000, false)];
    await buscar(p, '2027-01-11');

    expect(lancamentoDe(p.db, 'posto')).toMatchObject({ valor_centavos: 17500 });
  });

  test('RN22 confirmada em R$ 0,00 é compra cancelada', async () => {
    const p = preparar();
    p.pluggy.cenario.lancamentos = [posto(100, true)];
    await buscar(p, '2027-01-10');
    p.pluggy.cenario.lancamentos = [posto(0, false)];
    await buscar(p, '2027-01-11');

    expect(lancamentoDe(p.db, 'posto')).toMatchObject({ estado: 'sumiu' });
  });
});
