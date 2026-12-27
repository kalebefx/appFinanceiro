// O que o histórico ensina (S06; RF45, RF63, RF64, RF67; RN25): a conta fixa nova na revisão, a média do dia a dia e o
// Seu começo. Tudo com o Meu Pluggy de mentira: nenhum dado real.
import { randomUUID } from 'node:crypto';
import type { DetalheMes } from '@appfinanceiro/core';
import { expect, test } from 'vitest';
import { buscarNoBanco } from '../src/banco/esteira/buscar';
import type { Sugestoes } from '../src/comandos/comeco';
import type { Revisao } from '../src/revisao/montar';
import { criarAppDeTeste, erroDe, json, pedir } from './ajuda';
import { contaFalsa, criarPluggyFalso, itemFalso, transacaoFalsa, type TransacaoFalsa } from './pluggy-falso';

const TITULAR = '12345678909';
const dia = (d: string) => new Date(`${d}T15:00:00Z`);
let numero = 0;
const tx = (data: string, valor_centavos: number, extra: Partial<TransacaoFalsa> = {}) =>
  transacaoFalsa({
    id: `t-${(numero += 1)}`,
    conta_id: 'conta-a',
    data_hora: dia(data).toISOString(),
    valor_centavos,
    ...extra,
  });
const ACADEMIA = { documento: '11222333000181', nome: 'ACADEMIA BOA FORMA', descricao: 'Pix enviado' };
const EMPRESA = { documento: '99888777000166', nome: 'EMPRESA LTDA', descricao: 'Pix recebido' };
const MERCADO = { documento: '55444333000122', nome: 'MERCADO DO ZE', descricao: 'Compra' };

/** O app com o banco ligado desde `inicio`, e o relógio que o teste anda. */
async function preparar(hoje: string, inicio: string) {
  const relogio = { agora: dia(hoje) };
  const pluggy = criarPluggyFalso({
    itens: {
      'item-a': {
        item: itemFalso('item-a', 'Banco'),
        contas: [contaFalsa('conta-a'), contaFalsa('cartao-a', { tipo: 'cartao', nome: 'Cartão' })],
        documento: TITULAR,
      },
    },
  });
  const { app, db, cookie } = await criarAppDeTeste({ agora: () => relogio.agora, pluggy });
  const mudar = (metodo: string, caminho: string, corpo?: unknown) =>
    pedir(app, metodo, caminho, { cookie, chave: randomUUID(), ...(corpo === undefined ? {} : { corpo }) });
  const ler = (caminho: string) => pedir(app, 'GET', caminho, { cookie });
  async function certo<T>(metodo: string, caminho: string, corpo?: unknown): Promise<T> {
    const r = await mudar(metodo, caminho, corpo);
    expect(r.ok, await r.clone().text()).toBe(true);
    return json<T>(r);
  }
  await certo('POST', '/api/v1/banco/conexoes', { item_id_pluggy: 'item-a', data_inicio: inicio });
  return {
    db,
    pluggy,
    mudar,
    ler,
    certo,
    chega: (...novas: ReturnType<typeof tx>[]) => pluggy.cenario.lancamentos.push(...novas),
    async buscar(quando: string) {
      relogio.agora = dia(quando);
      await buscarNoBanco(db, pluggy, relogio.agora, 'agenda');
    },
    perguntas: async (tipo: string) =>
      (await json<Revisao>(await ler('/api/v1/revisao'))).perguntas.filter((q) => q.tipo === tipo),
    responder: (id: number, resposta: string) =>
      certo<{ operacao_id: number }>('POST', `/api/v1/perguntas/${id}/responder`, { resposta }),
    mes: async (mes: string) => json<DetalheMes>(await ler(`/api/v1/meses/${mes}`)),
    sugestoes: async () => json<Sugestoes>(await ler('/api/v1/comeco/sugestoes')),
    fixas: async () =>
      json<{ id: number; nome: string; documento: string | null; dia_vencimento: number }[]>(
        await ler('/api/v1/contas-fixas'),
      ),
  };
}

