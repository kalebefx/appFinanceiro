// Login e sessão (docs/api.md, bloco 2; RNF13) e a assinatura de notificação de cada aparelho (RF27, RF46).
import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { z } from 'zod';
import {
  abrirSessao,
  apagarCookie,
  conferirComBloqueio,
  fecharSessao,
  fecharTodasAsSessoes,
  gravarCookie,
  gravarCookieAparelho,
  lerCookieAparelho,
  trocarSenha,
  type AmbienteApp,
} from '../auth/sessao';
import { TAMANHO_MINIMO_SENHA, gerarHashSenha } from '../auth/senha';
import { temControle } from '../comandos/cadastro';
import type { Banco } from '../db/abrir';
import { sessao } from '../db/schema';
import { lerCorpo } from './corpo';

// O teto evita que alguém mande um texto enorme só para o Argon2 trabalhar à toa.
const senha = z.string().min(1, 'escreva a senha').max(1024, 'senha comprida demais');

const esquemaEntrar = z.object({
  senha,
  aparelho: z
    .string()
    .trim()
    .max(100, 'nome do aparelho comprido demais')
    .refine((a) => !temControle(a), 'tire os caracteres invisíveis')
    .optional(),
});

const esquemaTrocarSenha = z.object({
  senha_atual: senha,
  senha_nova: senha.refine((s) => [...s].length >= TAMANHO_MINIMO_SENHA, {
    message: `pelo menos ${TAMANHO_MINIMO_SENHA} caracteres`,
  }),
});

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

export function rotasSessao(
  db: Banco,
  relogio: () => Date,
  chavePublicaPush: string | null = null,
): Hono<AmbienteApp> {
  const rotas = new Hono<AmbienteApp>();

  rotas.post('/sessao', async (c) => {
    const { senha, aparelho } = await lerCorpo(c, esquemaEntrar);
    const { aparelhoNovo } = await conferirComBloqueio(db, relogio(), senha, lerCookieAparelho(c));
    gravarCookie(c, abrirSessao(db, relogio(), aparelho || null));
    if (aparelhoNovo) gravarCookieAparelho(c, aparelhoNovo);
    return c.body(null, 204);
  });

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

  rotas.put('/senha', async (c) => {
    const { senha_atual, senha_nova } = await lerCorpo(c, esquemaTrocarSenha);
    const { aparelhoNovo } = await conferirComBloqueio(db, relogio(), senha_atual, lerCookieAparelho(c));
    trocarSenha(db, await gerarHashSenha(senha_nova), c.get('sessao').id);
    if (aparelhoNovo) gravarCookieAparelho(c, aparelhoNovo);
    return c.body(null, 204);
  });

  return rotas;
}
