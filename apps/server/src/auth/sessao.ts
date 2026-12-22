// Sessão do login (docs/api.md, blocos 1 e 2; RNF13). Quem confere a pessoa é o Google (rotas/sessao-google.ts).
//
// A sessão grava direto na tabela `sessao`, sem a camada de comandos: é estado de segurança do próprio sistema,
// como `operacao` e `execucao`. Pelo registro de operações, daria para "Desfazer" um "Sair".
import { createHash, randomBytes } from 'node:crypto';
import { eq, lt } from 'drizzle-orm';
import type { Context, MiddlewareHandler } from 'hono';
import { generateCookie, getCookie } from 'hono/cookie';
import type { Banco } from '../db/abrir';
import { sessao } from '../db/schema';
import { ErroApi } from '../erros';

const DIA_MS = 24 * 60 * 60 * 1000;

export const DURACAO_SESSAO_MS = 90 * DIA_MS;
const COOKIE = 'sessao';

export interface SessaoAtual {
  id: number;
  aparelho: string | null;
  expira_em: string;
}

/** Variáveis que o `exigirSessao` deixa no contexto do Hono. */
export interface AmbienteApp {
  Variables: { sessao: SessaoAtual };
}

/** O banco guarda só o SHA-256 do token: quem lê o banco não consegue usar a sessão. */
function hashDoToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function semSessao(): ErroApi {
  return new ErroApi('NAO_AUTENTICADO', 'Sua sessão acabou. Entre de novo.');
}

/** Abre uma sessão nova e devolve o token, que só vai no cookie. Aproveita para apagar as vencidas. */
export function abrirSessao(db: Banco, agora: Date, aparelho: string | null): string {
  const token = randomBytes(32).toString('base64url');
  const agoraIso = agora.toISOString();
  db.delete(sessao).where(lt(sessao.expira_em, agoraIso)).run();
  db.insert(sessao)
    .values({
      criado_em: agoraIso,
      token_hash: hashDoToken(token),
      aparelho,
      ultimo_uso_em: agoraIso,
      expira_em: new Date(agora.getTime() + DURACAO_SESSAO_MS).toISOString(),
    })
    .run();
  return token;
}

export function fecharSessao(db: Banco, id: number): void {
  db.delete(sessao).where(eq(sessao.id, id)).run();
}

/** "Sair de todos os aparelhos": fecha todas as sessões, com as assinaturas de notificação que ficam nelas. */
export function fecharTodasAsSessoes(db: Banco): void {
  db.delete(sessao).run();
}

/** Cookie `sessao`: o JavaScript da página não lê (HttpOnly), só vai por HTTPS e só do próprio site. */
export function gravarCookie(c: Context, token: string): void {
  c.header(
    'Set-Cookie',
    generateCookie(COOKIE, token, {
      httpOnly: true,
      secure: true,
      sameSite: 'Strict',
      path: '/',
      maxAge: DURACAO_SESSAO_MS / 1000,
    }),
  );
}

export function apagarCookie(c: Context): void {
  c.header(
    'Set-Cookie',
    generateCookie(COOKIE, '', { httpOnly: true, secure: true, sameSite: 'Strict', path: '/', maxAge: 0 }),
  );
}

/**
 * Exige uma sessão válida: lê o cookie, acha a sessão pelo hash, confere a validade
 * e renova por mais 90 dias (no banco e no cookie).
 */
export function exigirSessao(db: Banco, relogio: () => Date): MiddlewareHandler<AmbienteApp> {
  return async (c, next) => {
    const token = getCookie(c, COOKIE);
    if (!token) throw semSessao();

    const linha = db
      .select()
      .from(sessao)
      .where(eq(sessao.token_hash, hashDoToken(token)))
      .get();
    if (!linha) {
      apagarCookie(c);
      throw semSessao();
    }

    const agora = relogio();
    if (new Date(linha.expira_em).getTime() <= agora.getTime()) {
      fecharSessao(db, linha.id);
      apagarCookie(c);
      throw semSessao();
    }

    const expiraEm = new Date(agora.getTime() + DURACAO_SESSAO_MS).toISOString();
    db.update(sessao)
      .set({ expira_em: expiraEm, ultimo_uso_em: agora.toISOString() })
      .where(eq(sessao.id, linha.id))
      .run();
    gravarCookie(c, token);
    c.set('sessao', { id: linha.id, aparelho: linha.aparelho, expira_em: expiraEm });
    await next();
  };
}
