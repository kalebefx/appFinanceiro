// Entrar com Google (RNF13; docs/api.md, bloco 2). O Google é de mentira (test/google-falso.ts).
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { criarApp, type App } from '../src/app';
import { criarClienteGoogle, ErroGoogle } from '../src/auth/google';
import { abrirBanco } from '../src/db/abrir';
import { sessao } from '../src/db/schema';
import { lerEnv } from '../src/env';
import { erroDe, pedir } from './ajuda';
import {
  CLIENT_ID,
  CLIENT_SECRET,
  EMAIL_DONO,
  caminhoDeVolta,
  criarGoogleFalso,
  idTokenFalso,
} from './google-falso';

const MINUTO = 60 * 1000;
const ENTRAR = '/api/v1/sessao/google';
const RETORNO = '/api/v1/sessao/google/retorno';

function relogio() {
  let agora = new Date('2026-12-22T12:00:00.000Z');
  return {
    agora: () => agora,
    andar(ms: number) {
      agora = new Date(agora.getTime() + ms);
    },
  };
}

interface CookieGuardado {
  valor: string;
  caminho: string;
  sameSite: string;
  venceEm: number;
}

/**
 * Um navegador pequeno: guarda os cookies e segue as regras de `Path`, `Max-Age` e `SameSite`. Uma navegação que
 * vem de outro site (a volta do Google) leva os cookies `Lax`, mas nunca os `Strict`.
 */
function criarNavegador(app: App, agora: () => Date) {
  const cookies = new Map<string, CookieGuardado>();
  return {
    cookies,
    async abrir(caminho: string, opcoes: { deOutroSite?: boolean } = {}): Promise<Response> {
      const alvo = new URL(caminho, 'https://financeiro.exemplo.com').pathname;
      const vao = [...cookies]
        .filter(([, c]) => c.venceEm > agora().getTime())
        .filter(([, c]) => c.caminho === '/' || alvo === c.caminho || alvo.startsWith(`${c.caminho}/`))
        .filter(([, c]) => !opcoes.deOutroSite || c.sameSite === 'Lax')
        .map(([nome, c]) => `${nome}=${c.valor}`);
      const resposta = await pedir(app, 'GET', caminho, vao.length ? { cookie: vao.join('; ') } : {});
      for (const linha of resposta.headers.getSetCookie()) {
        const nome = linha.slice(0, linha.indexOf('='));
        const idade = Number(/Max-Age=(\d+)/.exec(linha)?.[1]);
        if (idade === 0) cookies.delete(nome);
        else {
          cookies.set(nome, {
            valor: linha.slice(linha.indexOf('=') + 1, linha.indexOf(';')),
            caminho: /Path=([^;]+)/.exec(linha)?.[1] ?? '/',
            sameSite: /SameSite=(\w+)/.exec(linha)?.[1] ?? '',
            venceEm: agora().getTime() + idade * 1000,
          });
        }
      }
      return resposta;
    },
  };
}

function preparar(extra: Parameters<typeof criarGoogleFalso>[0] = {}) {
  const tempo = relogio();
  const google = criarGoogleFalso(extra);
  const db = abrirBanco(':memory:');
  const app = criarApp(db, { agora: tempo.agora, google: google.login });
  const navegador = criarNavegador(app, tempo.agora);
  const sessoes = () => db.select().from(sessao).all().length;
  /** Toca em "Entrar com Google" e devolve o endereço da página do Google. */
  const comecar = async () => (await navegador.abrir(ENTRAR)).headers.get('Location') ?? '';
  return { tempo, google, db, app, navegador, sessoes, comecar };
}

let log: string[];
beforeEach(() => {
  log = [];
  for (const nivel of ['log', 'warn', 'error'] as const) {
    vi.spyOn(console, nivel).mockImplementation((...partes: unknown[]) => {
      log.push(partes.map((p) => (p instanceof Error ? `${p.stack}` : String(p))).join(' '));
    });
  }
});
afterEach(() => vi.restoreAllMocks());

