// Valores a receber e o carnê (S07; RF52–RF54, RN07, RN09): o cadastro, a baixa à mão, o Pix reconhecido e o desejo no
// carnê. Tudo com o Meu Pluggy de mentira: nenhum dado real.
import { randomUUID } from 'node:crypto';
import { hojeEmSaoPaulo, type DetalheMes } from '@appfinanceiro/core';
import { expect, test } from 'vitest';
import { avisarCertoQueNaoVeio } from '../src/banco/esteira/a-receber';
import { buscarNoBanco } from '../src/banco/esteira/buscar';
import type { Revisao } from '../src/revisao/montar';
import { criarAppDeTeste, erroDe, json, pedir } from './ajuda';
import { contaFalsa, criarPluggyFalso, itemFalso, transacaoFalsa } from './pluggy-falso';

const CPF = '98765432100';
const JOAO = {
  pessoa: 'João',
  descricao: 'Som',
  numero_parcelas: 3,
  total_centavos: 60000,
  primeiro_mes: '2027-01',
};
interface Parcela {
  falta_centavos: number;
  recebido_centavos: number;
}
interface AReceber {
  id: number;
  documento: string | null;
  conta_como_certo: number;
  parcelas: Parcela[];
}

async function preparar() {
  const agora = () => new Date('2027-01-10T15:00:00Z');
  const pluggy = criarPluggyFalso({
    itens: {
      'item-a': { item: itemFalso('item-a', 'Banco'), contas: [contaFalsa('conta-a')], documento: null },
    },
  });
  const { app, db, cookie } = await criarAppDeTeste({ agora, pluggy });
  const mudar = (metodo: string, caminho: string, corpo?: unknown) =>
    pedir(app, metodo, `/api/v1${caminho}`, {
      cookie,
      chave: randomUUID(),
      ...(corpo === undefined ? {} : { corpo }),
    });
  const ler = async <T>(caminho: string) => json<T>(await pedir(app, 'GET', `/api/v1${caminho}`, { cookie }));
  async function certo<T = { operacao_id: number; item: { id: number } }>(
    metodo: string,
    caminho: string,
    corpo?: unknown,
  ): Promise<T> {
    const r = await mudar(metodo, caminho, corpo);
    expect(r.ok, await r.clone().text()).toBe(true);
    return json<T>(r);
  }
  await certo('POST', '/banco/conexoes', { item_id_pluggy: 'item-a', data_inicio: '2027-01-01' });
  return {
    db,
    mudar,
    ler,
    certo,
    faltas: async () =>
      (await ler<AReceber[]>('/valores-a-receber')).map((v) => v.parcelas.map((p) => p.falta_centavos)),
    /** O livre e o que já entrou de verdade em janeiro. */
    mes: () => ler<DetalheMes>('/meses/2027-01'),
    async pix(valor_centavos: number, nome: string, documento: string | null = CPF) {
      pluggy.cenario.lancamentos.push(
        transacaoFalsa({
          id: randomUUID(),
          conta_id: 'conta-a',
          data_hora: '2027-01-09T15:00:00.000Z',
          valor_centavos,
          nome,
          documento,
          descricao: 'Pix recebido',
        }),
      );
      await buscarNoBanco(db, pluggy, agora(), 'agenda');
    },
    perguntas: async () => (await ler<Revisao>('/revisao')).perguntas.filter((q) => q.tipo === 'ligacao'),
    // A operação grava a hora de verdade, não a do relógio do teste.
    feito: async () =>
      (await ler<Revisao>(`/revisao?dia=${hojeEmSaoPaulo(new Date())}`)).feito.map((f) => f.descricao),
  };
}

test('RF52 cadastrar, editar e excluir, com as parcelas prontas', async () => {
  const p = await preparar();
  const { item } = await p.certo('POST', '/valores-a-receber', { ...JOAO, total_centavos: 10000 });
  expect(item).toMatchObject({ pessoa: 'João', conta_como_certo: 0 });
  expect(await p.faltas()).toEqual([[3334, 3333, 3333]]);
  await p.certo('PATCH', `/valores-a-receber/${item.id}`, { conta_como_certo: 1 });
  expect(await p.mes()).toMatchObject({ entradas_certas_centavos: 3334 });
  await p.certo('DELETE', `/valores-a-receber/${item.id}`);
  expect(await p.faltas()).toEqual([]);
});

