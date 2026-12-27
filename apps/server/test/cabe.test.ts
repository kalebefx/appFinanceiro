// O "cabe?" no servidor (S03, Tarefa 5: RF22–RF24, RF29, RN08, RN13–RN15): o POST /cabe e o "Mudar de mês".
// A conta é do packages/core; aqui se confere o que a rota lê, tira e devolve.
import type { ResumoMes } from '@appfinanceiro/core';
import { describe, expect, test } from 'vitest';
import { erroDe, json, prepararComRelogio } from './ajuda';

// 18/12/2026 ao meio-dia em São Paulo: o "mês de hoje" é 2026-12.
const AGORA = new Date('2026-12-18T15:00:00.000Z');

type Item = Record<string, unknown> & { id: number };
type Preparado = Awaited<ReturnType<typeof prepararComRelogio>>;

interface RespostaCabe {
  resposta: string;
  mes_que_aperta: string | null;
  primeiro_mes_que_cabe: string | null;
  guardado_necessario_centavos: null;
  meses: { mes: string; livre_antes_centavos: number; livre_depois_centavos: number; situacao: string }[];
}

async function criar(p: Preparado, caminho: string, corpo: unknown): Promise<Item> {
  const resposta = await p.mudar('POST', caminho, corpo);
  expect(resposta.status, JSON.stringify(await resposta.clone().json())).toBe(201);
  return (await json<{ item: Item }>(resposta)).item;
}

/** Salário certo de R$ 3.000, aluguel de R$ 1.200 e dia a dia de R$ 1.000: livre de R$ 800 e folga de R$ 150. */
async function preparar(): Promise<Preparado> {
  const p = await prepararComRelogio(AGORA);
  await criar(p, '/api/v1/entradas', {
    nome: 'Salário',
    tipo: 'salario',
    valor_centavos: 300000,
    certeza: 'certa',
    recorrente: 1,
    dia_inicio: 1,
    dia_fim: 5,
  });
  await criar(p, '/api/v1/contas-fixas', {
    nome: 'Aluguel',
    tipo: 'moradia',
    valor_centavos: 120000,
    valor_varia: 0,
    dia_vencimento: 10,
  });
  expect((await p.mudar('PUT', '/api/v1/ajustes', { dia_a_dia_centavos: 100000 })).status).toBe(200);
  return p;
}

const perguntar = (p: Preparado, corpo: object) => p.mudar('POST', '/api/v1/cabe', corpo);

async function cabe(p: Preparado, corpo: object): Promise<RespostaCabe> {
  const resposta = await perguntar(p, corpo);
  expect(resposta.status, JSON.stringify(await resposta.clone().json())).toBe(200);
  return json(resposta);
}

const quantas = (p: Preparado, tabela: string) =>
  (p.db.$client.prepare(`SELECT count(*) AS n FROM ${tabela}`).get() as { n: number }).n;