/** Falhou: volta para a tela com o motivo, sem sessão nem cookie de sessão, e sem guardar em cache. */
function conferirFalha(resposta: Response, motivo: string, sessoes: number) {
  expect(resposta.status).toBe(302);
  expect(resposta.headers.get('Location')).toBe(`/?entrar=${motivo}`);
  expect(resposta.headers.get('Cache-Control')).toBe('no-store');
  expect(resposta.headers.getSetCookie().some((c) => c.startsWith('sessao='))).toBe(false);
  expect(sessoes).toBe(0);
}

describe('começar a entrar com Google', () => {
  test('RNF13 leva para o Google com state, nonce e PKCE, pedindo só openid e email', async () => {
    const { navegador } = preparar();

    const resposta = await navegador.abrir(ENTRAR);

    expect(resposta.status).toBe(302);
    expect(resposta.headers.get('Cache-Control')).toBe('no-store');
    const endereco = new URL(resposta.headers.get('Location') ?? '');
    expect(endereco.origin + endereco.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
    const pedido = Object.fromEntries(endereco.searchParams);
    expect(pedido).toEqual({
      client_id: CLIENT_ID,
      response_type: 'code',
      scope: 'openid email',
      redirect_uri: 'https://financeiro.exemplo.com/api/v1/sessao/google/retorno',
      state: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/) as string,
      nonce: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/) as string,
      code_challenge: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/) as string,
      code_challenge_method: 'S256',
      prompt: 'select_account',
    });
    // Nem o segredo nem o e-mail do dono passam pelo navegador.
    expect(endereco.href).not.toContain(CLIENT_SECRET);
    expect(decodeURIComponent(endereco.href)).not.toContain(EMAIL_DONO);
  });

  test('RNF13 o cookie temporário dura 10 minutos, é Lax e só vai para as rotas do Google', async () => {
    const { navegador } = preparar();

    const setCookie = (await navegador.abrir(ENTRAR)).headers.getSetCookie();

    expect(setCookie).toHaveLength(1);
    expect(setCookie[0]).toMatch(
      /^google_[\w-]{43}=[^;]+; Max-Age=600; Path=\/api\/v1\/sessao\/google; HttpOnly; Secure; SameSite=Lax$/,
    );
  });

  test('RNF13 cada entrada usa state, nonce e desafio novos', async () => {
    const { comecar } = preparar();
    const a = new URL(await comecar()).searchParams;
    const b = new URL(await comecar()).searchParams;
    for (const chave of ['state', 'nonce', 'code_challenge']) expect(a.get(chave)).not.toBe(b.get(chave));
  });

  test('RNF13 o endereço de retorno sai do .env, nunca do cabeçalho Host', async () => {
    const { app } = preparar();
    const resposta = await app.request(`http://site-do-mal.exemplo${ENTRAR}`, {
      headers: { Host: 'site-do-mal.exemplo', 'X-Forwarded-Host': 'site-do-mal.exemplo' },
    });
    const endereco = resposta.headers.get('Location') ?? '';
    expect(endereco).not.toContain('site-do-mal');
    expect(new URL(endereco).searchParams.get('redirect_uri')).toBe(
      `https://financeiro.exemplo.com${RETORNO}`,
    );
  });

  test('RNF13 entradas largadas no meio não enchem o navegador de cookies', async () => {
    const { navegador, comecar, google, tempo, sessoes } = preparar();
    for (let i = 0; i < 12; i++) await comecar();
    expect(navegador.cookies.size).toBeLessThanOrEqual(5);

    const volta = google.aprovar(await comecar(), tempo.agora());
    expect((await navegador.abrir(volta, { deOutroSite: true })).headers.get('Location')).toBe('/');
    expect(sessoes()).toBe(1);
  });

  test('RNF13 sem as chaves do Google, as duas rotas voltam para a tela dizendo que está desligado', async () => {
    const db = abrirBanco(':memory:');
    const app = criarApp(db);
    for (const caminho of [ENTRAR, `${RETORNO}?code=x&state=y`]) {
      const resposta = await pedir(app, 'GET', caminho);
      conferirFalha(resposta, 'desligado', db.select().from(sessao).all().length);
      expect(resposta.headers.getSetCookie()).toEqual([]);
    }
  });
});

