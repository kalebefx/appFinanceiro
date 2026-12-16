// "Ligar as notificações" (RF27, RF46): pede a permissão só com o toque, assina com a chave do
// GET /sessao/push e manda a assinatura para o PUT /sessao/push. O service worker (sw.ts) mostra a notificação.
import { ErroDaApi, pedir } from './api';

export type SituacaoDoPush = 'sem_suporte' | 'bloqueado' | 'ligado' | 'desligado';

/** O que este aparelho permite agora. iPhone só tem push com o app instalado na tela de início. */
export function situacaoDoPush(): SituacaoDoPush {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return 'sem_suporte';
  }
  if (Notification.permission === 'denied') return 'bloqueado';
  return Notification.permission === 'granted' ? 'ligado' : 'desligado';
}

const ESPERA_DO_SW_MS = 10_000;

/** Liga as notificações deste aparelho. Qualquer falha vira `ErroDaApi` com a mensagem para a pessoa. */
export async function ligarNotificacoes(): Promise<void> {
  if (situacaoDoPush() === 'sem_suporte') {
    throw new ErroDaApi(
      'VALIDACAO',
      'Este navegador não recebe notificações. No iPhone, instale o app na tela de início antes.',
    );
  }
  // A permissão vem primeiro, ainda dentro do toque: alguns navegadores só perguntam assim.
  const permissao = await Notification.requestPermission();
  if (permissao !== 'granted') {
    throw new ErroDaApi(
      'VALIDACAO',
      'As notificações ficaram bloqueadas. Dá para liberar nas configurações do navegador.',
    );
  }
  const { chave_publica } = await pedir<{ chave_publica: string | null }>('GET', '/api/v1/sessao/push');
  if (!chave_publica) {
    throw new ErroDaApi('VALIDACAO', 'O servidor ainda não tem as chaves de notificação.');
  }
  const registro = await swPronto();
  const assinatura =
    (await registro.pushManager.getSubscription()) ??
    (await registro.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: deBase64Url(chave_publica),
    }));
  await pedir('PUT', '/api/v1/sessao/push', { assinatura: assinatura.toJSON() });
}

async function swPronto(): Promise<ServiceWorkerRegistration> {
  let tempo: ReturnType<typeof setTimeout> | undefined;
  const esgotou = new Promise<never>((_, falhar) => {
    tempo = setTimeout(
      () =>
        falhar(
          new ErroDaApi('ERRO_INTERNO', 'O app ainda está se instalando. Tente de novo em alguns segundos.'),
        ),
      ESPERA_DO_SW_MS,
    );
  });
  try {
    return await Promise.race([navigator.serviceWorker.ready, esgotou]);
  } finally {
    clearTimeout(tempo);
  }
}

/** A chave VAPID vem em base64 de URL; o navegador quer os bytes. */
function deBase64Url(texto: string): Uint8Array<ArrayBuffer> {
  const base64 = (texto + '='.repeat((4 - (texto.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const binario = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(binario.length));
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  return bytes;
}