describe('POST /cabe (RF22, RF29, RN13–RN15)', () => {
  test.each([
    [30000, 'cabe'],
    [70000, 'apertado'],
    [90000, 'nao_cabe'],
  ])('RN13 compra de %i centavos em janeiro → %s', async (valor, esperado) => {
    const p = await preparar();
    const r = await cabe(p, { numero_parcelas: 1, valor_parcela_centavos: valor, mes: '2027-01' });
    expect(r.resposta).toBe(esperado);
    expect(r.guardado_necessario_centavos).toBeNull();
    const janeiro = r.meses.find((m) => m.mes === '2027-01');
    expect(janeiro).toMatchObject({ livre_antes_centavos: 80000, livre_depois_centavos: 80000 - valor });
  });

  test('RF22 POST /cabe não grava nada: nenhuma operação nova', async () => {
    const p = await preparar();
    const antes = quantas(p, 'operacao');
    await cabe(p, { numero_parcelas: 3, valor_parcela_centavos: 10000, mes: '2027-02' });
    expect(quantas(p, 'operacao')).toBe(antes);
    expect(quantas(p, 'desejo')).toBe(0);
  });

  test('sem o mês, vale o mês de hoje; mês que já passou dá VALIDACAO, nunca erro interno', async () => {
    const p = await preparar();
    const r = await cabe(p, { numero_parcelas: 1, valor_parcela_centavos: 1000 });
    expect(r.meses[0]?.mes).toBe('2026-12');
    expect(r.meses[0]?.livre_depois_centavos).toBe((r.meses[0]?.livre_antes_centavos ?? 0) - 1000);

    const passou = await perguntar(p, { numero_parcelas: 1, valor_parcela_centavos: 1000, mes: '2026-11' });
    expect(passou.status).toBe(400);
    expect((await erroDe(passou)).campos).toHaveProperty('mes');
  });

  test('RN08 POST /cabe no cartão começa no mês da fatura', async () => {
    const p = await preparar();
    // Hoje é 18/12, antes do fechamento (25): a fatura vence em 05/01.
    const cartao = await criar(p, '/api/v1/cartoes', {
      apelido: 'Nubank',
      dia_fechamento: 25,
      dia_vencimento: 5,
    });
    const r = await cabe(p, { numero_parcelas: 1, valor_parcela_centavos: 10000, cartao_id: cartao.id });
    const mudou = r.meses.filter((m) => m.livre_antes_centavos !== m.livre_depois_centavos).map((m) => m.mes);
    expect(mudou[0]).toBe('2027-01');

    const comMes = await perguntar(p, {
      numero_parcelas: 1,
      valor_parcela_centavos: 10000,
      cartao_id: cartao.id,
      mes: '2027-03',
    });
    expect(comMes.status).toBe(400);
    const semCartao = await perguntar(p, {
      numero_parcelas: 1,
      valor_parcela_centavos: 10000,
      cartao_id: 999,
    });
    expect((await erroDe(semCartao)).campos).toHaveProperty('cartao_id');
  });

  test('RN15 não cabe em janeiro e cabe a partir de fevereiro, com o buraco que passa adiante', async () => {
    const p = await preparar();
    // Janeiro já tem um desejo de R$ 500: sobram R$ 300 nele, e R$ 800 nos outros meses.
    await criar(p, '/api/v1/desejos', {
      descricao: 'Bicicleta',
      valor_parcela_centavos: 50000,
      mes: '2027-01',
    });
    const r = await cabe(p, { numero_parcelas: 1, valor_parcela_centavos: 40000, mes: '2027-01' });
    expect(r).toMatchObject({
      resposta: 'nao_cabe',
      mes_que_aperta: '2027-01',
      primeiro_mes_que_cabe: '2027-02',
    });
  });

  test('o desejo_id tira o próprio desejo da conta, e à vista tem um valor só', async () => {
    const p = await preparar();
    const desejo = await criar(p, '/api/v1/desejos', {
      descricao: 'TV',
      valor_parcela_centavos: 70000,
      mes: '2027-02',
    });
    const r = await cabe(p, {
      numero_parcelas: 1,
      valor_parcela_centavos: 70000,
      mes: '2027-02',
      desejo_id: desejo.id,
    });
    expect(r.resposta).toBe('apertado');
    expect(r.meses.find((m) => m.mes === '2027-02')).toMatchObject({
      livre_antes_centavos: 80000,
      livre_depois_centavos: 10000,
    });

    const doisValores = await perguntar(p, {
      numero_parcelas: 1,
      valor_parcela_centavos: 1000,
      primeira_parcela_centavos: 2000,
    });
    expect((await erroDe(doisValores)).campos).toHaveProperty('primeira_parcela_centavos');
    const semDesejo = await perguntar(p, {
      numero_parcelas: 1,
      valor_parcela_centavos: 1000,
      desejo_id: 999,
    });
    expect((await erroDe(semDesejo)).campos).toHaveProperty('desejo_id');
  });
});

describe('GET /desejos/{id}/onde-cabe (RF24)', () => {
  test('RF24 onde-cabe não conta o próprio desejo duas vezes', async () => {
    const p = await preparar();
    // R$ 700 sozinho deixa o mês apertado (sobra R$ 100); contado duas vezes, não caberia.
    const desejo = await criar(p, '/api/v1/desejos', {
      descricao: 'TV',
      valor_parcela_centavos: 70000,
      mes: '2027-02',
    });
    const meses = await json<{ mes: string; resposta: string; motivo: string | null }[]>(
      await p.ler(`/api/v1/desejos/${desejo.id}/onde-cabe`),
    );
    expect(meses).toHaveLength(12);
    expect(meses[0]?.mes).toBe('2026-12');
    expect(meses.find((m) => m.mes === '2027-02')).toEqual({
      mes: '2027-02',
      resposta: 'apertado',
      motivo: 'fica apertado em fevereiro de 2027',
    });
    // A conta do mês continua com o desejo uma vez só.
    const fevereiro = await json<ResumoMes[]>(await p.ler('/api/v1/meses?de=2027-02&ate=2027-02'));
    expect(fevereiro[0]?.livre_centavos).toBe(10000);
  });

  test('o motivo de quando não cabe é curto, e o desejo que não está planejado dá CONFLITO', async () => {
    const p = await preparar();
    const desejo = await criar(p, '/api/v1/desejos', {
      descricao: 'Moto',
      valor_parcela_centavos: 90000,
      mes: '2027-02',
    });
    const meses = await json<{ mes: string; resposta: string; motivo: string | null }[]>(
      await p.ler(`/api/v1/desejos/${desejo.id}/onde-cabe`),
    );
    expect(meses.find((m) => m.mes === '2027-02')).toEqual({
      mes: '2027-02',
      resposta: 'nao_cabe',
      motivo: 'Fevereiro de 2027 não aguenta',
    });

    await p.mudar('POST', `/api/v1/desejos/${desejo.id}/desistir`);
    expect((await p.ler(`/api/v1/desejos/${desejo.id}/onde-cabe`)).status).toBe(409);
  });
});