describe('a volta do Google', () => {
  test('RNF13 o e-mail do dono abre a sessão, e a primeira tela já enxerga a sessão', async () => {
    const { navegador, google, tempo, sessoes, comecar } = preparar();
    const volta = google.aprovar(await comecar(), tempo.agora());

    // A volta vem de accounts.google.com: só o cookie Lax chega.
    const resposta = await navegador.abrir(volta, { deOutroSite: true });

    expect(resposta.status).toBe(302);
    expect(resposta.headers.get('Location')).toBe('/');
    expect(resposta.headers.get('Cache-Control')).toBe('no-store');
    expect(sessoes()).toBe(1);
    const daSessao = resposta.headers.getSetCookie().find((c) => c.startsWith('sessao=')) ?? '';
    expect(daSessao).toMatch(
      /^sessao=[\w-]{43}; Max-Age=7776000; Path=\/; HttpOnly; Secure; SameSite=Strict$/,
    );
    // O temporário foi apagado, e a tela (já no nosso site) lê a sessão com o cookie Strict.
    expect([...navegador.cookies.keys()]).toEqual(['sessao']);
    expect((await navegador.abrir('/api/v1/sessao')).status).toBe(200);
    expect(log).toEqual([]);
  });

  test.each([[true], ['true']])('RNF13 e-mail confirmado pelo Google (%j) entra', async (email_verified) => {
    const { navegador, google, tempo, sessoes, comecar } = preparar();
    const volta = google.aprovar(await comecar(), tempo.agora(), { email_verified });
    expect((await navegador.abrir(volta, { deOutroSite: true })).headers.get('Location')).toBe('/');
    expect(sessoes()).toBe(1);
  });

  test('RNF13 maiúsculas no e-mail não importam, nos dois lados', async () => {
    const { navegador, google, tempo, sessoes, comecar } = preparar({ emailDono: 'Dono@Exemplo.com' });
    const volta = google.aprovar(await comecar(), tempo.agora(), { email: 'DONO@exemplo.com' });
    expect((await navegador.abrir(volta, { deOutroSite: true })).headers.get('Location')).toBe('/');
    expect(sessoes()).toBe(1);
  });

  test.each([
    ['outro e-mail', { email: 'outra@exemplo.com' }],
    ['com um pedaço a mais no fim', { email: 'dono@exemplo.com.br' }],
    ['com um pedaço a mais no começo', { email: 'odono@exemplo.com' }],
    ['com ponto', { email: 'do.no@exemplo.com' }],
    ['com +', { email: 'dono+x@exemplo.com' }],
    ['com espaço', { email: ' dono@exemplo.com' }],
    ['com letra de outro alfabeto', { email: 'dоno@exemplo.com' }],
    ['numa lista', { email: ['dono@exemplo.com'] }],
    ['sem e-mail', { email: undefined }],
    ['sem confirmar', { email_verified: false }],
    ['sem dizer se confirmou', { email_verified: undefined }],
    ['não confirmado, em texto', { email_verified: 'false' }],
    ['confirmado com outro texto', { email_verified: 'TRUE' }],
    ['confirmado com um número', { email_verified: 1 }],
    ['confirmado numa lista', { email_verified: ['true'] }],
  ])('RNF13 conta que não é a do dono é recusada: %s', async (_caso, claims) => {
    const { navegador, google, tempo, sessoes, comecar } = preparar();
    const volta = google.aprovar(await comecar(), tempo.agora(), claims);
    conferirFalha(await navegador.abrir(volta, { deOutroSite: true }), 'recusado', sessoes());
  });

  test('RNF13 o "K" de outro alfabeto, que vira "k" em minúscula, não passa pelo dono', async () => {
    const { navegador, google, tempo, sessoes, comecar } = preparar({ emailDono: 'kiko@exemplo.com' });
    const volta = google.aprovar(await comecar(), tempo.agora(), { email: '\u212Aiko@exemplo.com' });
    conferirFalha(await navegador.abrir(volta, { deOutroSite: true }), 'recusado', sessoes());
  });

  test.each([
    ['de outro app', { aud: 'outro-app.apps.googleusercontent.com' }, 'aud'],
    ['para uma lista de apps', { aud: [CLIENT_ID, 'outro-app'] }, 'aud'],
    ['de outro emissor', { iss: 'https://accounts.google.com.exemplo.com' }, 'iss'],
    ['vencido', { exp: 1000 }, 'exp'],
    ['sem validade', { exp: undefined }, 'exp'],
    ['com o nonce de outra entrada', { nonce: 'outro' }, 'nonce'],
    ['sem nonce', { nonce: undefined }, 'nonce'],
  ])('RNF13 ID token %s não abre sessão', async (_caso, claims, claim) => {
    const { navegador, google, tempo, sessoes, comecar } = preparar();
    const volta = google.aprovar(await comecar(), tempo.agora(), claims);
    conferirFalha(await navegador.abrir(volta, { deOutroSite: true }), 'falhou', sessoes());
    expect(log).toEqual([`Login com Google falhou: token_invalido (${claim}).`]);
  });

  test('RNF13 o ID token vale até o segundo antes de vencer', async () => {
    for (const [faltam, destino] of [
      [0, '/?entrar=falhou'],
      [1, '/'],
    ] as const) {
      const { navegador, google, tempo, comecar } = preparar();
      const exp = Math.floor(tempo.agora().getTime() / 1000) + faltam;
      const volta = google.aprovar(await comecar(), tempo.agora(), { exp });
      expect((await navegador.abrir(volta, { deOutroSite: true })).headers.get('Location')).toBe(destino);
    }
  });

  test('RNF13 o emissor sem https:// também é o Google', async () => {
    const { navegador, google, tempo, comecar } = preparar();
    const volta = google.aprovar(await comecar(), tempo.agora(), { iss: 'accounts.google.com' });
    expect((await navegador.abrir(volta, { deOutroSite: true })).headers.get('Location')).toBe('/');
  });

  test.each(['', 'nao-e-token', 'a.b.c', `a.${Buffer.from('null').toString('base64url')}.c`])(
    'RNF13 resposta que não é um ID token não abre sessão: "%s"',
    async (texto) => {
      const { navegador, google, tempo, sessoes, comecar } = preparar();
      const volta = google.aprovar(await comecar(), tempo.agora());
      google.proximaTroca(() => Promise.resolve(texto));
      conferirFalha(await navegador.abrir(volta, { deOutroSite: true }), 'falhou', sessoes());
    },
  );
});

