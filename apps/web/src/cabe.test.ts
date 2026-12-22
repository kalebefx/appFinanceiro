import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { ESPERA_AO_DIGITAR_MS, useCabe, type PedidoCabe, type RespostaCabeApi } from './cabe';
import { erro, instalarApiFalsa, respostaDoCabe } from './teste/api-falsa';

const aVista = (valor_parcela_centavos: number): PedidoCabe => ({
  numero_parcelas: 1,
  valor_parcela_centavos,
});
const CABE = respostaDoCabe();
const NAO_CABE = respostaDoCabe({ resposta: 'nao_cabe', mes_que_aperta: '2026-12' });

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const passar = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

function abrir(inicial: PedidoCabe | null) {
  return renderHook(({ pedido }) => useCabe(pedido), { initialProps: { pedido: inicial } });
}

test('RF22 pergunta uma vez só, 400 ms depois da última tecla', async () => {
  const { chamadas } = instalarApiFalsa({ 'POST /api/v1/cabe': { status: 200, corpo: CABE } });
  const { result, rerender } = abrir(aVista(100));
  await passar(ESPERA_AO_DIGITAR_MS - 1);
  rerender({ pedido: aVista(10000) });
  expect(result.current).toEqual({ resposta: null, calculando: true, erro: null });
  await passar(ESPERA_AO_DIGITAR_MS - 1);
  expect(chamadas).toHaveLength(0);

  await passar(1);

  expect(chamadas.map((c) => c.corpo)).toEqual([aVista(10000)]);
  expect(result.current).toEqual({ resposta: CABE, calculando: false, erro: null });
});

test('RF22 a resposta antiga que chega depois da nova é descartada', async () => {
  // Cada pedido fica parado até o teste responder, na ordem que ele quiser.
  const responder: ((r: RespostaCabeApi) => void)[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(
      () =>
        new Promise<Response>((pronto) =>
          responder.push((r) => pronto(new Response(JSON.stringify(r), { status: 200 }))),
        ),
    ),
  );
  const { result, rerender } = abrir(aVista(10000));
  await passar(ESPERA_AO_DIGITAR_MS);
  rerender({ pedido: aVista(90000) });
  await passar(ESPERA_AO_DIGITAR_MS);
  expect(responder).toHaveLength(2);

  responder[1]?.(NAO_CABE);
  await passar(0);
  expect(result.current.resposta).toEqual(NAO_CABE);
  responder[0]?.(CABE);
  await passar(0);

  expect(result.current).toEqual({ resposta: NAO_CABE, calculando: false, erro: null });
});

test('a resposta de um preço some assim que o preço muda ou fica vazio', async () => {
  instalarApiFalsa({ 'POST /api/v1/cabe': { status: 200, corpo: CABE } });
  const { result, rerender } = abrir(aVista(10000));
  await passar(ESPERA_AO_DIGITAR_MS);
  expect(result.current.resposta).toEqual(CABE);

  rerender({ pedido: aVista(100000) });
  expect(result.current).toEqual({ resposta: null, calculando: true, erro: null });
  rerender({ pedido: null });
  expect(result.current).toEqual({ resposta: null, calculando: false, erro: null });
});

test('o erro aparece, com o campo, e some no pedido seguinte', async () => {
  instalarApiFalsa({
    'POST /api/v1/cabe': ({ corpo }) =>
      (corpo as PedidoCabe).valor_parcela_centavos === 0
        ? {
            status: 400,
            corpo: erro('VALIDACAO', 'Confira os campos.', { valor_parcela_centavos: 'maior que zero' }),
          }
        : { status: 200, corpo: CABE },
  });
  const { result, rerender } = abrir(aVista(0));
  await passar(ESPERA_AO_DIGITAR_MS);
  expect(result.current).toEqual({
    resposta: null,
    calculando: false,
    erro: { mensagem: 'Confira os campos.', campos: { valor_parcela_centavos: 'maior que zero' } },
  });

  rerender({ pedido: aVista(10000) });
  expect(result.current.erro).toBeNull();
  await passar(ESPERA_AO_DIGITAR_MS);
  expect(result.current.resposta).toEqual(CABE);
});

test('sem conexão não pergunta, e pergunta quando a internet volta', async () => {
  const { chamadas } = instalarApiFalsa({ 'POST /api/v1/cabe': { status: 200, corpo: CABE } });
  const internet = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  const { result } = abrir(aVista(10000));
  await passar(ESPERA_AO_DIGITAR_MS);
  expect(chamadas).toHaveLength(0);
  expect(result.current).toEqual({ resposta: null, calculando: false, erro: null });

  internet.mockReturnValue(true);
  act(() => void window.dispatchEvent(new Event('online')));
  await passar(ESPERA_AO_DIGITAR_MS);
  expect(result.current.resposta).toEqual(CABE);
});
