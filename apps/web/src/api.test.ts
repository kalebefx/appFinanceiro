import { expect, test, vi } from 'vitest';
import { ErroDaApi, pedir } from './api';
import { erro, instalarApiFalsa } from './teste/api-falsa';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

test('RN28 POST leva Chave-Comando e GET não leva', async () => {
  const { chamadas } = instalarApiFalsa({
    'GET /api/v1/categorias': { status: 200, corpo: [] },
    'POST /api/v1/categorias': { status: 201, corpo: { operacao_id: 1 } },
  });

  await pedir('GET', '/api/v1/categorias');
  await pedir('POST', '/api/v1/categorias', { nome: 'Pets' });

  expect(chamadas[0]?.cabecalhos.get('Chave-Comando')).toBeNull();
  expect(chamadas[1]?.cabecalhos.get('Chave-Comando')).toMatch(UUID);
  expect(chamadas[1]?.corpo).toEqual({ nome: 'Pets' });
});

test('RN28 rede que cai no meio reenvia a mesma chave', async () => {
  let tentativas = 0;
  const { chamadas } = instalarApiFalsa({
    'POST /api/v1/lancamentos': () => {
      tentativas += 1;
      if (tentativas === 1) throw new TypeError('Failed to fetch');
      return { status: 201, corpo: { operacao_id: 9 } };
    },
  });

  const resposta = await pedir<{ operacao_id: number }>('POST', '/api/v1/lancamentos', {
    valor_centavos: 4000,
  });

  expect(resposta.operacao_id).toBe(9);
  expect(chamadas).toHaveLength(2);
  expect(chamadas[1]?.cabecalhos.get('Chave-Comando')).toBe(chamadas[0]?.cabecalhos.get('Chave-Comando'));
});

test('erro da API vira ErroDaApi com código, mensagem e campos', async () => {
  instalarApiFalsa({
    'POST /api/v1/lancamentos': {
      status: 400,
      corpo: erro('VALIDACAO', 'O valor precisa ser maior que zero.', { valor_centavos: 'maior que zero' }),
    },
  });

  const falha = await pedir('POST', '/api/v1/lancamentos', {}).catch((e: unknown) => e);

  expect(falha).toBeInstanceOf(ErroDaApi);
  expect(falha).toMatchObject({
    codigo: 'VALIDACAO',
    mensagem: 'O valor precisa ser maior que zero.',
    campos: { valor_centavos: 'maior que zero' },
  });
});

test('resposta sem o formato de erro ainda vira mensagem para a pessoa', async () => {
  instalarApiFalsa({ 'GET /api/v1/meses/2026-12': { status: 502 } });

  const falha = await pedir('GET', '/api/v1/meses/2026-12').catch((e: unknown) => e);

  expect(falha).toBeInstanceOf(ErroDaApi);
  expect((falha as ErroDaApi).mensagem).not.toBe('');
});

test('o servidor que não responde vira erro com mensagem, sem prender a tela', async () => {
  vi.useFakeTimers();
  try {
    const fetchPreso = vi.fn(
      (_: unknown, init?: RequestInit) =>
        new Promise<Response>((_ok, falhar) => {
          init?.signal?.addEventListener('abort', () => falhar(new DOMException('parou', 'AbortError')));
        }),
    );
    vi.stubGlobal('fetch', fetchPreso);

    const falha = pedir('POST', '/api/v1/lancamentos', {}).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(20_000);

    expect(await falha).toMatchObject({
      codigo: 'SEM_CONEXAO',
      mensagem: expect.stringContaining('demorou'),
    });
    expect(fetchPreso).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
  }
});