describe('state', () => {
  test('RNF13 state ausente, trocado ou inventado falha antes de falar com o Google', async () => {
    const { navegador, google, tempo, sessoes, comecar } = preparar();
    const volta = new URL(google.aprovar(await comecar(), tempo.agora()), 'https://x.exemplo');
    const codigo = volta.searchParams.get('code') ?? '';
    for (const query of [
      `code=${codigo}`,
      `code=${codigo}&state=`,
      `code=${codigo}&state=${'A'.repeat(43)}`,
      `code=${codigo}&state=${encodeURIComponent('x=1; sessao')}`,
      '',
    ]) {
      const resposta = await navegador.abrir(`${RETORNO}?${query}`, { deOutroSite: true });
      conferirFalha(resposta, 'falhou', sessoes());
    }
    expect(google.trocas()).toBe(0);
  });

  test('RNF13 a volta em outro navegador, sem o cookie, falha', async () => {
    const { app, google, tempo, sessoes, comecar } = preparar();
    const volta = google.aprovar(await comecar(), tempo.agora());
    conferirFalha(await pedir(app, 'GET', volta), 'falhou', sessoes());
    expect(google.trocas()).toBe(0);
  });

  test('RNF13 depois de 10 minutos a entrada venceu, mesmo se o navegador ainda mandar o cookie', async () => {
    const { app, navegador, google, tempo, sessoes, comecar } = preparar();
    const volta = google.aprovar(await comecar(), tempo.agora());
    const cookie = [...navegador.cookies].map(([nome, c]) => `${nome}=${c.valor}`).join('; ');

    tempo.andar(10 * MINUTO);

    conferirFalha(await pedir(app, 'GET', volta, { cookie }), 'falhou', sessoes());
    expect(google.trocas()).toBe(0);
  });

  test('RNF13 com 9 minutos ainda entra', async () => {
    const { navegador, google, tempo, comecar } = preparar();
    const endereco = await comecar();
    tempo.andar(9 * MINUTO);
    const volta = google.aprovar(endereco, tempo.agora());
    expect((await navegador.abrir(volta, { deOutroSite: true })).headers.get('Location')).toBe('/');
  });

  test('RNF13 cookie temporário estragado falha', async () => {
    const { app, sessoes, google } = preparar();
    const state = 'B'.repeat(43);
    for (const valor of ['', 'x', 'a.b', 'a.b.c', '..9999999999999']) {
      const cookie = `google_${state}=${valor}`;
      const resposta = await pedir(app, 'GET', `${RETORNO}?code=x&state=${state}`, { cookie });
      conferirFalha(resposta, 'falhou', sessoes());
    }
    expect(google.trocas()).toBe(0);
  });

  test('RNF13 duas abas entrando ao mesmo tempo: as duas dão certo, em qualquer ordem', async () => {
    const { navegador, google, tempo, sessoes, comecar } = preparar();
    const primeira = google.aprovar(await comecar(), tempo.agora());
    const segunda = google.aprovar(await comecar(), tempo.agora());

    expect((await navegador.abrir(segunda, { deOutroSite: true })).headers.get('Location')).toBe('/');
    expect((await navegador.abrir(primeira, { deOutroSite: true })).headers.get('Location')).toBe('/');

    expect(sessoes()).toBe(2);
    expect((await navegador.abrir('/api/v1/sessao')).status).toBe(200);
  });

  test('RNF13 o código de uma aba com o state da outra não serve (PKCE)', async () => {
    const { navegador, google, tempo, sessoes, comecar } = preparar();
    const primeira = google.aprovar(await comecar(), tempo.agora());
    const segundoEndereco = await comecar();
    const codigo = new URL(primeira, 'https://x.exemplo').searchParams.get('code') ?? '';
    const misturada = caminhoDeVolta(segundoEndereco, { code: codigo });
    conferirFalha(await navegador.abrir(misturada, { deOutroSite: true }), 'falhou', sessoes());
  });

  test('RNF13 a volta repetida não abre outra sessão nem derruba a que abriu', async () => {
    const { app, navegador, google, tempo, sessoes, comecar } = preparar();
    const volta = google.aprovar(await comecar(), tempo.agora());
    const cookie = [...navegador.cookies].map(([nome, c]) => `${nome}=${c.valor}`).join('; ');
    await navegador.abrir(volta, { deOutroSite: true });

    // O "voltar" do navegador: o cookie temporário já foi apagado.
    const repetida = await navegador.abrir(volta, { deOutroSite: true });
    expect(repetida.headers.get('Location')).toBe('/?entrar=falhou');
    expect(google.trocas()).toBe(1);
    // Mesmo com uma cópia do cookie, o Google não aceita o mesmo código de novo.
    expect((await pedir(app, 'GET', volta, { cookie })).headers.get('Location')).toBe('/?entrar=falhou');
    expect(google.trocas()).toBe(2);

    expect(sessoes()).toBe(1);
    expect((await navegador.abrir('/api/v1/sessao')).status).toBe(200);
  });
});

