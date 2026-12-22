// Sessão e bloqueio do login (docs/api.md, blocos 1 e 2; RNF13).
//
// Login, sessão e senha escrevem direto nas tabelas `sessao` e `configuracao`, sem a camada de comandos:
// são estado de segurança do próprio sistema, como `operacao` e `execucao`. Passar pelo registro de
// operações guardaria o hash da senha no histórico e deixaria "Desfazer" uma troca de senha.
import { createHash, randomBytes } from 'node:crypto';
import { eq, lt, ne } from 'drizzle-orm';
import type { Context, MiddlewareHandler } from 'hono';
import { generateCookie, getCookie } from 'hono/cookie';
import type { Banco } from '../db/abrir';
import { aparelho_conhecido, configuracao, sessao } from '../db/schema';
import { ErroApi } from '../erros';
import { conferirSenha } from './senha';

const MINUTO_MS = 60 * 1000;
const DIA_MS = 24 * 60 * MINUTO_MS;

export const DURACAO_SESSAO_MS = 90 * DIA_MS;
export const MAX_TENTATIVAS = 5;
export const BLOQUEIO_MS = 15 * MINUTO_MS;
const COOKIE = 'sessao';
const COOKIE_APARELHO = 'aparelho';
// 400 dias: o máximo que os navegadores guardam um cookie.
const DURACAO_APARELHO_MS = 400 * DIA_MS;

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
  return new ErroApi('NAO_AUTENTICADO', 'Sua sessão acabou. Entre de novo com a senha.');
}

// ---- Bloqueio: 5 senhas erradas seguidas fecham o login por 15 minutos ----
//
// A contagem é por aparelho (decisão de 14/12/2026). Aparelho onde a senha já foi acertada guarda um
// cookie `aparelho` e tem a contagem dele em `aparelho_conhecido`; qualquer outro usa a contagem geral,
// em `configuracao`. Assim, quem erra senha de fora fecha só o login de aparelho novo, e o dono
// continua entrando pelo celular dele.

/** Aparelho conhecido pelo cookie, ou `null` (sem cookie, ou cookie que não existe mais). */
function acharAparelho(db: Banco, token: string | undefined): number | null {
  if (!token) return null;
  const linha = db
    .select({ id: aparelho_conhecido.id })
    .from(aparelho_conhecido)
    .where(eq(aparelho_conhecido.token_hash, hashDoToken(token)))
    .get();
  return linha?.id ?? null;
}

interface Contagem {
  tentativas_erradas: number;
  bloqueado_ate: string | null;
}

function lerContagem(db: Banco, aparelhoId: number | null): Contagem {
  const linha =
    aparelhoId === null
      ? db.select().from(configuracao).where(eq(configuracao.id, 1)).get()
      : db.select().from(aparelho_conhecido).where(eq(aparelho_conhecido.id, aparelhoId)).get();
  if (!linha) throw new Error('A linha da contagem de senhas erradas não existe no banco.');
  return linha;
}

function gravarContagem(db: Banco, aparelhoId: number | null, contagem: Contagem): void {
  if (aparelhoId === null) {
    db.update(configuracao).set(contagem).where(eq(configuracao.id, 1)).run();
  } else {
    db.update(aparelho_conhecido).set(contagem).where(eq(aparelho_conhecido.id, aparelhoId)).run();
  }
}

/**
 * Reserva uma tentativa antes de conferir a senha, sem nenhum `await` no meio: assim, pedidos ao
 * mesmo tempo não passam juntos do limite. A 5ª tentativa já deixa o login bloqueado; se ela acertar,
 * o acerto desfaz o bloqueio. Devolve o número desta tentativa na sequência.
 */
function reservarTentativa(db: Banco, agora: Date, aparelhoId: number | null): number {
  return db.$client.transaction(() => {
    const atual = lerContagem(db, aparelhoId);

    let tentativas = atual.tentativas_erradas;
    if (atual.bloqueado_ate) {
      const restante = new Date(atual.bloqueado_ate).getTime() - agora.getTime();
      if (restante > 0) {
        const minutos = Math.ceil(restante / MINUTO_MS);
        throw new ErroApi(
          'BLOQUEADO',
          `O login está fechado por causa de senhas erradas seguidas. Tente de novo em ${minutos} ${minutos === 1 ? 'minuto' : 'minutos'}.`,
        );
      }
      tentativas = 0; // o bloqueio passou: a contagem recomeça
    }

    tentativas += 1;
    const bloqueadoAte =
      tentativas >= MAX_TENTATIVAS ? new Date(agora.getTime() + BLOQUEIO_MS).toISOString() : null;
    gravarContagem(db, aparelhoId, { tentativas_erradas: tentativas, bloqueado_ate: bloqueadoAte });
    return tentativas;
  })();
}