test('RN07 "recebi" em pedaços: R$ 150, depois os R$ 50 que faltavam; a mais dá CONFLITO', async () => {
  const p = await preparar();
  const { item } = await p.certo('POST', '/valores-a-receber', JOAO);
  const baixa = { tipo: 'valor_a_receber', id: item.id, numero_parcela: 1 };
  const { operacao_id } = await p.certo('POST', '/baixas', { ...baixa, valor_centavos: 15000 });
  expect(await p.faltas()).toEqual([[5000, 20000, 20000]]);
  expect(await p.mes()).toMatchObject({ entradas_certas_centavos: 15000 });
  // Sem valor, vale o que falta.
  await p.certo('POST', '/baixas', baixa);
  expect(await p.faltas()).toEqual([[0, 20000, 20000]]);
  expect(await p.mes()).toMatchObject({ entradas_certas_centavos: 20000 });
  const demais = await p.mudar('POST', '/baixas', baixa);
  expect([demais.status, (await erroDe(demais)).codigo]).toEqual([409, 'CONFLITO']);
  // Mudar o valor com parcela recebida sumiria com dinheiro.
  expect((await p.mudar('PATCH', `/valores-a-receber/${item.id}`, { total_centavos: 90000 })).status).toBe(
    400,
  );
  await p.certo('POST', `/operacoes/${operacao_id}/desfazer`);
  expect(await p.faltas()).toEqual([[15000, 20000, 20000]]);
});

test('RF54 o Pix com o documento e o valor da parcela é marcado sozinho, e a revisão mostra', async () => {
  const p = await preparar();
  await p.certo('POST', '/valores-a-receber', { ...JOAO, documento: CPF });
  await p.pix(20000, 'JOAO DA SILVA');
  expect(await p.faltas()).toEqual([[0, 20000, 20000]]);
  expect(await p.perguntas()).toEqual([]);
  expect(await p.feito()).toContain('João pagou R$ 200: Som (1/3)');
  expect(await p.mes()).toMatchObject({ entradas_certas_centavos: 20000 });
});

test('RF54 pelo nome, ou com outro valor, pergunta; o "Sim" ensina o documento', async () => {
  const p = await preparar();
  await p.certo('POST', '/valores-a-receber', JOAO);
  await p.pix(15000, 'JOAO DA SILVA');
  const [q] = await p.perguntas();
  expect(q?.texto).toBe('Entraram R$ 150 de JOAO DA SILVA. É de Som (1/3), em que faltam R$ 200?');
  // O dinheiro já conta: entrou de verdade.
  expect(await p.mes()).toMatchObject({ entradas_certas_centavos: 15000 });
  await p.certo('POST', `/perguntas/${q!.id}/responder`, { resposta: 'Sim' });
  expect(await p.faltas()).toEqual([[5000, 20000, 20000]]);
  expect((await p.ler<AReceber[]>('/valores-a-receber'))[0]?.documento).toBe(CPF);
  expect(await p.mes()).toMatchObject({ entradas_certas_centavos: 15000 });
  await p.pix(5000, 'JOAO DA SILVA');
  expect(await p.faltas()).toEqual([[0, 20000, 20000]]);
});

test('RF54 "Não" deixa como entrada avulsa; Joana não é João; outro CPF não é a mesma pessoa', async () => {
  const p = await preparar();
  await p.certo('POST', '/valores-a-receber', JOAO);
  await p.pix(20000, 'JOANA DARC');
  expect(await p.perguntas()).toEqual([]);
  await p.pix(3000, 'JOAO DA SILVA');
  const [q] = await p.perguntas();
  await p.certo('POST', `/perguntas/${q!.id}/responder`, { resposta: 'Não' });
  expect(await p.faltas()).toEqual([[20000, 20000, 20000]]);
  const [valor] = await p.ler<AReceber[]>('/valores-a-receber');
  await p.certo('PATCH', `/valores-a-receber/${valor!.id}`, { documento: CPF });
  await p.pix(20000, 'JOAO SOUZA', '11122233344');
  expect(await p.perguntas()).toEqual([]);
  expect(await p.faltas()).toEqual([[20000, 20000, 20000]]);
});