describe('o freio da volta', () => {
  /** Uma volta com o cookie inventado: não passa pelo Google, mas faz o servidor perguntar a ele. */
  const inventada = (app: App, endereco?: string) => {
    const state = 'C'.repeat(43);
    return app.request(`${RETORNO}?code=x&state=${state}`, {
      headers: {
        Cookie: `google_${state}=n.v.99999999999999`,
        ...(endereco ? { 'X-Forwarded-For': endereco } : {}),
      },
    });
  };

  test('RNF13 300 voltas inventadas do mesmo lugar viram no máximo 10 perguntas ao Google por minuto', async () => {
    const { app, google, tempo, sessoes } = preparar();
    for (let i = 0; i < 300; i++) conferirFalha(await inventada(app, '203.0.113.9'), 'falhou', sessoes());
    expect(google.trocas()).toBe(10);
    expect(log.at(-1)).toBe('Login com Google falhou: tentativas demais em um minuto.');
    // Insistir não empurra a volta para mais longe: um minuto depois da primeira, abre de novo.
    tempo.andar(MINUTO);
    await inventada(app, '203.0.113.9');
    expect(google.trocas()).toBe(11);
  });

  test('RNF13 quem insiste de outro lugar não tranca o dono', async () => {
    const { app, navegador, google, tempo, comecar } = preparar();
    for (let i = 0; i < 50; i++) await inventada(app, '203.0.113.9');
    const volta = google.aprovar(await comecar(), tempo.agora());
    expect((await navegador.abrir(volta, { deOutroSite: true })).headers.get('Location')).toBe('/');
  });

  test('RNF13 de muitos lugares ao mesmo tempo, o total também tem teto, e um minuto depois o dono entra', async () => {
    const { app, navegador, google, tempo, comecar } = preparar();
    for (let i = 0; i < 300; i++) await inventada(app, `203.0.113.${i % 250}`);
    expect(google.trocas()).toBe(60);
    tempo.andar(MINUTO);
    const volta = google.aprovar(await comecar(), tempo.agora());
    expect((await navegador.abrir(volta, { deOutroSite: true })).headers.get('Location')).toBe('/');
  });
});

