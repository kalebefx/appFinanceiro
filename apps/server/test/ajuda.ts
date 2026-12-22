// Ajuda para os testes das rotas: app com banco em memória e sessão aberta.
import { randomUUID } from 'node:crypto';
import { criarApp, type App, type OpcoesApp } from '../src/app';
import { abrirSessao } from '../src/auth/sessao';
import { abrirBanco, type Banco } from '../src/db/abrir';

/**
 * Abre uma sessão direto no banco do teste, como a volta do Google faz, e devolve o par `sessao=<token>`. O login
 * de verdade (`/sessao/google`) tem os testes dele; aqui só importa ter uma sessão.
 */
export function abrirSessaoDeTeste(db: Banco, agora = new Date(), aparelho = 'teste'): string {
  return `sessao=${abrirSessao(db, agora, aparelho)}`;
}

export async function criarAppDeTeste(
  opcoes: OpcoesApp = {},
): Promise<{ app: App; db: Banco; cookie: string }> {
  const db = abrirBanco(':memory:');
  const app = criarApp(db, opcoes);
  return { app, db, cookie: abrirSessaoDeTeste(db, opcoes.agora?.()) };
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
