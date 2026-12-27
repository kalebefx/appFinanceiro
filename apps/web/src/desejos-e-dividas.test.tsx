// As leituras e as mudanças de desejos, dívidas, chat e uso da IA: o pedido que sai e o que é lido de novo depois.
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect, test } from 'vitest';
import { useAtualizarDepoisDoChat, useComando, type Leitura } from './comando';
import { criarCliente } from './consultas';
import { useBaixaDeParcela, useComprarDesejo, useMudarDesejos, useMudarDividas } from './desejos-e-dividas';
import { useDesejos, useDividas, useMensagens, useOndeCabe, useUsoDaIa } from './leituras';
import {
  ONDE_CABE,
  ROTAS_DA_S03,
  desejo,
  divida,
  instalarApiFalsa,
  mensagem,
  type Rota,
} from './teste/api-falsa';

const RAIZES: Leitura[] = [
  'mes',
  'lancamentos',
  'cartoes',
  'compras-parceladas',
  'categorias',
  'estado',
  'revisao',
  'desejos',
  'dividas',
  'mensagens',
  'uso-ia',
];

function montar<T>(gancho: () => T, rotas: Record<string, Rota> = {}) {
  const api = instalarApiFalsa({ ...ROTAS_DA_S03, ...rotas });
  const cliente = criarCliente();
  const { result } = renderHook(gancho, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={cliente}>{children}</QueryClientProvider>
    ),
  });
  return { ...api, cliente, result };
}

/** Guarda uma leitura de cada lista, roda a mudança e diz quais ficaram velhas. */
async function velhasDepois(cliente: QueryClient, mudar: () => unknown): Promise<string[]> {
  for (const raiz of RAIZES) cliente.setQueryData([raiz, 'x'], {});
  await act(async () => void (await mudar()));
  return RAIZES.filter((raiz) => cliente.getQueryState([raiz, 'x'])?.isInvalidated);
}

test('RF22 guardar um desejo manda o total e relê os desejos e os meses', async () => {
  const { chamadas, cliente, result } = montar(useMudarDesejos);
  const corpo = { descricao: 'TV', mes: '2027-03', numero_parcelas: 3, total_centavos: 200000 };
  const velhas = await velhasDepois(cliente, () => result.current.guardar(corpo));
  expect(chamadas[0]).toMatchObject({ metodo: 'POST', caminho: '/api/v1/desejos', corpo });
  expect(velhas).toEqual(['mes', 'desejos', 'mensagens']);
});

test('RF24 mudar de mês é um PATCH no mês e devolve a operação para o Desfazer', async () => {
  const { chamadas, cliente, result } = montar(useMudarDesejos);
  let operacao: number | undefined;
  const velhas = await velhasDepois(cliente, async () => {
    operacao = (await result.current.mudarDeMes(1, '2027-04'))?.operacao_id;
  });
  expect(chamadas[0]).toMatchObject({
    metodo: 'PATCH',
    caminho: '/api/v1/desejos/1',
    corpo: { mes: '2027-04' },
  });
  expect(operacao).toBe(102);
  expect(velhas).toEqual(['mes', 'desejos', 'mensagens']);
});

test('RF25 desistir relê os desejos e os meses', async () => {
  const { chamadas, cliente, result } = montar(useMudarDesejos);
  const velhas = await velhasDepois(cliente, () => result.current.desistir(1));
  expect(chamadas[0]).toMatchObject({ metodo: 'POST', caminho: '/api/v1/desejos/1/desistir' });
  expect(velhas).toEqual(['mes', 'desejos', 'mensagens']);
});

test('RF25 comprar relê também os lançamentos e as compras parceladas', async () => {
  const { chamadas, cliente, result } = montar(useComprarDesejo);
  const corpo = { data: '2026-12-15', forma_pagamento: 'cartao', cartao_id: 3 } as const;
  const velhas = await velhasDepois(cliente, () => result.current.comprar(1, corpo));
  expect(chamadas[0]).toMatchObject({ metodo: 'POST', caminho: '/api/v1/desejos/1/comprar', corpo });
  expect(velhas).toEqual(['mes', 'lancamentos', 'compras-parceladas', 'desejos']);
});

test('RF18 cadastrar, editar e excluir uma dívida relê as dívidas e os meses', async () => {
  const { chamadas, cliente, result } = montar(useMudarDividas);
  const corpo = {
    pessoa: 'Ana',
    descricao: 'Geladeira',
    numero_parcelas: 3,
    total_centavos: 10000,
    primeiro_mes: '2026-12',
  };
  const todas = ['mes', 'desejos', 'dividas'];
  expect(await velhasDepois(cliente, () => result.current.cadastrar(corpo))).toEqual(todas);
  expect(await velhasDepois(cliente, () => result.current.editar(2, { motivo: null }))).toEqual(todas);
  expect(await velhasDepois(cliente, () => result.current.excluir(2))).toEqual(todas);
  expect(chamadas.map((c) => [c.metodo, c.caminho, c.corpo])).toEqual([
    ['POST', '/api/v1/dividas', corpo],
    ['PATCH', '/api/v1/dividas/2', { motivo: null }],
    ['DELETE', '/api/v1/dividas/2', undefined],
  ]);
});

