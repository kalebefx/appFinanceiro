// Ajuda para os testes das rotas: app com banco em memória, senha de teste e sessão aberta.
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { criarApp, type App, type OpcoesApp } from '../src/app';
import { gerarHashSenha } from '../src/auth/senha';
import { abrirBanco, type Banco } from '../src/db/abrir';
import { configuracao } from '../src/db/schema';

/** Senha só de teste (nunca uma senha real). */
export const SENHA_DE_TESTE = 'senha-so-de-teste-123';

// O Argon2id é lento de propósito: o hash da senha de teste é feito uma vez só.
let hashDeTeste: Promise<string> | undefined;

/** Grava a senha de teste direto na configuração, como o CLI `pnpm senha` faz na instalação. */
export async function gravarSenhaDeTeste(db: Banco): Promise<void> {
  hashDeTeste ??= gerarHashSenha(SENHA_DE_TESTE);
  db.update(configuracao)
    .set({ senha_hash: await hashDeTeste })
    .where(eq(configuracao.id, 1))
    .run();
}

export async function criarAppDeTeste(
  opcoes: OpcoesApp = {},
): Promise<{ app: App; db: Banco; cookie: string }> {
  const db = abrirBanco(':memory:');
  await gravarSenhaDeTeste(db);
  const app = criarApp(db, opcoes);
  const resposta = await pedir(app, 'POST', '/api/v1/sessao', {
    corpo: { senha: SENHA_DE_TESTE, aparelho: 'teste' },
  });
  if (resposta.status !== 204) throw new Error(`Login de teste falhou: ${resposta.status}`);
  return { app, db, cookie: cookieDaResposta(resposta) };
}

/** Faz um pedido ao app, com JSON, o cookie da sessão e a Chave-Comando quando vierem. */
export function pedir(
  app: App,
  metodo: string,
  caminho: string,
  opcoes: { corpo?: unknown; cookie?: string; chave?: string } = {},
): Promise<Response> {
  const cabecalhos: Record<string, string> = {};
  if (opcoes.corpo !== undefined) cabecalhos['Content-Type'] = 'application/json';
  if (opcoes.cookie) cabecalhos['Cookie'] = opcoes.cookie;
  if (opcoes.chave) cabecalhos['Chave-Comando'] = opcoes.chave;
  return Promise.resolve(
    app.request(caminho, {
      method: metodo,
      headers: cabecalhos,
      ...(opcoes.corpo !== undefined ? { body: JSON.stringify(opcoes.corpo) } : {}),
    }),
  );
}

/** O par `sessao=<token>` do Set-Cookie, pronto para mandar no cabeçalho Cookie. */
export function cookieDaResposta(resposta: Response): string {
  const setCookie = resposta.headers.get('Set-Cookie') ?? '';
  const par = setCookie.split(';')[0] ?? '';
  if (!par.startsWith('sessao=')) throw new Error('A resposta não trouxe o cookie da sessão.');
  return par;
}

/** O corpo JSON da resposta, já com o tipo esperado. */
export async function json<T>(resposta: Response): Promise<T> {
  return (await resposta.json()) as T;
}

export interface ErroDaResposta {
  codigo: string;
  mensagem: string;
  campos?: Record<string, string>;
}

/** O `erro` de uma resposta de erro da API. */
export async function erroDe(resposta: Response): Promise<ErroDaResposta> {
  return (await json<{ erro: ErroDaResposta }>(resposta)).erro;
}

/**
 * App de teste com o relógio parado em `agora`, e dois atalhos: `mudar` (com sessão e uma
 * Chave-Comando nova) e `ler` (GET com sessão).
 */
export async function prepararComRelogio(agora: Date) {
  const { app, db, cookie } = await criarAppDeTeste({ agora: () => agora });
  const mudar = (metodo: string, caminho: string, corpo?: unknown) =>
    pedir(app, metodo, caminho, {
      cookie,
      chave: randomUUID(),
      ...(corpo !== undefined ? { corpo } : {}),
    });
  const ler = (caminho: string) => pedir(app, 'GET', caminho, { cookie });
  return { app, db, cookie, mudar, ler };
}
