// Desejos no servidor (S03, Tarefa 5: RF22–RF25, RN04): o cadastro, "Mudar de mês", "Comprei" e "Desisti".
import type { DetalheMes, ResumoMes } from '@appfinanceiro/core';
import { describe, expect, test } from 'vitest';
import { erroDe, json, prepararComRelogio } from './ajuda';

// 18/12/2026 ao meio-dia em São Paulo: o "mês de hoje" é 2026-12.
const AGORA = new Date('2026-12-18T15:00:00.000Z');

type Item = Record<string, unknown> & { id: number };
type Preparado = Awaited<ReturnType<typeof prepararComRelogio>>;

// Fecha dia 25 e vence dia 5 (o exemplo da RN08).
const NUBANK = { apelido: 'Nubank', dia_fechamento: 25, dia_vencimento: 5 };

async function criar(p: Preparado, caminho: string, corpo: unknown): Promise<Item> {
  const resposta = await p.mudar('POST', caminho, corpo);
  expect(resposta.status, JSON.stringify(await resposta.clone().json())).toBe(201);
  return (await json<{ item: Item }>(resposta)).item;
}

const desejo = (p: Preparado, corpo: object) =>
  criar(p, '/api/v1/desejos', { descricao: 'TV', mes: '2027-01', ...corpo });

async function mes(p: Preparado, m: string): Promise<DetalheMes> {
  return json(await p.ler(`/api/v1/meses/${m}`));
}

async function quantasOperacoes(p: Preparado): Promise<number> {
  return (p.db.$client.prepare('SELECT count(*) AS n FROM operacao').get() as { n: number }).n;
}

describe('cadastro de desejos (RF22, RF23)', () => {
  test('RF22 desejo à vista: uma parcela só, no mês escolhido', async () => {
    const p = await prepararComRelogio(AGORA);
    const item = await desejo(p, { valor_parcela_centavos: 200000 });
    expect(item).toMatchObject({
      numero_parcelas: 1,
      valor_parcela_centavos: 200000,
      primeira_parcela_centavos: 200000,
      mes: '2027-01',
      situacao: 'planejado',
      situacao_em: null,
    });
    expect((await mes(p, '2027-01')).desejos_centavos).toBe(200000);
  });

  test('RF23 desejo em 3x pesa nos três meses, com os centavos da divisão na 1ª', async () => {
    const p = await prepararComRelogio(AGORA);
    await desejo(p, { total_centavos: 100000, numero_parcelas: 3 });
    const meses = await json<ResumoMes[]>(await p.ler('/api/v1/meses?de=2027-01&ate=2027-04'));
    expect(meses.map((m) => m.desejos_centavos)).toEqual([33334, 33333, 33333, 0]);
  });

  test('desejo num mês que já passou dá VALIDACAO (decisão 3)', async () => {
    const p = await prepararComRelogio(AGORA);
    const resposta = await p.mudar('POST', '/api/v1/desejos', {
      descricao: 'TV',
      mes: '2026-11',
      valor_parcela_centavos: 1000,
    });
    expect(resposta.status).toBe(400);
    expect((await erroDe(resposta)).campos).toHaveProperty('mes');
  });

  test('RF24 "Mudar de mês" é um PATCH no mês, com Desfazer', async () => {
    const p = await prepararComRelogio(AGORA);
    const item = await desejo(p, { valor_parcela_centavos: 50000 });
    const mudou = await json<{ operacao_id: number; item: Item }>(
      await p.mudar('PATCH', `/api/v1/desejos/${item.id}`, { mes: '2027-03' }),
    );
    expect(mudou.item).toMatchObject({ mes: '2027-03', numero_parcelas: 1, valor_parcela_centavos: 50000 });
    expect((await mes(p, '2027-01')).desejos_centavos).toBe(0);

    await p.mudar('POST', `/api/v1/operacoes/${mudou.operacao_id}/desfazer`);
    expect((await mes(p, '2027-01')).desejos_centavos).toBe(50000);
  });
});

