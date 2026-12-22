// A sessão aberta (docs/api.md, bloco 2; RNF13) e a assinatura de notificação de cada aparelho (RF27, RF46).
import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import { apagarCookie, fecharSessao, fecharTodasAsSessoes, type AmbienteApp } from '../auth/sessao';
import type { Banco } from '../db/abrir';
import { sessao } from '../db/schema';
import { lerCorpo } from './corpo';

// A assinatura que o navegador dá (`PushSubscription.toJSON()`). O endereço tem de ser HTTPS: é para lá
// que o servidor manda a notificação.
const esquemaPush = z.object({
  assinatura: z.object({
    endpoint: z
      .string()
      .max(2048, 'endereço comprido demais')
      .url('use o endereço que o navegador deu')
      .refine((e) => e.startsWith('https://'), 'use o endereço que o navegador deu'),
    expirationTime: z.number().nullable().optional(),
    keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
  }),
});

export function rotasSessao(db: Banco, chavePublicaPush: string | null = null): Hono<AmbienteApp> {
  const rotas = new Hono<AmbienteApp>();

  rotas.get('/sessao', (c) => {
    const { aparelho, expira_em } = c.get('sessao');
    return c.json({ aparelho, expira_em });
  });

  rotas.delete('/sessao', (c) => {
    fecharSessao(db, c.get('sessao').id);
    apagarCookie(c);
    return c.body(null, 204);
  });

  // "Sair de todos os aparelhos", inclusive deste: para um celular perdido ou uma sessão que não é da pessoa.
  rotas.delete('/sessoes', (c) => {
    fecharTodasAsSessoes(db);
    apagarCookie(c);
    return c.body(null, 204);
  });

  // A chave VAPID pública, para o app assinar; `null` sem as chaves no .env.
  rotas.get('/sessao/push', (c) => c.json({ chave_publica: chavePublicaPush }));

  // Estado do aparelho, como a própria sessão: grava direto, sem a camada de comandos (docs/api.md, bloco 2).
  rotas.put('/sessao/push', async (c) => {
    const { assinatura } = await lerCorpo(c, esquemaPush);
    db.update(sessao)
      .set({ push_assinatura_json: JSON.stringify(assinatura) })
      .where(eq(sessao.id, c.get('sessao').id))
      .run();
    return c.body(null, 204);
  });

  return rotas;
}