describe('quando não dá certo', () => {
  test('RNF13 quem cancela volta com "cancelado", e o cookie temporário some', async () => {
    const { navegador, google, sessoes, comecar } = preparar();
    const volta = caminhoDeVolta(await comecar(), { error: 'access_denied' });
    conferirFalha(await navegador.abrir(volta, { deOutroSite: true }), 'cancelado', sessoes());
    expect(navegador.cookies.size).toBe(0);
    expect(google.trocas()).toBe(0);
  });

  test('RNF13 cancelar sem o state certo é falha, não cancelamento', async () => {
    const { navegador, sessoes } = preparar();
    const resposta = await navegador.abrir(`${RETORNO}?error=access_denied`, { deOutroSite: true });
    conferirFalha(resposta, 'falhou', sessoes());
  });

  test('RNF13 outro erro do Google, ou volta sem código, é falha', async () => {
    const { navegador, google, sessoes, comecar } = preparar();
    for (const dados of [{ error: 'server_error' }, { error: 'access_denied!', code: 'x' }, {}]) {
      const volta = caminhoDeVolta(await comecar(), dados as Record<string, string>);
      conferirFalha(await navegador.abrir(volta, { deOutroSite: true }), 'falhou', sessoes());
    }
    expect(google.trocas()).toBe(0);
  });

  test('RNF13 com o Google fora do ar não abre sessão, e quem já entrou continua', async () => {
    const { navegador, google, tempo, sessoes, comecar } = preparar();
    await navegador.abrir(google.aprovar(await comecar(), tempo.agora()), { deOutroSite: true });

    const volta = google.aprovar(await comecar(), tempo.agora());
    google.proximaTroca(() => Promise.reject(new ErroGoogle('fora')));
    const resposta = await navegador.abrir(volta, { deOutroSite: true });

    expect(resposta.headers.get('Location')).toBe('/?entrar=falhou');
    expect(sessoes()).toBe(1);
    expect((await navegador.abrir('/api/v1/sessao')).status).toBe(200);
  });

  test('RNF13 o destino é sempre a raiz do app: parâmetro a mais não muda o redirecionamento', async () => {
    const { navegador, google, tempo } = preparar();
    const extra = 'redirect=https://mal.exemplo&next=//mal.exemplo&url=/x&redirect_uri=https://mal.exemplo';
    const endereco = (await navegador.abrir(`${ENTRAR}?${extra}`)).headers.get('Location') ?? '';
    expect(endereco).not.toContain('mal.exemplo');
    const volta = `${google.aprovar(endereco, tempo.agora())}&${extra}`;
    expect((await navegador.abrir(volta, { deOutroSite: true })).headers.get('Location')).toBe('/');
  });

  test('RNF13 o log leva só o tipo do erro: nem código, nem token, nem segredo, nem e-mail', async () => {
    const { db, navegador, google, tempo, sessoes, comecar } = preparar();
    const tentar = async (claims?: Record<string, unknown>) =>
      navegador.abrir(google.aprovar(await comecar(), tempo.agora(), claims), { deOutroSite: true });

    await tentar({ email: 'intruso@exemplo.com' });
    await tentar({ aud: 'outro-app' });
    google.proximaTroca(() => Promise.reject(new ErroGoogle('recusou', 'invalid_client')));
    await tentar();
    google.proximaTroca(() => Promise.reject(new Error(`falhou com ${CLIENT_SECRET} e ${EMAIL_DONO}`)));
    await tentar();
    await navegador.abrir(`${RETORNO}?code=codigo-de-teste-9&state=trocado`);
    // O banco falhando na hora de abrir a sessão: o erro do Drizzle traz os parâmetros do INSERT.
    db.$client.exec('DROP TABLE sessao');
    expect((await tentar()).headers.get('Location')).toBe('/?entrar=falhou');
    expect(sessoes).toThrow();

    expect(log.slice(0, 5)).toEqual([
      'Login com Google recusado: a conta não é a do dono.',
      'Login com Google falhou: token_invalido (aud).',
      'Login com Google falhou: recusou (invalid_client).',
      'Login com Google falhou: Error.',
      'Login com Google falhou: state.',
    ]);
    expect(log).toHaveLength(6);
    const tudo = log.join('\n');
    for (const proibido of ['codigo-de-teste', CLIENT_SECRET, '@', 'eyJ', 'insert', 'INSERT']) {
      expect(tudo).not.toContain(proibido);
    }
  });
});