describe('"Comprei" e "Desisti" (RF25, RN04)', () => {
  test('RF25 comprar à vista vira lançamento, o livre não muda, e o Desfazer volta o desejo', async () => {
    const p = await prepararComRelogio(AGORA);
    const item = await desejo(p, { valor_parcela_centavos: 50000 });
    const antes = await mes(p, '2027-01');

    const resposta = await p.mudar('POST', `/api/v1/desejos/${item.id}/comprar`, {
      data: '2027-01-10',
      forma_pagamento: 'pix',
    });
    expect(resposta.status).toBe(200);
    const comprou = await json<{
      operacao_id: number;
      item: Item;
      lancamento: Item;
      compra_parcelada: Item | null;
    }>(resposta);
    expect(comprou.item).toMatchObject({ situacao: 'comprado' });
    expect(comprou.item['situacao_em']).not.toBeNull();
    expect(comprou.compra_parcelada).toBeNull();
    expect(comprou.lancamento).toMatchObject({
      desejo_id: item.id,
      ligacao_definida_por: 'pessoa',
      valor_centavos: 50000,
      mes_caixa: '2027-01',
      descricao: 'TV',
      origem: 'tela',
    });

    const depois = await mes(p, '2027-01');
    expect(depois.livre_centavos).toBe(antes.livre_centavos);
    expect(depois.dia_a_dia_centavos).toBe(antes.dia_a_dia_centavos);
    expect(depois.linhas.filter((l) => l.tipo === 'desejo')).toEqual([
      expect.objectContaining({ descricao: 'TV', real_centavos: 50000, estado: 'real' }),
    ]);

    const desfez = await p.mudar('POST', `/api/v1/operacoes/${comprou.operacao_id}/desfazer`);
    expect(desfez.status).toBe(200);
    expect(await json<Item>(await p.ler(`/api/v1/desejos/${item.id}`))).toMatchObject({
      situacao: 'planejado',
      situacao_em: null,
    });
    expect(p.db.$client.prepare('SELECT count(*) AS n FROM lancamento').get()).toEqual({ n: 0 });
  });

  test('RF25 comprar parcelado vira compra parcelada no mês da fatura', async () => {
    const p = await prepararComRelogio(AGORA);
    const cartao = await criar(p, '/api/v1/cartoes', NUBANK);
    const item = await desejo(p, { valor_parcela_centavos: 30000, numero_parcelas: 3 });

    // Dia 26, depois do fechamento: a fatura fecha em 25/01 e vence em 05/02.
    const comprou = await json<{ operacao_id: number; compra_parcelada: Item; lancamento: Item | null }>(
      await p.mudar('POST', `/api/v1/desejos/${item.id}/comprar`, {
        data: '2026-12-26',
        forma_pagamento: 'cartao',
        cartao_id: cartao.id,
      }),
    );
    expect(comprou.lancamento).toBeNull();
    expect(comprou.compra_parcelada).toMatchObject({
      desejo_id: item.id,
      cartao_id: cartao.id,
      numero_parcelas: 3,
      valor_parcela_centavos: 30000,
      primeiro_mes: '2027-02',
      parcelas: [
        { numero: 1, mes: '2027-02', valor_centavos: 30000 },
        { numero: 2, mes: '2027-03', valor_centavos: 30000 },
        { numero: 3, mes: '2027-04', valor_centavos: 30000 },
      ],
    });
    // O mesmo formato da rota de compras parceladas.
    expect(await json(await p.ler(`/api/v1/compras-parceladas/${comprou.compra_parcelada.id}`))).toEqual(
      comprou.compra_parcelada,
    );
    const meses = await json<ResumoMes[]>(await p.ler('/api/v1/meses?de=2027-01&ate=2027-05'));
    expect(meses.map((m) => [m.parcelas_centavos, m.desejos_centavos])).toEqual([
      [0, 0],
      [30000, 0],
      [30000, 0],
      [30000, 0],
      [0, 0],
    ]);

    // Excluir o desejo com a compra parcelada só marca: o banco recusa apagá-lo.
    const excluiu = await json<{ item: Item | null }>(await p.mudar('DELETE', `/api/v1/desejos/${item.id}`));
    expect(excluiu.item?.['excluido_em']).not.toBeNull();
  });

  test('RN09 comprar parcelado sem cartão dá VALIDACAO: parcelado, por enquanto, só no cartão', async () => {
    const p = await prepararComRelogio(AGORA);
    const item = await desejo(p, { valor_parcela_centavos: 30000, numero_parcelas: 3 });
    for (const forma of ['outro', 'pix']) {
      const resposta = await p.mudar('POST', `/api/v1/desejos/${item.id}/comprar`, {
        data: '2026-12-18',
        forma_pagamento: forma,
      });
      expect(resposta.status).toBe(400);
      const erro = await erroDe(resposta);
      expect(erro.mensagem).toBe('Parcelado, por enquanto, só no cartão.');
      expect(erro.campos).toHaveProperty('forma_pagamento');
    }
    expect(p.db.$client.prepare('SELECT count(*) AS n FROM compra_parcelada').get()).toEqual({ n: 0 });
  });

  test('RF25 comprar com o preço real: à vista vira o valor do gasto, parcelado é dividido (RN09)', async () => {
    const p = await prepararComRelogio(AGORA);
    const cartao = await criar(p, '/api/v1/cartoes', NUBANK);
    const avista = await desejo(p, { valor_parcela_centavos: 50000 });
    const pago = await json<{ lancamento: Item }>(
      await p.mudar('POST', `/api/v1/desejos/${avista.id}/comprar`, {
        data: '2026-12-18',
        forma_pagamento: 'pix',
        valor_centavos: 45000,
      }),
    );
    expect(pago.lancamento['valor_centavos']).toBe(45000);

    const parcelado = await desejo(p, { valor_parcela_centavos: 30000, numero_parcelas: 3 });
    const compra = await json<{ compra_parcelada: Item }>(
      await p.mudar('POST', `/api/v1/desejos/${parcelado.id}/comprar`, {
        data: '2026-12-18',
        forma_pagamento: 'cartao',
        cartao_id: cartao.id,
        valor_centavos: 100000,
      }),
    );
    expect(compra.compra_parcelada).toMatchObject({
      primeira_parcela_centavos: 33334,
      valor_parcela_centavos: 33333,
    });

    const outro = await desejo(p, { valor_parcela_centavos: 30000, numero_parcelas: 3 });
    const pouco = await p.mudar('POST', `/api/v1/desejos/${outro.id}/comprar`, {
      data: '2026-12-18',
      forma_pagamento: 'cartao',
      cartao_id: cartao.id,
      valor_centavos: 2,
    });
    expect((await erroDe(pouco)).campos).toHaveProperty('valor_centavos');
  });

  test('RN04 tirar o gasto do desejo comprado volta o desejo para planejado, e o Desfazer devolve', async () => {
    const p = await prepararComRelogio(AGORA);
    const item = await desejo(p, { valor_parcela_centavos: 50000 });
    const comprou = await json<{ lancamento: Item }>(
      await p.mudar('POST', `/api/v1/desejos/${item.id}/comprar`, {
        data: '2026-12-18',
        forma_pagamento: 'pix',
      }),
    );
    const tirou = await p.mudar('DELETE', `/api/v1/lancamentos/${comprou.lancamento.id}`);
    expect(tirou.status).toBe(200);
    expect(await json<Item>(await p.ler(`/api/v1/desejos/${item.id}`))).toMatchObject({
      situacao: 'planejado',
      situacao_em: null,
    });
    expect((await mes(p, '2027-01')).desejos_centavos).toBe(50000);

    const { operacao_id } = await json<{ operacao_id: number }>(tirou);
    expect((await p.mudar('POST', `/api/v1/operacoes/${operacao_id}/desfazer`)).status).toBe(200);
    expect(await json<Item>(await p.ler(`/api/v1/desejos/${item.id}`))).toMatchObject({
      situacao: 'comprado',
    });
    expect(await json<Item>(await p.ler(`/api/v1/lancamentos/${comprou.lancamento.id}`))).toMatchObject({
      desejo_id: item.id,
    });
  });

  test('RN04 excluir a compra parcelada do desejo volta o desejo para planejado, e dá para comprar de novo', async () => {
    const p = await prepararComRelogio(AGORA);
    const cartao = await criar(p, '/api/v1/cartoes', NUBANK);
    const item = await desejo(p, { valor_parcela_centavos: 30000, numero_parcelas: 3 });
    const compra = { data: '2026-12-18', forma_pagamento: 'cartao', cartao_id: cartao.id };
    const comprou = await json<{ compra_parcelada: Item }>(
      await p.mudar('POST', `/api/v1/desejos/${item.id}/comprar`, compra),
    );
    const excluiu = await p.mudar('DELETE', `/api/v1/compras-parceladas/${comprou.compra_parcelada.id}`);
    expect(excluiu.status).toBe(200);
    expect(await json<Item>(await p.ler(`/api/v1/desejos/${item.id}`))).toMatchObject({
      situacao: 'planejado',
      situacao_em: null,
    });

    const { operacao_id } = await json<{ operacao_id: number }>(excluiu);
    expect((await p.mudar('POST', `/api/v1/operacoes/${operacao_id}/desfazer`)).status).toBe(200);
    expect(await json<Item>(await p.ler(`/api/v1/desejos/${item.id}`))).toMatchObject({
      situacao: 'comprado',
    });

    // Excluída de novo, a compra que já tem parcela paga só é marcada, e solta o desejo.
    const parcela = await p.mudar('POST', '/api/v1/lancamentos', {
      sentido: 'sai',
      valor_centavos: 30000,
      data: '2026-12-18',
      descricao: 'Parcela',
      forma_pagamento: 'pix',
    });
    const parcelaId = (await json<{ item: Item }>(parcela)).item.id;
    p.db.$client
      .prepare(
        "UPDATE lancamento SET compra_parcelada_id = ?, numero_parcela = 1, ligacao_definida_por = 'pessoa' WHERE id = ?",
      )
      .run(comprou.compra_parcelada.id, parcelaId);
    const marcou = await json<{ item: Item }>(
      await p.mudar('DELETE', `/api/v1/compras-parceladas/${comprou.compra_parcelada.id}`),
    );
    expect(marcou.item).toMatchObject({ desejo_id: null });
    expect(marcou.item['excluido_em']).not.toBeNull();
    expect((await p.mudar('POST', `/api/v1/desejos/${item.id}/comprar`, compra)).status).toBe(200);
  });

  test('RF25 comprar ou desistir duas vezes dá CONFLITO', async () => {
    const p = await prepararComRelogio(AGORA);
    const comprado = await desejo(p, { valor_parcela_centavos: 1000 });
    const compra = { data: '2026-12-18', forma_pagamento: 'pix' };
    expect((await p.mudar('POST', `/api/v1/desejos/${comprado.id}/comprar`, compra)).status).toBe(200);
    expect((await p.mudar('POST', `/api/v1/desejos/${comprado.id}/comprar`, compra)).status).toBe(409);
    expect((await p.mudar('POST', `/api/v1/desejos/${comprado.id}/desistir`)).status).toBe(409);
    expect((await p.mudar('PATCH', `/api/v1/desejos/${comprado.id}`, { mes: '2027-02' })).status).toBe(409);

    const desistido = await desejo(p, { valor_parcela_centavos: 1000 });
    const desistiu = await p.mudar('POST', `/api/v1/desejos/${desistido.id}/desistir`);
    expect(desistiu.status).toBe(200);
    expect((await json<{ item: Item }>(desistiu)).item).toMatchObject({ situacao: 'desistiu' });
    expect((await p.mudar('POST', `/api/v1/desejos/${desistido.id}/desistir`)).status).toBe(409);
    expect((await p.mudar('POST', `/api/v1/desejos/${desistido.id}/comprar`, compra)).status).toBe(409);
    expect((await mes(p, '2027-01')).desejos_centavos).toBe(0);
  });

  test('a mesma Chave-Comando no comprar devolve a primeira resposta, sem lançar de novo', async () => {
    const p = await prepararComRelogio(AGORA);
    const item = await desejo(p, { valor_parcela_centavos: 1000 });
    const pedido = (chave: string) =>
      p.app.request(`/api/v1/desejos/${item.id}/comprar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: p.cookie, 'Chave-Comando': chave },
        body: JSON.stringify({ data: '2026-12-18', forma_pagamento: 'pix' }),
      });
    const primeira = await json<{ operacao_id: number }>(await pedido('chave-do-teste-1'));
    const repetida = await pedido('chave-do-teste-1');
    expect(repetida.status).toBe(200);
    expect((await json<{ operacao_id: number }>(repetida)).operacao_id).toBe(primeira.operacao_id);
    expect(await quantasOperacoes(p)).toBe(2);
  });

  test('comprar no cartão pede o cartão; o número do cartão nunca entra', async () => {
    const p = await prepararComRelogio(AGORA);
    const item = await desejo(p, { valor_parcela_centavos: 1000 });
    const semCartao = await p.mudar('POST', `/api/v1/desejos/${item.id}/comprar`, {
      data: '2026-12-18',
      forma_pagamento: 'cartao',
    });
    expect(semCartao.status).toBe(400);
    expect((await erroDe(semCartao)).campos).toHaveProperty('cartao_id');

    const comNumero = await p.mudar('POST', `/api/v1/desejos/${item.id}/comprar`, {
      data: '2026-12-18',
      forma_pagamento: 'pix',
      numero_cartao: '5555666677778888',
    });
    expect(comNumero.status).toBe(400);
  });
});