async function academiaEmDoisMeses() {
  const p = await preparar('2027-01-20', '2027-01-01');
  p.chega(tx('2027-01-08', -9000, ACADEMIA));
  await p.buscar('2027-01-20');
  expect(await p.perguntas('fixa_nova')).toEqual([]);
  p.chega(tx('2027-02-09', -9000, ACADEMIA));
  await p.buscar('2027-02-09');
  return p;
}

test('RF67 RN25 o segundo mês pergunta uma vez, e "Sim" cadastra e dá a baixa', async () => {
  const p = await academiaEmDoisMeses();
  const [q, ...outras] = await p.perguntas('fixa_nova');
  expect(outras).toEqual([]);
  expect(q?.texto).toBe('Vi R$ 90 para ACADEMIA BOA FORMA todo dia 8. É conta fixa?');

  await p.responder(q!.id, 'Sim, é conta fixa');
  expect(await p.fixas()).toMatchObject([
    { nome: 'ACADEMIA BOA FORMA', documento: ACADEMIA.documento, dia_vencimento: 8 },
  ]);
  // Uma vez só na conta de fevereiro: como fixa paga, fora do dia a dia.
  expect(await p.mes('2027-02')).toMatchObject({ fixas_centavos: 9000, dia_a_dia_centavos: 0 });
  // O mês que passou não muda.
  expect(await p.mes('2027-01')).toMatchObject({ fixas_centavos: 0, dia_a_dia_centavos: 9000 });

  // Em março, a busca já reconhece e dá a baixa sozinha.
  p.chega(tx('2027-03-08', -9000, ACADEMIA));
  await p.buscar('2027-03-08');
  expect(await p.mes('2027-03')).toMatchObject({ fixas_centavos: 9000, dia_a_dia_centavos: 0 });
});

test('RN25 o Desfazer do "Sim" tira a conta e devolve o gasto e a pergunta', async () => {
  const p = await academiaEmDoisMeses();
  const [q] = await p.perguntas('fixa_nova');
  const { operacao_id } = await p.responder(q!.id, 'Sim, é conta fixa');
  await p.certo('POST', `/api/v1/operacoes/${operacao_id}/desfazer`);
  expect(await p.fixas()).toEqual([]);
  expect(await p.mes('2027-02')).toMatchObject({ fixas_centavos: 0, dia_a_dia_centavos: 9000 });
  expect(await p.perguntas('fixa_nova')).toHaveLength(1);
});

test('RN25 o "Não" fica guardado: em março não pergunta de novo', async () => {
  const p = await academiaEmDoisMeses();
  const [q] = await p.perguntas('fixa_nova');
  await p.responder(q!.id, 'Não');
  p.chega(tx('2027-03-08', -9000, ACADEMIA));
  await p.buscar('2027-03-08');
  expect(await p.perguntas('fixa_nova')).toEqual([]);
  expect(await p.fixas()).toEqual([]);
});

test('RN25 a conta cadastrada à mão aprende quem recebe, em vez de nascer outra', async () => {
  const p = await preparar('2027-01-20', '2027-01-01');
  await p.certo('POST', '/api/v1/contas-fixas', {
    nome: 'Academia',
    tipo: 'saude',
    valor_centavos: 9000,
    valor_varia: 0,
    dia_vencimento: 10,
  });
  p.chega(tx('2027-01-08', -9000, ACADEMIA), tx('2027-02-09', -9000, ACADEMIA));
  await p.buscar('2027-02-09');
  const [q] = await p.perguntas('fixa_nova');
  expect(q?.texto).toBe('Vi R$ 90 para ACADEMIA BOA FORMA todo dia 8. É a conta fixa Academia?');
  await p.responder(q!.id, 'Sim, é conta fixa');
  expect(await p.fixas()).toMatchObject([{ nome: 'Academia', documento: ACADEMIA.documento }]);
  expect(await p.mes('2027-02')).toMatchObject({ fixas_centavos: 9000, dia_a_dia_centavos: 0 });
});

