// Dívidas no servidor (S03, Tarefa 5: RF18, RF20, RN11): o cadastro, a baixa à mão de cada parcela e a sobra.
import type { DetalheMes } from '@appfinanceiro/core';
import { describe, expect, test } from 'vitest';
import { erroDe, json, prepararComRelogio } from './ajuda';

// 18/12/2026 ao meio-dia em São Paulo: o "mês de hoje" é 2026-12.
const AGORA = new Date('2026-12-18T15:00:00.000Z');

type Item = Record<string, unknown> & { id: number };
type Preparado = Awaited<ReturnType<typeof prepararComRelogio>>;

const DIVIDA = { pessoa: 'Tia Rosa', descricao: 'Geladeira', numero_parcelas: 3, primeiro_mes: '2027-01' };

async function criarDivida(p: Preparado, corpo: object): Promise<{ operacao_id: number; item: Item }> {
  const resposta = await p.mudar('POST', '/api/v1/dividas', { ...DIVIDA, ...corpo });
  expect(resposta.status, JSON.stringify(await resposta.clone().json())).toBe(201);
  return json(resposta);
}

async function pagar(p: Preparado, corpo: object): Promise<Response> {
  return p.mudar('POST', '/api/v1/baixas', { tipo: 'divida', ...corpo });
}

describe('cadastro de dívidas (RF18, RN11)', () => {
  test('RN11 dívida de R$ 100 em 3x grava 3334, 3333 e 3333', async () => {
    const p = await prepararComRelogio(AGORA);
    const { item } = await criarDivida(p, { total_centavos: 10000 });
    expect(item).toMatchObject({
      total_centavos: 10000,
      primeira_parcela_centavos: 3334,
      valor_parcela_centavos: 3333,
      juros_mes_centesimos: null,
      parcelas: [
        { numero: 1, mes: '2027-01', valor_centavos: 3334, paga: false, lancamento_id: null },
        { numero: 2, mes: '2027-02', valor_centavos: 3333, paga: false, lancamento_id: null },
        { numero: 3, mes: '2027-03', valor_centavos: 3333, paga: false, lancamento_id: null },
      ],
    });
  });

  test('RF18 dívida só com o valor da parcela grava o total de parcela × número', async () => {
    const p = await prepararComRelogio(AGORA);
    const { item } = await criarDivida(p, { valor_parcela_centavos: 25000, numero_parcelas: 4 });
    expect(item).toMatchObject({
      total_centavos: 100000,
      primeira_parcela_centavos: 25000,
      valor_parcela_centavos: 25000,
    });
  });

  test('RF18 o total e a parcela que não fecham dão VALIDACAO; os que fecham valem', async () => {
    const p = await prepararComRelogio(AGORA);
    const errado = await p.mudar('POST', '/api/v1/dividas', {
      ...DIVIDA,
      total_centavos: 10000,
      valor_parcela_centavos: 3000,
    });
    expect(errado.status).toBe(400);
    expect((await erroDe(errado)).campos).toHaveProperty('valor_parcela_centavos');

    const { item } = await criarDivida(p, { total_centavos: 10000, valor_parcela_centavos: 3333 });
    expect(item).toMatchObject({ primeira_parcela_centavos: 3334, valor_parcela_centavos: 3333 });
  });

  test('RF18 sem o total e sem a parcela dá VALIDACAO, e os juros (RF19) ainda dão VALIDACAO', async () => {
    const p = await prepararComRelogio(AGORA);
    const semValor = await p.mudar('POST', '/api/v1/dividas', DIVIDA);
    expect(semValor.status).toBe(400);
    expect((await erroDe(semValor)).campos).toHaveProperty('total_centavos');

    const comJuros = await p.mudar('POST', '/api/v1/dividas', {
      ...DIVIDA,
      total_centavos: 10000,
      juros_mes_centesimos: 200,
    });
    expect(comJuros.status).toBe(400);
    expect((await erroDe(comJuros)).campos).toHaveProperty('juros_mes_centesimos');
  });

  test('RF18 campo com número de cartão dá VALIDACAO, no cadastro e na edição', async () => {
    const p = await prepararComRelogio(AGORA);
    const criou = await p.mudar('POST', '/api/v1/dividas', {
      ...DIVIDA,
      total_centavos: 10000,
      numero_cartao: '5555666677778888',
    });
    expect(criou.status).toBe(400);
    expect((await erroDe(criou)).campos).toHaveProperty('numero_cartao');

    const { item } = await criarDivida(p, { total_centavos: 10000 });
    const editou = await p.mudar('PATCH', `/api/v1/dividas/${item.id}`, { card_number: '1234' });
    expect(editou.status).toBe(400);
  });

  test('RN11 a dívida sai da sobra de cada mês até acabar', async () => {
    const p = await prepararComRelogio(AGORA);
    await criarDivida(p, { total_centavos: 10000 });
    const meses = await json<{ mes: string; parcelas_centavos: number }[]>(
      await p.ler('/api/v1/meses?de=2027-01&ate=2027-04'),
    );
    expect(meses.map((m) => m.parcelas_centavos)).toEqual([3334, 3333, 3333, 0]);
  });
});