describe('GET /desejos: se cada um cabe no mês dele (RF22, RF23)', () => {
  interface NaLista {
    id: number;
    situacao: string;
    mes_passou: boolean;
    cabe: { resposta: string; mes_que_aperta: string | null; motivo: string | null } | null;
  }
  const lista = async (p: Preparado) => json<NaLista[]>(await p.ler('/api/v1/desejos'));

  test('RF22 cada desejo planejado diz se cabe, com o motivo quando não cabe', async () => {
    const p = await preparar();
    // Livre de R$ 800 e folga de R$ 150 em cada mês.
    const valores = [30000, 70000, 90000];
    for (const [i, valor] of valores.entries()) {
      await criar(p, '/api/v1/desejos', {
        descricao: `Desejo ${i}`,
        valor_parcela_centavos: valor,
        mes: `2027-0${2 * i + 1}`,
      });
    }
    const itens = await lista(p);
    expect(itens.map((d) => d.cabe)).toEqual([
      { resposta: 'cabe', mes_que_aperta: null, motivo: null, guardado_necessario_centavos: null },
      {
        resposta: 'apertado',
        mes_que_aperta: '2027-03',
        motivo: 'fica apertado em março de 2027',
        guardado_necessario_centavos: null,
      },
      {
        resposta: 'nao_cabe',
        mes_que_aperta: '2027-05',
        motivo: 'Maio de 2027 não aguenta',
        guardado_necessario_centavos: null,
      },
    ]);
    expect(itens.map((d) => d.mes_passou)).toEqual([false, false, false]);
    // O mesmo formato no desejo sozinho, e a mesma resposta do "Mudar de mês".
    for (const d of itens) {
      expect(await json(await p.ler(`/api/v1/desejos/${d.id}`))).toEqual(d);
      const onde = await json<{ mes: string; resposta: string; motivo: string | null }[]>(
        await p.ler(`/api/v1/desejos/${d.id}/onde-cabe`),
      );
      expect(onde).toContainEqual({
        mes: (d as unknown as { mes: string }).mes,
        resposta: d.cabe?.resposta,
        motivo: d.cabe?.motivo,
      });
    }
  });

  test('RF23 desejo parcelado que não cabe diz qual mês aperta', async () => {
    const p = await preparar();
    await criar(p, '/api/v1/entradas', {
      nome: 'Freela',
      tipo: 'freela',
      valor_centavos: 50000,
      certeza: 'certa',
      recorrente: 0,
      mes: '2027-01',
    });
    await criar(p, '/api/v1/desejos', {
      descricao: 'Sofá',
      valor_parcela_centavos: 90000,
      numero_parcelas: 3,
      mes: '2027-01',
    });
    expect((await lista(p))[0]?.cabe).toMatchObject({ resposta: 'nao_cabe', mes_que_aperta: '2027-02' });
  });

  test('o desejo de um mês que passou vem marcado e sem resposta; o comprado e o desistido também', async () => {
    const p = await preparar();
    const novo = (descricao: string) =>
      criar(p, '/api/v1/desejos', { descricao, valor_parcela_centavos: 1000, mes: '2027-01' });
    const passou = await novo('Passou');
    const comprado = await novo('Comprado');
    const desistido = await novo('Desistido');
    await p.mudar('POST', `/api/v1/desejos/${comprado.id}/comprar`, {
      data: '2026-12-18',
      forma_pagamento: 'pix',
    });
    await p.mudar('POST', `/api/v1/desejos/${desistido.id}/desistir`);
    // O mês virou sem compra: a rota não deixa criar um desejo assim, então o teste grava direto.
    p.db.$client.exec("UPDATE desejo SET mes = '2026-11'");

    const itens = await lista(p);
    expect(itens.map((d) => [d.id, d.situacao, d.mes_passou, d.cabe])).toEqual([
      [passou.id, 'planejado', true, null],
      [comprado.id, 'comprado', false, null],
      [desistido.id, 'desistiu', false, null],
    ]);
  });
});