test('RN09 a parcela do carnê recebe a baixa e conta uma vez só; a do cartão não se marca à mão', async () => {
  const p = await preparar();
  const { item } = await p.certo('POST', '/compras-parceladas', {
    descricao: 'Sofá',
    numero_parcelas: 3,
    total_centavos: 90000,
    primeiro_mes: '2027-01',
  });
  expect(await p.mes()).toMatchObject({ parcelas_centavos: 30000, dia_a_dia_centavos: 0 });
  await p.pix(-30000, 'LOJA DO SOFA');
  expect(await p.mes()).toMatchObject({ parcelas_centavos: 30000, dia_a_dia_centavos: 30000 });
  const [gasto] = await p
    .ler<{ itens?: { id: number }[] } | { id: number }[]>('/lancamentos?mes=2027-01')
    .then((r) => (Array.isArray(r) ? r : (r.itens ?? [])));
  await p.certo('POST', '/baixas', { tipo: 'compra_parcelada', id: item.id, lancamento_id: gasto!.id });
  expect(await p.mes()).toMatchObject({ parcelas_centavos: 30000, dia_a_dia_centavos: 0 });
  const [compra] = await p.ler<{ parcelas: { paga: boolean }[] }[]>('/compras-parceladas');
  expect(compra?.parcelas.map((x) => x.paga)).toEqual([true, false, false]);

  const { item: cartao } = await p.certo('POST', '/cartoes', {
    apelido: 'Roxo',
    dia_fechamento: 25,
    dia_vencimento: 5,
  });
  const { item: fone } = await p.certo('POST', '/compras-parceladas', {
    descricao: 'Fone',
    numero_parcelas: 2,
    total_centavos: 10000,
    cartao_id: cartao.id,
    data_compra: '2027-01-10',
  });
  const recusa = await p.mudar('POST', '/baixas', { tipo: 'compra_parcelada', id: fone.id });
  expect((await erroDe(recusa)).mensagem).toBe('Essa compra é no cartão: a parcela já sai na fatura.');
});

test('RN05 e RN07 o certo que não veio até o mês fechar vira um aviso, uma vez só', async () => {
  const p = await preparar();
  await p.certo('POST', '/valores-a-receber', { ...JOAO, conta_como_certo: 1 });
  await p.certo('POST', '/valores-a-receber', { ...JOAO, descricao: 'Bicicleta' });
  p.db.$client.exec("UPDATE valor_a_receber SET criado_em = '2027-01-10T15:00:00.000Z'");
  const avisos = () =>
    p.db.$client.prepare("SELECT texto FROM pergunta WHERE chave LIKE 'certo_nao_veio:%'").pluck().all();
  const id = Number(
    p.db.$client
      .prepare(
        `INSERT INTO execucao (criado_em, rotina, gatilho, inicio_em, fim_em, resultado)
         VALUES ('2027-01-31T15:00:00.000Z', 'busca', 'agenda', '2027-01-31T15:00:00.000Z',
                 '2027-01-31T15:01:00.000Z', 'ok')`,
      )
      .run().lastInsertRowid,
  );
  avisarCertoQueNaoVeio(p.db, '2027-01-31', id);
  expect(avisos()).toEqual([]);
  avisarCertoQueNaoVeio(p.db, '2027-02-01', id);
  avisarCertoQueNaoVeio(p.db, '2027-02-02', id);
  expect(avisos()).toEqual([
    'Faltam R$ 200 de Som (1/3), que contavam como certo no mês passado. Agora só contam quando entrarem. Se não vierem mais, dá para mudar em Ajustes, A receber.',
  ]);
});