test('RN25 mercado toda semana, transferência própria, fatura, parcela e dívida não viram pergunta', async () => {
  const p = await preparar('2027-01-20', '2027-01-01');
  await p.certo('POST', '/api/v1/dividas', {
    pessoa: 'Banco',
    descricao: 'Empréstimo',
    total_centavos: 300000,
    numero_parcelas: 10,
    primeiro_mes: '2027-01',
  });
  for (const mes of ['2027-01', '2027-02']) {
    for (const d of ['02', '09']) p.chega(tx(`${mes}-${d}`, -20000, MERCADO));
    p.chega(
      tx(`${mes}-05`, -50000, { documento: TITULAR, descricao: 'Para mim' }),
      tx(`${mes}-07`, -80000, {
        documento: '1'.repeat(14),
        categoria: 'Credit card payment',
        descricao: 'Fatura',
      }),
      tx(`${mes}-06`, -30000, { documento: '2'.repeat(14), descricao: 'Empréstimo' }),
      tx(`${mes}-03`, -12000, {
        conta_id: 'cartao-a',
        descricao: 'LOJA',
        cartao: { parcela: { numero: Number(mes.slice(5)), total: 10 } },
      }),
    );
  }
  await p.buscar('2027-02-10');
  expect(await p.perguntas('fixa_nova')).toEqual([]);
});

test('RN09 RN25 a parcela do carnê, que já conta como parcela, não vira pergunta de conta fixa', async () => {
  const p = await preparar('2027-01-20', '2027-01-01');
  await p.certo('POST', '/api/v1/compras-parceladas', {
    descricao: 'Sofá',
    total_centavos: 150000,
    numero_parcelas: 10,
    primeiro_mes: '2027-01',
  });
  const loja = { documento: '3'.repeat(14), nome: 'LOJA DE MOVEIS', descricao: 'Boleto' };
  p.chega(tx('2027-01-10', -15000, loja), tx('2027-02-10', -15000, loja));
  await p.buscar('2027-02-10');
  expect(await p.perguntas('fixa_nova')).toEqual([]);
  expect((await p.sugestoes()).contas_fixas).toEqual([]);
});

test('RF63 o dia a dia: a média dos meses inteiros vira sugestão, e longe do reservado avisa uma vez por mês', async () => {
  const p = await preparar('2027-01-02', '2027-01-01');
  await p.certo('PUT', '/api/v1/ajustes', { dia_a_dia_centavos: 50000 });
  const sugestao = async () =>
    (await json<{ sugestao_dia_a_dia_centavos: number | null }>(await p.ler('/api/v1/ajustes')))
      .sugestao_dia_a_dia_centavos;
  p.chega(tx('2027-01-02', -30000, MERCADO), tx('2027-01-12', -40000, MERCADO));
  await p.buscar('2027-01-20');
  expect(await sugestao()).toBeNull();
  p.chega(tx('2027-02-01', -5000, MERCADO));
  await p.buscar('2027-02-01');
  expect(await sugestao()).toBe(70000);
  const avisos = async () =>
    (await p.perguntas('aviso')).map((q) => q.texto).filter((t) => t.includes('dia a dia'));
  const texto =
    'No último mês, o dia a dia ficou em R$ 700 por mês, e o reservado é R$ 500. Dá para mudar em Ajustes.';
  expect(await avisos()).toEqual([texto]);
  await p.buscar('2027-02-03');
  expect(await avisos()).toEqual([texto]);
});

/** Três meses de vida antes de ligar o banco, em 10/02: nada disso vira lançamento. */
async function comHistorico() {
  const p = await preparar('2027-02-10', '2027-02-01');
  for (const mes of ['2026-11', '2026-12', '2027-01']) {
    p.chega(
      tx(`${mes}-01`, -100000, MERCADO),
      tx(`${mes}-05`, 300000, EMPRESA),
      tx(`${mes}-08`, -9000, ACADEMIA),
      tx(`${mes}-15`, -20000, MERCADO),
      tx(`${mes}-20`, -500000, { documento: TITULAR, descricao: 'Para a poupança' }),
    );
  }
  p.chega(tx('2027-02-05', 300000, EMPRESA), tx('2027-02-08', -9000, ACADEMIA));
  await p.buscar('2027-02-10');
  return p;
}