/** Grava um aparelho conhecido e devolve o token, que só vai no cookie `aparelho`. */
function lembrarAparelho(db: Banco, agora: Date): string {
  const token = randomBytes(32).toString('base64url');
  db.insert(aparelho_conhecido)
    .values({
      criado_em: agora.toISOString(),
      token_hash: hashDoToken(token),
      ultimo_uso_em: agora.toISOString(),
    })
    .run();
  return token;
}

/**
 * Confere a senha contando a tentativa no bloqueio do aparelho (ou no geral, se o aparelho é novo).
 * Senha errada: `NAO_AUTENTICADO` (ou `BLOQUEADO`, se foi a 5ª seguida). Usado no login e na troca de senha.
 * Devolve o token do aparelho quando ele passou a ser conhecido agora, para ir no cookie.
 */
export async function conferirComBloqueio(
  db: Banco,
  agora: Date,
  senha: string,
  tokenAparelho?: string,
): Promise<{ aparelhoNovo: string | null }> {
  const hash = db
    .select({ senha_hash: configuracao.senha_hash })
    .from(configuracao)
    .where(eq(configuracao.id, 1))
    .get()?.senha_hash;
  if (!hash) {
    throw new ErroApi(
      'NAO_AUTENTICADO',
      'A senha ainda não foi criada. Ela é criada pelo terminal do servidor (infra/LEIA-ME.md, passo 7).',
    );
  }

  const aparelhoId = acharAparelho(db, tokenAparelho);
  const tentativa = reservarTentativa(db, agora, aparelhoId);
  if (await conferirSenha(hash, senha)) {
    gravarContagem(db, aparelhoId, { tentativas_erradas: 0, bloqueado_ate: null });
    if (aparelhoId !== null) {
      db.update(aparelho_conhecido)
        .set({ ultimo_uso_em: agora.toISOString() })
        .where(eq(aparelho_conhecido.id, aparelhoId))
        .run();
      return { aparelhoNovo: null };
    }
    return { aparelhoNovo: lembrarAparelho(db, agora) };
  }
  if (tentativa >= MAX_TENTATIVAS) {
    throw new ErroApi(
      'BLOQUEADO',
      'Senha errada. Depois de 5 seguidas, o login fica fechado por 15 minutos.',
    );
  }
  throw new ErroApi('NAO_AUTENTICADO', 'Senha errada.');
}

// ---- Sessão ----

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

/**
 * Grava a senha nova, zera o bloqueio e fecha as sessões: todas menos `manter` (a de quem trocou),
 * ou todas, quando a troca vem do terminal do servidor.
 */
export function trocarSenha(db: Banco, senhaHash: string, manter: number | null): void {
  db.$client.transaction(() => {
    db.update(configuracao)
      .set({ senha_hash: senhaHash, tentativas_erradas: 0, bloqueado_ate: null })
      .where(eq(configuracao.id, 1))
      .run();
    db.update(aparelho_conhecido).set({ tentativas_erradas: 0, bloqueado_ate: null }).run();
    if (manter === null) db.delete(sessao).run();
    else db.delete(sessao).where(ne(sessao.id, manter)).run();
  })();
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

/** O cookie do aparelho conhecido, lido no login e na troca de senha. */
export function lerCookieAparelho(c: Context): string | undefined {
  return getCookie(c, COOKIE_APARELHO);
}

/** Cookie `aparelho`: vai junto com o da sessão (por isso `append`), com as mesmas travas. */
export function gravarCookieAparelho(c: Context, token: string): void {
  c.header(
    'Set-Cookie',
    generateCookie(COOKIE_APARELHO, token, {
      httpOnly: true,
      secure: true,
      sameSite: 'Strict',
      path: '/',
      maxAge: DURACAO_APARELHO_MS / 1000,
    }),
    { append: true },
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
