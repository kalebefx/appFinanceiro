// A conta fixa que sumiu ou voltou (S04, card 4.6; RF68, RN24): a busca pergunta na revisão do dia, e a resposta pausa,
// dá a baixa, espera mais 5 dias ou reativa. Tudo com o Meu Pluggy de mentira: nenhum dado real.
import { randomUUID } from 'node:crypto';
import type { DetalheMes, ResumoMes } from '@appfinanceiro/core';
import { expect, test } from 'vitest';
import { buscarNoBanco } from '../src/banco/esteira/buscar';
import { comandoLigarBanco } from '../src/comandos/banco';
import { executarComando } from '../src/comandos/executar';
import type { Revisao } from '../src/revisao/montar';
import { criarAppDeTeste, json, pedir } from './ajuda';
import { contaFalsa, criarPluggyFalso, itemFalso, transacaoFalsa } from './pluggy-falso';

const CNPJ = '11222333000181';
/** Um dia de 2027, ao meio-dia de São Paulo. */
const dia = (mes: number, d: number) => new Date(Date.UTC(2027, mes - 1, d, 15));
const SUMIU = 'Academia, R$ 90: vencia dia 8 e não apareceu no banco.';

/** A academia de R$ 90, que vence dia 8, com o banco ligado desde 01/01. */
async function preparar(campos: Record<string, unknown> = {}) {
  const relogio = { agora: dia(1, 1) };
  const { app, db, cookie } = await criarAppDeTeste({ agora: () => relogio.agora });
  const dados = { item: itemFalso('item-a', 'Banco'), contas: [contaFalsa('conta-a')], documento: null };
  const pluggy = criarPluggyFalso({ itens: { 'item-a': dados } });
  executarComando(
    db,
    comandoLigarBanco(dados, '2027-01-01', {
      agora: dia(1, 1).toISOString(),
      hoje: '2027-01-01',
      mes: '2027-01',
    }),
    { item_id_pluggy: 'item-a', data_inicio: '2027-01-01' },
    { chave: randomUUID(), quem: 'pessoa' },
  );
  const mudar = (metodo: string, caminho: string, corpo?: unknown) =>
    pedir(app, metodo, caminho, { cookie, chave: randomUUID(), ...(corpo === undefined ? {} : { corpo }) });
  const ler = async <T>(caminho: string) => json<T>(await pedir(app, 'GET', caminho, { cookie }));
  const criada = await json<{ item: { id: number } }>(
    await mudar('POST', '/api/v1/contas-fixas', {
      nome: 'Academia',
      tipo: 'saude',
      valor_centavos: 9000,
      valor_varia: 0,
      dia_vencimento: 8,
      documento: CNPJ,
      ...campos,
    }),
  );
  const { id } = criada.item;
  db.$client.prepare('UPDATE conta_fixa SET criado_em = ?').run(dia(1, 1).toISOString());
  return {
    db,
    pluggy,
    id,
    mudar,
    async buscar(quando: Date) {
      relogio.agora = quando;
      return buscarNoBanco(db, pluggy, quando, 'agenda');
    },
    /** O banco traz um pagamento da academia naquele dia, na busca do mesmo dia. */
    async pagar(mes: number, d: number, valor = 9000) {
      pluggy.cenario.lancamentos.push(
        transacaoFalsa({
          id: `t-${mes}-${d}`,
          conta_id: 'conta-a',
          data_hora: dia(mes, d).toISOString(),
          valor_centavos: -valor,
          descricao: 'SMARTFIT',
          documento: CNPJ,
        }),
      );
      return this.buscar(dia(mes, d));
    },
    status: async (qual: 'pausar' | 'reativar', desde_mes: string) =>
      expect((await mudar('POST', `/api/v1/contas-fixas/${id}/${qual}`, { desde_mes })).status).toBe(200),
    // O aviso do saldo do banco de mentira não interessa aqui.
    perguntas: async () =>
      (await ler<Revisao>('/api/v1/revisao')).perguntas.filter((q) => q.tipo !== 'aviso'),
    async responder(perguntaId: number, resposta: string) {
      const r = await mudar('POST', `/api/v1/perguntas/${perguntaId}/responder`, { resposta });
      expect(r.status, await r.clone().text()).toBe(200);
      return (await json<{ operacao_id: number }>(r)).operacao_id;
    },
    fixas: async () =>
      (await ler<ResumoMes[]>('/api/v1/meses?de=2027-01&ate=2027-05')).map((m) => m.fixas_centavos),
    mes: (mes: string) => ler<DetalheMes>(`/api/v1/meses/${mes}`),
  };
}

type Preparo = Awaited<ReturnType<typeof preparar>>;

async function unica(p: Preparo) {
  const perguntas = await p.perguntas();
  expect(perguntas).toHaveLength(1);
  return perguntas[0] as (typeof perguntas)[number];
}

test('RN24 a academia do dia 8 sem pagamento: pergunta no dia 13, e uma vez só', async () => {
  const p = await preparar();
  await p.buscar(dia(1, 12));
  expect(await p.perguntas()).toEqual([]);
  await p.buscar(dia(1, 13));
  expect(await unica(p)).toMatchObject({
    tipo: 'fixa_sumiu',
    texto: SUMIU,
    opcoes: ['Pausei', 'Paguei por fora', 'Ainda vou pagar'],
  });
  await p.buscar(dia(1, 14));
  await unica(p);
  // Sem resposta, continua contando.
  expect(await p.fixas()).toEqual([9000, 9000, 9000, 9000, 9000]);
});

