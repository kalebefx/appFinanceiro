import { expect, test, vi } from 'vitest';
import { ligarNotificacoes } from './push';
import { instalarApiFalsa } from './teste/api-falsa';

function navegadorComPush(permissao: NotificationPermission) {
  const assinatura = {
    toJSON: () => ({ endpoint: 'https://push.exemplo/1', keys: { p256dh: 'a', auth: 'b' } }),
  };
  const subscribe = vi.fn(async (_opcoes: PushSubscriptionOptionsInit) => assinatura);
  vi.stubGlobal('PushManager', class {});
  vi.stubGlobal(
    'Notification',
    Object.assign(class {}, { permission: 'default', requestPermission: vi.fn(async () => permissao) }),
  );
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { ready: Promise.resolve({ pushManager: { getSubscription: async () => null, subscribe } }) },
  });
  return { subscribe };
}

test('RF27 ligar as notificações assina com a chave do servidor e manda a assinatura', async () => {
  const { subscribe } = navegadorComPush('granted');
  const api = instalarApiFalsa({
    'GET /api/v1/sessao/push': { status: 200, corpo: { chave_publica: 'AQID' } },
    'PUT /api/v1/sessao/push': { status: 204 },
  });

  await ligarNotificacoes();

  expect(Array.from(subscribe.mock.calls[0]?.[0].applicationServerKey as Uint8Array)).toEqual([1, 2, 3]);
  const put = api.chamadas.find((c) => c.metodo === 'PUT');
  expect(put?.corpo).toEqual({
    assinatura: { endpoint: 'https://push.exemplo/1', keys: { p256dh: 'a', auth: 'b' } },
  });
});

test('permissão negada vira mensagem para a pessoa, sem assinar', async () => {
  const { subscribe } = navegadorComPush('denied');
  instalarApiFalsa({ 'GET /api/v1/sessao/push': { status: 200, corpo: { chave_publica: 'AQID' } } });

  await expect(ligarNotificacoes()).rejects.toThrow('As notificações ficaram bloqueadas');
  expect(subscribe).not.toHaveBeenCalled();
});

test('servidor sem as chaves diz isso, sem assinar', async () => {
  const { subscribe } = navegadorComPush('granted');
  instalarApiFalsa({ 'GET /api/v1/sessao/push': { status: 200, corpo: { chave_publica: null } } });

  await expect(ligarNotificacoes()).rejects.toThrow('O servidor ainda não tem as chaves de notificação.');
  expect(subscribe).not.toHaveBeenCalled();
});