describe('as rotas livres de sessão', () => {
  test('RNF13 só o GET das duas rotas do Google fica aberto', async () => {
    const { app } = preparar();
    for (const [metodo, caminho] of [
      ['POST', ENTRAR],
      ['DELETE', ENTRAR],
      ['POST', RETORNO],
      ['HEAD', RETORNO],
      ['GET', `${ENTRAR}/`],
      ['GET', `${ENTRAR}/outra`],
      ['GET', `${RETORNO}/x`],
    ] as const) {
      const resposta = await pedir(app, metodo, caminho);
      expect(`${metodo} ${caminho} ${resposta.status}`).toBe(`${metodo} ${caminho} 401`);
    }
    expect((await erroDe(await pedir(app, 'GET', '/api/v1/sessao'))).codigo).toBe('NAO_AUTENTICADO');
  });
});

describe('o cliente do Google (sem rede)', () => {
  const PEDIDO = {
    codigo: 'codigo/de+teste',
    verificador: 'v'.repeat(43),
    enderecoRetorno: `https://financeiro.exemplo.com${RETORNO}`,
  };

  function cliente(buscar: typeof fetch, tempoMaximoMs?: number) {
    return criarClienteGoogle({ clientId: CLIENT_ID, clientSecret: CLIENT_SECRET }, buscar, tempoMaximoMs);
  }

  test('RNF13 troca o código no endereço de token do Google, com o segredo só no corpo', async () => {
    const buscar = vi.fn<typeof fetch>(() => Promise.resolve(Response.json({ id_token: idTokenFalso({}) })));

    expect(await cliente(buscar).trocarCodigo(PEDIDO)).toBe(idTokenFalso({}));

    const [endereco, opcoes] = buscar.mock.calls[0] ?? [];
    expect(endereco).toBe('https://oauth2.googleapis.com/token');
    expect(opcoes?.method).toBe('POST');
    // Um redirecionamento levaria o segredo e o código para outro endereço.
    expect(opcoes?.redirect).toBe('error');
    expect(Object.fromEntries(opcoes?.body as URLSearchParams)).toEqual({
      grant_type: 'authorization_code',
      code: PEDIDO.codigo,
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      redirect_uri: PEDIDO.enderecoRetorno,
      code_verifier: PEDIDO.verificador,
    });
  });

  test('RNF13 Google lento: desiste no tempo máximo', async () => {
    const buscar: typeof fetch = (_endereco, opcoes) =>
      new Promise((_, rejeitar) => {
        opcoes?.signal?.addEventListener('abort', () => rejeitar(opcoes.signal?.reason as Error));
      });
    await expect(cliente(buscar, 20).trocarCodigo(PEDIDO)).rejects.toMatchObject({ motivo: 'fora' });
  });

  test('RNF13 cada resposta ruim vira um motivo, sem nada do Google no texto', async () => {
    const casos: [() => Promise<Response>, string][] = [
      [() => Promise.reject(new TypeError('fetch failed')), 'fora'],
      [() => Promise.resolve(new Response('caiu', { status: 503 })), 'fora'],
      [
        () => Promise.resolve(Response.json({ error: 'invalid_client' }, { status: 401 })),
        'recusou (invalid_client)',
      ],
      [() => Promise.resolve(Response.json({ error: `x ${EMAIL_DONO}` }, { status: 400 })), 'recusou'],
      [() => Promise.resolve(new Response('<html>', { status: 400 })), 'recusou'],
      [() => Promise.resolve(new Response('<html>')), 'resposta_estranha'],
      [() => Promise.resolve(Response.json({ access_token: 'x' })), 'resposta_estranha'],
    ];
    for (const [buscar, texto] of casos) {
      const erro = await cliente(buscar)
        .trocarCodigo(PEDIDO)
        .catch((e: unknown) => e);
      expect(erro).toBeInstanceOf(ErroGoogle);
      expect((erro as ErroGoogle).message).toBe(texto);
    }
  });
});

