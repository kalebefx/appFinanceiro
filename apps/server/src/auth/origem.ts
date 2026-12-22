// Quem pode pedir uma mudança (docs/seguranca-e-operacao.md, bloco 1). O cookie `SameSite=Strict` já não vai num
// pedido de outro site; esta é a segunda tranca, para um navegador que falhe nisso ou um outro app no mesmo domínio.
import type { MiddlewareHandler } from 'hono';
import { ErroApi } from '../erros';

const SO_LEEM = new Set(['GET', 'HEAD', 'OPTIONS']);

/** O navegador sempre manda a `Origin` no pedido que muda dado. Sem ela, o pedido não veio de uma página. */
export function conferirOrigem(urlDoApp: string | undefined): MiddlewareHandler {
  return async (c, next) => {
    const origem = c.req.header('Origin');
    if (
      origem !== undefined &&
      !SO_LEEM.has(c.req.method) &&
      !ehDoApp(origem, c.req.header('Host'), urlDoApp)
    ) {
      throw new ErroApi('ORIGEM_RECUSADA', 'Esse pedido não veio do app.');
    }
    await next();
  };
}

/** No ar, só o endereço do app. No PC e no e2e (sem Google, ou com ele em http://localhost), a porta da tela varia. */
function ehDoApp(origem: string, host: string | undefined, urlDoApp: string | undefined): boolean {
  if (urlDoApp?.startsWith('https:')) return origem === urlDoApp;
  const url = URL.canParse(origem) ? new URL(origem) : null;
  return url !== null && (url.host === host || ['localhost', '127.0.0.1'].includes(url.hostname));
}
