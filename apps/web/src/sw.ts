/// <reference lib="webworker" />
// O service worker do PWA (vite-plugin-pwa, injectManifest): guarda a tela para abrir sem internet, mostra a
// notificação que o servidor manda (RF27, RF46) e, no toque, abre ou foca o app no endereço dela.
// A API nunca passa pelo cache daqui: os dados ficam no cache do TanStack Query.
import { clientsClaim } from 'workbox-core';
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';

declare const self: ServiceWorkerGlobalScope;

// Versão nova assume na hora (registerType: autoUpdate).
void self.skipWaiting();
clientsClaim();

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html'), { denylist: [/^\/api\//] }));

interface ConteudoPush {
  titulo: string;
  corpo: string;
  url: string;
}

self.addEventListener('push', (evento) => {
  const conteudo = lerConteudo(evento.data);
  evento.waitUntil(
    self.registration.showNotification(conteudo.titulo, {
      body: conteudo.corpo,
      icon: '/icone-192.png',
      badge: '/icone-192.png',
      data: { url: conteudo.url },
    }),
  );
});

self.addEventListener('notificationclick', (evento) => {
  evento.notification.close();
  const url = new URL((evento.notification.data as { url?: string } | null)?.url ?? '/', self.location.origin)
    .href;
  evento.waitUntil(abrirOuFocar(url));
});

/** Notificação fora do formato ainda aparece: nunca falhar calado. */
function lerConteudo(dados: PushMessageData | null): ConteudoPush {
  try {
    const c = dados?.json() as Partial<ConteudoPush> | undefined;
    if (c && typeof c.titulo === 'string' && typeof c.corpo === 'string') {
      return { titulo: c.titulo, corpo: c.corpo, url: typeof c.url === 'string' ? c.url : '/' };
    }
  } catch {
    // cai no texto padrão
  }
  return { titulo: 'appFinanceiro', corpo: 'Abra o app para ver a revisão do dia.', url: '/?aba=revisao' };
}

async function abrirOuFocar(url: string): Promise<void> {
  const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const aberta = janelas.find((j) => new URL(j.url).origin === self.location.origin);
  if (aberta) {
    try {
      // Sem navigate(): ele recarrega a página e joga fora o que estava sendo digitado. O app (Abas) vai até lá.
      await aberta.focus();
      aberta.postMessage({ abrir: url });
      return;
    } catch {
      // cai no openWindow
    }
  }
  await self.clients.openWindow(url);
}