describe('"Paguei esta parcela" (RF20, decisão 7)', () => {
  test('RF20 a baixa de dívida sem número paga a primeira parcela em aberto; repetir a mesma dá CONFLITO', async () => {
    const p = await prepararComRelogio(AGORA);
    const { item: divida } = await criarDivida(p, { total_centavos: 10000 });

    const primeira = await pagar(p, { id: divida.id, data: '2026-12-18', forma_pagamento: 'pix' });
    expect(primeira.status).toBe(201);
    expect((await json<{ item: Item }>(primeira)).item).toMatchObject({
      divida_id: divida.id,
      numero_parcela: 1,
      valor_centavos: 3334,
      mes_caixa: '2027-01',
      descricao: 'Geladeira (1/3)',
      ligacao_definida_por: 'pessoa',
      origem: 'tela',
    });

    const segunda = await pagar(p, { id: divida.id, data: '2026-12-18', forma_pagamento: 'pix' });
    expect((await json<{ item: Item }>(segunda)).item).toMatchObject({
      numero_parcela: 2,
      valor_centavos: 3333,
      mes_caixa: '2027-02',
    });

    const repetida = await pagar(p, { id: divida.id, numero_parcela: 1, forma_pagamento: 'pix' });
    expect(repetida.status).toBe(409);
    expect((await erroDe(repetida)).codigo).toBe('CONFLITO');
  });

  test('RF20 a dívida diz quais parcelas já foram pagas e por qual lançamento', async () => {
    const p = await prepararComRelogio(AGORA);
    const { item } = await criarDivida(p, { total_centavos: 10000 });
    const outra = await criarDivida(p, { descricao: 'Fogão', total_centavos: 9000 });
    interface Parcela {
      numero: number;
      paga: boolean;
      lancamento_id: number | null;
    }
    const pagas = async () => {
      const lista = await json<(Item & { parcelas: Parcela[] })[]>(await p.ler('/api/v1/dividas'));
      const uma = await json<{ parcelas: Parcela[] }>(await p.ler(`/api/v1/dividas/${item.id}`));
      const daLista = lista.find((d) => d.id === item.id)?.parcelas;
      expect(daLista).toEqual(uma.parcelas);
      // A outra dívida não é tocada pelo pagamento desta.
      expect(lista.find((d) => d.id === outra.item.id)?.parcelas.every((x) => !x.paga)).toBe(true);
      return uma.parcelas.map((x) => [x.numero, x.paga, x.lancamento_id]);
    };

    // Paga fora de ordem: a 2ª antes da 1ª.
    const pagou = await json<{ operacao_id: number }>(
      await pagar(p, { id: item.id, numero_parcela: 2, data: '2026-12-18', forma_pagamento: 'pix' }),
    );
    const { id } = p.db.$client.prepare('SELECT id FROM lancamento WHERE divida_id = ?').get(item.id) as {
      id: number;
    };
    expect(await pagas()).toEqual([
      [1, false, null],
      [2, true, id],
      [3, false, null],
    ]);

    await p.mudar('POST', `/api/v1/operacoes/${pagou.operacao_id}/desfazer`);
    expect((await pagas()).map(([, paga]) => paga)).toEqual([false, false, false]);
  });

  test('RN11 a parcela paga conta o real no mês dela, e a prevista some', async () => {
    const p = await prepararComRelogio(AGORA);
    const { item: divida } = await criarDivida(p, { total_centavos: 10000 });
    await pagar(p, { id: divida.id, valor_centavos: 3500, forma_pagamento: 'pix' });

    const janeiro = await json<DetalheMes>(await p.ler('/api/v1/meses/2027-01'));
    expect(janeiro.parcelas_centavos).toBe(3500);
    expect(janeiro.linhas.filter((l) => l.tipo === 'divida')).toEqual([
      expect.objectContaining({ real_centavos: 3500, estado: 'real', ligado_a: divida.id }),
    ]);
  });

  test('RF20 liga um gasto que já existe à parcela, e o Desfazer solta', async () => {
    const p = await prepararComRelogio(AGORA);
    const { item: divida } = await criarDivida(p, { total_centavos: 10000 });
    const gasto = await json<{ item: Item }>(
      await p.mudar('POST', '/api/v1/lancamentos', {
        sentido: 'sai',
        valor_centavos: 3334,
        data: '2026-12-17',
        descricao: 'Pix para a tia',
        forma_pagamento: 'pix',
      }),
    );

    const ligou = await pagar(p, { id: divida.id, numero_parcela: 1, lancamento_id: gasto.item.id });
    expect(ligou.status).toBe(200);
    const { operacao_id, item } = await json<{ operacao_id: number; item: Item }>(ligou);
    expect(item).toMatchObject({ divida_id: divida.id, numero_parcela: 1, mes_caixa: '2027-01' });

    const desfez = await p.mudar('POST', `/api/v1/operacoes/${operacao_id}/desfazer`);
    expect(desfez.status).toBe(200);
    const depois = await json<Item>(await p.ler(`/api/v1/lancamentos/${gasto.item.id}`));
    expect(depois).toMatchObject({ divida_id: null, numero_parcela: null, mes_caixa: '2026-12' });
  });

  test('a baixa de dívida não aceita o mês, nem parcela que não existe', async () => {
    const p = await prepararComRelogio(AGORA);
    const { item: divida } = await criarDivida(p, { total_centavos: 10000 });

    const comMes = await pagar(p, { id: divida.id, mes: '2027-01' });
    expect(comMes.status).toBe(400);
    expect((await erroDe(comMes)).campos).toHaveProperty('mes');

    const quarta = await pagar(p, { id: divida.id, numero_parcela: 4 });
    expect(quarta.status).toBe(400);
    expect((await erroDe(quarta)).campos).toHaveProperty('numero_parcela');

    const numeroNaConta = await p.mudar('POST', '/api/v1/baixas', {
      tipo: 'conta_fixa',
      id: 1,
      numero_parcela: 1,
    });
    expect(numeroNaConta.status).toBe(400);
  });

  test('com todas as parcelas pagas, a próxima baixa dá CONFLITO', async () => {
    const p = await prepararComRelogio(AGORA);
    const { item: divida } = await criarDivida(p, { total_centavos: 10000, numero_parcelas: 1 });
    expect((await pagar(p, { id: divida.id })).status).toBe(201);
    const outra = await pagar(p, { id: divida.id });
    expect(outra.status).toBe(409);
  });

  test('menos parcelas que uma já paga dá CONFLITO; excluir com parcela paga só marca excluido_em', async () => {
    const p = await prepararComRelogio(AGORA);
    const { item: divida } = await criarDivida(p, { total_centavos: 10000 });
    await pagar(p, { id: divida.id });
    await pagar(p, { id: divida.id });

    const menos = await p.mudar('PATCH', `/api/v1/dividas/${divida.id}`, {
      numero_parcelas: 1,
      total_centavos: 10000,
    });
    expect(menos.status).toBe(409);

    const excluiu = await json<{ item: Item | null }>(
      await p.mudar('DELETE', `/api/v1/dividas/${divida.id}`),
    );
    expect(excluiu.item?.['excluido_em']).not.toBeNull();
  });

  test('editar só o número de parcelas sem o valor dá VALIDACAO; com o total, recalcula', async () => {
    const p = await prepararComRelogio(AGORA);
    const { item: divida } = await criarDivida(p, { total_centavos: 10000 });

    const ambiguo = await p.mudar('PATCH', `/api/v1/dividas/${divida.id}`, { numero_parcelas: 4 });
    expect(ambiguo.status).toBe(400);

    const editou = await json<{ item: Item }>(
      await p.mudar('PATCH', `/api/v1/dividas/${divida.id}`, { numero_parcelas: 4, total_centavos: 10000 }),
    );
    expect(editou.item).toMatchObject({ numero_parcelas: 4, valor_parcela_centavos: 2500 });
  });
});