test('RF64 as sugestões saem do histórico, e ler não grava nada', async () => {
  const p = await comHistorico();
  const tabelas = p.db.$client
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
    .pluck()
    .all() as string[];
  const contar = () => tabelas.map((t) => p.db.$client.prepare(`SELECT count(*) FROM "${t}"`).pluck().get());
  const antes = contar();
  expect(await p.sugestoes()).toEqual({
    salario: {
      nome: 'EMPRESA LTDA',
      valor_centavos: 300000,
      dia_inicio: 5,
      dia_fim: 5,
      documento: EMPRESA.documento,
      nome_extrato: null,
    },
    dia_a_dia_centavos: 120000,
    dia_a_dia_meses: 3,
    contas_fixas: [
      {
        nome: 'ACADEMIA BOA FORMA',
        tipo: 'outro',
        valor_centavos: 9000,
        valor_varia: 0,
        dia_vencimento: 8,
        documento: ACADEMIA.documento,
        nome_extrato: null,
      },
    ],
    // O saldo de R$ 1.500 menos o que andou em fevereiro (+3.000 − 90).
    guardado_inicial_centavos: 150000 - 300000 + 9000,
  });
  expect(contar()).toEqual(antes);
  expect(p.pluggy.chamadas).toContain('lancamentos:conta-a:2026-02-01');
});

test('RF64 confirmar cadastra só o escolhido, dá baixa no que já caiu, e um Desfazer volta tudo', async () => {
  const p = await comHistorico();
  const antes = await p.mes('2027-02');
  const s = await p.sugestoes();
  const itens = [
    { item: 'salario', ...s.salario },
    { item: 'conta_fixa', ...s.contas_fixas[0] },
    { item: 'dia_a_dia', valor_centavos: 110000 },
    { item: 'guardado', valor_centavos: s.guardado_inicial_centavos },
  ];
  const { operacao_id } = await p.certo<{ operacao_id: number }>('POST', '/api/v1/comeco/confirmar', {
    itens,
  });
  // O salário e a academia de fevereiro já caíram: contam uma vez só.
  expect(await p.mes('2027-02')).toMatchObject({
    entradas_certas_centavos: 300000,
    fixas_centavos: 9000,
    dia_a_dia_centavos: 110000,
  });
  expect(await p.mes('2027-03')).toMatchObject({ entradas_certas_centavos: 300000, fixas_centavos: 9000 });
  // O que já está cadastrado não é sugerido de novo; nem confirmado por uma tela velha.
  expect(await p.sugestoes()).toMatchObject({
    salario: null,
    dia_a_dia_centavos: null,
    contas_fixas: [],
    guardado_inicial_centavos: null,
  });
  const repetido = await p.mudar('POST', '/api/v1/comeco/confirmar', { itens: [itens[1]] });
  expect([repetido.status, (await erroDe(repetido)).codigo]).toEqual([409, 'CONFLITO']);

  await p.certo('POST', `/api/v1/operacoes/${operacao_id}/desfazer`);
  expect(await p.mes('2027-02')).toEqual(antes);
  expect(await p.sugestoes()).toEqual(s);
});

test('RF64 sem banco ligado, com a Pluggy fora ou sem nada escolhido, a resposta diz o que houve', async () => {
  const p = await comHistorico();
  expect((await p.mudar('POST', '/api/v1/comeco/confirmar', { itens: [] })).status).toBe(400);
  p.pluggy.cenario.fora = true;
  const fora = await p.ler('/api/v1/comeco/sugestoes');
  expect((await erroDe(fora)).codigo).toBe('BANCO_FORA');
  const { app, cookie } = await criarAppDeTeste({ pluggy: criarPluggyFalso() });
  const sem = await pedir(app, 'GET', '/api/v1/comeco/sugestoes', { cookie });
  expect((await erroDe(sem)).codigo).toBe('CONFLITO');
});