describe('as chaves do Google no .env', () => {
  const BASE = {
    PORTA: '3000',
    CAMINHO_BANCO: 'dados/financeiro.db',
    PASTA_BACKUPS: 'backups',
    RCLONE_DESTINO: 'backup:',
    RCLONE_CONFIG_BACKUP_PASSWORD: 'senha-so-de-teste',
  };
  const GOOGLE = {
    GOOGLE_CLIENT_ID: CLIENT_ID,
    GOOGLE_CLIENT_SECRET: CLIENT_SECRET,
    GOOGLE_EMAIL_DONO: EMAIL_DONO,
    URL_DO_APP: 'https://financeiro.exemplo.com',
  };

  test('RNF13 as quatro são opcionais, mas vêm juntas', () => {
    expect(lerEnv(BASE).google).toBeNull();
    expect(lerEnv({ ...BASE, ...GOOGLE }).google).toEqual({
      clientId: CLIENT_ID,
      clientSecret: CLIENT_SECRET,
      emailDono: EMAIL_DONO,
      urlDoApp: 'https://financeiro.exemplo.com',
    });
    for (const chave of Object.keys(GOOGLE)) {
      expect(() => lerEnv({ ...BASE, ...GOOGLE, [chave]: ' ' })).toThrow(`Falta ${chave} no .env.`);
    }
  });

  test('RNF13 URL_DO_APP é só a origem, em https (http só no próprio PC)', () => {
    const ler = (url: string) => lerEnv({ ...BASE, ...GOOGLE, URL_DO_APP: url }).google?.urlDoApp;
    expect(ler('https://financeiro.exemplo.com/')).toBe('https://financeiro.exemplo.com');
    expect(ler('http://localhost:5173')).toBe('http://localhost:5173');
    for (const errada of [
      'financeiro.exemplo.com',
      'http://financeiro.exemplo.com',
      'http://localhost.exemplo.com',
      'https://financeiro.exemplo.com/app',
      'https://financeiro.exemplo.com/?a=1',
      'https://financeiro.exemplo.com/#a',
      'https://alguem@financeiro.exemplo.com',
      'javascript:alert(1)',
    ]) {
      expect(() => ler(errada), errada).toThrow('O valor de URL_DO_APP no .env não está certo.');
    }
  });

  test('RNF13 e-mail do dono torto: o servidor não sobe, e a mensagem não mostra o valor', () => {
    for (const errado of ['dono', 'dono@', 'dоno@exemplo.com', 'a@exemplo.com,b@exemplo.com']) {
      expect(() => lerEnv({ ...BASE, ...GOOGLE, GOOGLE_EMAIL_DONO: errado })).toThrow(
        /^O valor de GOOGLE_EMAIL_DONO no \.env não está certo\.$/,
      );
    }
  });
});