test('RN24 "Pausei" tira deste mês em diante, e o Desfazer volta a conta e a pergunta', async () => {
  const p = await preparar();
  await p.buscar(dia(1, 13));
  const operacao = await p.responder((await unica(p)).id, 'Pausei');
  expect(await p.fixas()).toEqual([0, 0, 0, 0, 0]);
  expect(await p.perguntas()).toEqual([]);
  await p.mudar('POST', `/api/v1/operacoes/${operacao}/desfazer`);
  expect(await p.fixas()).toEqual([9000, 9000, 9000, 9000, 9000]);
  await unica(p);
});

test('RN24 "Paguei por fora" dá baixa com o valor previsto, no dia do vencimento', async () => {
  const p = await preparar();
  await p.buscar(dia(1, 13));
  await p.responder((await unica(p)).id, 'Paguei por fora');
  expect(
    p.db.$client
      .prepare('SELECT data, valor_centavos, mes_caixa FROM lancamento WHERE conta_fixa_id = ?')
      .all(p.id),
  ).toEqual([{ data: '2027-01-08', valor_centavos: 9000, mes_caixa: '2027-01' }]);
});

test('RN24 "Ainda vou pagar" volta 5 dias depois; o pagamento que aparece fecha a pergunta', async () => {
  const p = await preparar();
  await p.buscar(dia(1, 13));
  const { id } = await unica(p);
  await p.responder(id, 'Ainda vou pagar');
  await p.buscar(dia(1, 14));
  expect(await p.perguntas()).toEqual([]);
  await p.pagar(1, 15);
  await p.buscar(dia(1, 18));
  expect(await p.perguntas()).toEqual([]);

  const q = await preparar();
  await q.buscar(dia(1, 13));
  await q.responder((await unica(q)).id, 'Ainda vou pagar');
  await q.buscar(dia(1, 18));
  expect((await unica(q)).texto).toBe(SUMIU);
});

test('RN24 com o banco fora do ar, não pergunta', async () => {
  const p = await preparar();
  p.pluggy.cenario.fora = true;
  await p.buscar(dia(1, 13));
  expect(await p.perguntas()).toEqual([]);
});

test('RN24 paga, pausada, cadastrada depois do vencimento ou à espera do "é a Academia?" não gera pergunta', async () => {
  const paga = await preparar();
  await paga.pagar(1, 8);
  await paga.buscar(dia(1, 13));
  expect(await paga.perguntas()).toEqual([]);

  const pausada = await preparar();
  await pausada.status('pausar', '2027-01');
  await pausada.buscar(dia(1, 13));
  expect(await pausada.perguntas()).toEqual([]);

  const nova = await preparar();
  nova.db.$client.prepare('UPDATE conta_fixa SET criado_em = ?').run(dia(1, 10).toISOString());
  await nova.buscar(dia(1, 13));
  expect(await nova.perguntas()).toEqual([]);

  // R$ 150 numa conta de R$ 90: a pergunta de ligação já está aberta.
  const parecida = await preparar();
  await parecida.pagar(1, 8, 15000);
  await parecida.buscar(dia(1, 13));
  const { id } = await unica(parecida);
  await parecida.responder(id, 'Não');
  await parecida.buscar(dia(1, 14));
  expect((await unica(parecida)).texto).toBe(SUMIU);
});

test('RN24 pausar pela folha da conta responde a pergunta aberta', async () => {
  const p = await preparar();
  await p.buscar(dia(1, 13));
  await unica(p);
  await p.status('pausar', '2027-01');
  expect(await p.perguntas()).toEqual([]);
});

test('RN24 "Foi só este mês" conta o gasto, e a conta segue pausada', async () => {
  const p = await preparar();
  await p.status('pausar', '2027-01');
  await p.pagar(2, 8);
  const pergunta = await unica(p);
  expect(pergunta).toMatchObject({
    tipo: 'fixa_voltou',
    texto: 'SMARTFIT, R$ 90: Academia está pausada, e apareceu um pagamento.',
    opcoes: ['Reativar', 'Foi só este mês'],
  });
  // Até a resposta, é um gasto do dia a dia.
  expect((await p.mes('2027-02')).dia_a_dia_centavos).toBe(9000);
  await p.responder(pergunta.id, 'Foi só este mês');
  expect(await p.fixas()).toEqual([0, 9000, 0, 0, 0]);
  expect((await p.mes('2027-02')).dia_a_dia_centavos).toBe(0);
});

test('RN24 "Reativar" volta a partir do mês do pagamento, também se ela já foi reativada pela folha', async () => {
  for (const antes of [false, true]) {
    const p = await preparar();
    await p.status('pausar', '2027-01');
    await p.pagar(3, 8);
    const { id } = await unica(p);
    if (antes) await p.status('reativar', '2027-03');
    await p.responder(id, 'Reativar');
    expect(await p.fixas()).toEqual([0, 0, 9000, 9000, 9000]);
    expect(
      p.db.$client.prepare('SELECT count(*) FROM lancamento WHERE conta_fixa_id = ?').pluck().get(p.id),
    ).toBe(1);
  }
});

test('RN24 pagamento atrasado de março em conta pausada pergunta se é o de março', async () => {
  const p = await preparar();
  // Pausada em março, pela tela: a sessão, de 90 dias, também é renovada aqui.
  await p.buscar(dia(3, 2));
  await p.status('pausar', '2027-03');
  await p.pagar(4, 20);
  const pergunta = await unica(p);
  expect(pergunta).toMatchObject({
    tipo: 'ligacao',
    texto: 'SMARTFIT, R$ 90: é o pagamento de Academia de 03/2027? A conta está pausada.',
    opcoes: ['Sim', 'Não'],
  });
  expect((await p.mes('2027-04')).dia_a_dia_centavos).toBe(9000);
  await p.responder(pergunta.id, 'Sim');
  expect((await p.mes('2027-03')).fixas_centavos).toBe(9000);
  expect((await p.mes('2027-04')).fixas_centavos).toBe(0);
});
