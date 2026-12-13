// GET /api/v1/saude (docs/api.md, bloco 8): sem login, para o UptimeRobot e a publicação automática.
import { Hono } from 'hono';
import type { Banco } from '../db/abrir';

export function rotasSaude(db: Banco): Hono {
  const rotas = new Hono();

  rotas.get('/saude', (c) => {
    try {
      db.$client.prepare('SELECT 1').get();
      return c.json({ ok: true });
    } catch (erro) {
      console.error('Saúde: o banco não respondeu.', erro);
      return c.json({ ok: false }, 503);
    }
  });

  return rotas;
}