test('RF20 pagar uma parcela ou ligar um lançamento relê o mês, os lançamentos, a revisão e as dívidas', async () => {
  const { chamadas, cliente, result } = montar(() => useBaixaDeParcela('divida'));
  const todas = ['mes', 'lancamentos', 'revisao', 'desejos', 'dividas'];
  expect(
    await velhasDepois(cliente, () => result.current.pagarParcela(2, { forma_pagamento: 'pix' })),
  ).toEqual(todas);
  expect(await velhasDepois(cliente, () => result.current.ligarLancamento(2, 10, 1))).toEqual(todas);
  expect(await velhasDepois(cliente, () => result.current.ligarLancamento(2, 10))).toEqual(todas);
  expect(chamadas.map((c) => c.corpo)).toEqual([
    { tipo: 'divida', id: 2, forma_pagamento: 'pix' },
    { tipo: 'divida', id: 2, lancamento_id: 10, numero_parcela: 1 },
    { tipo: 'divida', id: 2, lancamento_id: 10 },
  ]);
});

test('RF22 o que muda o mês relê os desejos: o selo "cabe" sai da mesma conta', async () => {
  const { cliente, result } = montar(() => useComando(['mes', 'lancamentos']), {
    'DELETE /api/v1/lancamentos/30': { status: 200, corpo: { operacao_id: 110 } },
  });
  expect(
    await velhasDepois(cliente, () => result.current.executar('DELETE', '/api/v1/lancamentos/30')),
  ).toEqual(['mes', 'lancamentos', 'desejos']);
});

test('o item que mudou por outro aparelho relê a lista e deixa o erro', async () => {
  const { cliente, result } = montar(useMudarDesejos, {
    'POST /api/v1/desejos/1/desistir': {
      status: 409,
      corpo: { erro: { codigo: 'CONFLITO', mensagem: 'Você já desistiu desse desejo.' } },
    },
  });
  expect(await velhasDepois(cliente, () => result.current.desistir(1))).toEqual([
    'mes',
    'desejos',
    'mensagens',
  ]);
  expect(result.current.erro?.mensagem).toBe('Você já desistiu desse desejo.');
});

test('RF26 depois de uma operação do chat, tudo que ela pode ter mudado é lido de novo', async () => {
  const { cliente, result } = montar(useAtualizarDepoisDoChat);
  expect(await velhasDepois(cliente, () => result.current())).toEqual([
    'mes',
    'lancamentos',
    'compras-parceladas',
    'revisao',
    'desejos',
    'dividas',
  ]);
});

test('RF24 as listas de desejos, dívidas e os meses em que cabe chegam como o servidor manda', async () => {
  const { result } = montar(() => ({ desejos: useDesejos(), dividas: useDividas(), onde: useOndeCabe(1) }));
  await waitFor(() => expect(result.current.onde.data).toEqual(ONDE_CABE));
  await waitFor(() => expect(result.current.desejos.data).toEqual([desejo()]));
  await waitFor(() => expect(result.current.dividas.data).toEqual([divida()]));
});

test('RF26 o histórico do chat busca as mais antigas pelo cursor, até acabar', async () => {
  const { chamadas, result } = montar(useMensagens, {
    'GET /api/v1/mensagens': { status: 200, corpo: { itens: [mensagem({ id: 9 })], proximo_cursor: '9' } },
    'GET /api/v1/mensagens?antes=9': {
      status: 200,
      corpo: { itens: [mensagem({ id: 8 })], proximo_cursor: null },
    },
  });
  await waitFor(() => expect(result.current.hasNextPage).toBe(true));
  await act(async () => void (await result.current.fetchNextPage()));
  await waitFor(() => expect(result.current.hasNextPage).toBe(false));
  expect(result.current.data?.pages.flatMap((p) => p.itens.map((m) => m.id))).toEqual([9, 8]);
  expect(chamadas).toHaveLength(2);
});

test('RNF04 o uso da IA é o do mês pedido', async () => {
  const { chamadas, result } = montar(() => useUsoDaIa('2026-12'));
  await waitFor(() => expect(result.current.data?.pedidos).toBe(12));
  expect(chamadas[0]?.caminho).toBe('/api/v1/uso-ia?mes=2026-12');
});
