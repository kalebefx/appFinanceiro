// O registro por pedido (docs/seguranca-e-operacao.md, bloco 4, item 1): uma linha com o método, a rota, o código
// HTTP e a duração. O horário quem põe é o journal. A rota é o padrão ("/api/v1/entradas/:id"), nunca o endereço
// pedido: id, consulta, corpo, cookie e o código do Google não têm como chegar aqui.
import type { Context, MiddlewareHandler } from 'hono';
import { matchedRoutes, routePath } from 'hono/route';

/** O UptimeRobot chama a cada 5 minutos. Se o banco não abre, a própria rota põe o erro no log. */
const SAUDE = '/api/v1/saude';

export function registrarPedidos(registrar: (linha: string) => void): MiddlewareHandler {
  return async (c, next) => {
    const inicio = performance.now();
    await next();
    const rota = padraoDaRota(c);
    if (rota === SAUDE) return;
    registrar(`${c.req.method} ${rota} ${c.res.status} ${Math.round(performance.now() - inicio)} ms`);
  };
}

/** A primeira rota sem `*` é a que responde; as com `*` são os middlewares, e sobram no caminho que não existe. */
function padraoDaRota(c: Context): string {
  return matchedRoutes(c).find((r) => !r.path.includes('*'))?.path ?? routePath(c, -1);
}
