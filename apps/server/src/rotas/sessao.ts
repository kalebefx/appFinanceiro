// Login e sessão (docs/api.md, bloco 2; RNF13). O PUT /api/v1/sessao/push entra com as notificações.
import { Hono } from 'hono';
import { z } from 'zod';
import {
  abrirSessao,
  apagarCookie,
  conferirComBloqueio,
  fecharSessao,
  gravarCookie,
  gravarCookieAparelho,
  lerCookieAparelho,
  trocarSenha,
  type AmbienteApp,
} from '../auth/sessao';
import { TAMANHO_MINIMO_SENHA, gerarHashSenha } from '../auth/senha';
import { temControle } from '../comandos/cadastro';
import type { Banco } from '../db/abrir';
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

export function rotasSessao(db: Banco, relogio: () => Date): Hono<AmbienteApp> {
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

  rotas.put('/senha', async (c) => {
    const { senha_atual, senha_nova } = await lerCorpo(c, esquemaTrocarSenha);
    const { aparelhoNovo } = await conferirComBloqueio(db, relogio(), senha_atual, lerCookieAparelho(c));
    trocarSenha(db, await gerarHashSenha(senha_nova), c.get('sessao').id);
    if (aparelhoNovo) gravarCookieAparelho(c, aparelhoNovo);
    return c.body(null, 204);
  });

  return rotas;
}
