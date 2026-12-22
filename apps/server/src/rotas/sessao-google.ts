// Entrar com Google (docs/api.md, bloco 2; RNF13): as duas rotas são páginas que o navegador abre, então toda
// resposta é um redirecionamento, também quando dá errado (`/?entrar=<motivo>`, que a tela Entrar explica).
import { createHash, randomBytes } from 'node:crypto';
import { Hono, type Context } from 'hono';
import { generateCookie, getCookie } from 'hono/cookie';
import { ehODono, ErroGoogle, lerIdToken, type LoginGoogle } from '../auth/google';
import { abrirSessao, gravarCookie, type AmbienteApp } from '../auth/sessao';
import type { Banco } from '../db/abrir';

const CAMINHO = '/api/v1/sessao/google';
const CAMINHO_RETORNO = `${CAMINHO}/retorno`;

/** Quanto tempo a pessoa tem na página do Google. */
const VALIDADE_MS = 10 * 60 * 1000;
/** Entradas começadas e largadas no meio que um navegador guarda; na próxima, começa do zero. */
const MAX_ENTRADAS = 5;

/** Trocas de código com o Google por minuto: de um mesmo endereço, e ao todo. */
const VOLTAS_POR_ENDERECO = 10;
const VOLTAS_AO_TODO = 60;
const MINUTO_MS = 60 * 1000;

type Motivo = 'recusado' | 'cancelado' | 'falhou' | 'desligado';

// ---- O cookie temporário ----
//
// Um por entrada, com o `state` no nome (`google_<state>`): duas abas entrando ao mesmo tempo não apagam uma o da
// outra, e achar o cookie já é conferir o `state`. Dentro vão o nonce, o verificador do PKCE e a hora em que vence.
// `SameSite=Lax`, e não `Strict` como o da sessão: a volta do Google é uma navegação que vem de outro site, e um
// cookie `Strict` não chegaria nela. Não é assinado: ele só prova que a volta é do mesmo navegador que começou, e
// quem forja o próprio cookie ainda precisa entrar no Google com a conta do dono.

const PREFIXO = 'google_';
const FORMATO_STATE = /^[A-Za-z0-9_-]{43}$/;

function aleatorio(): string {
  return randomBytes(32).toString('base64url');
}

function gravarEntrada(c: Context, nome: string, valor: string, segundos: number): void {
  c.header(
    'Set-Cookie',
    generateCookie(nome, valor, {
      httpOnly: true,
      // Vale também em http://localhost, que os navegadores tratam como seguro (o cookie da sessão é igual).
      secure: true,
      sameSite: 'Lax',
      path: CAMINHO,
      maxAge: segundos,
    }),
    { append: true },
  );
}

function lerEntrada(valor: string | undefined, agora: Date): { nonce: string; verificador: string } | null {
  const [nonce, verificador, venceEm] = (valor ?? '').split('.');
  if (!nonce || !verificador || !(Number(venceEm) > agora.getTime())) return null;
  return { nonce, verificador };
}

// ---- O freio da volta ----
//
// O cookie da entrada não é assinado: quem inventa um faz cada volta virar uma pergunta ao Google. O freio conta por
// endereço, para quem insiste não trancar o dono, e tem um teto geral, para muitos endereços juntos. Só a volta que
// passou conta, então insistir não empurra a espera para mais longe. Fica na memória: reiniciar zera.

function criarFreio(): (endereco: string, agora: Date) => boolean {
  let passaram: { endereco: string; em: number }[] = [];
  return (endereco, agora) => {
    const em = agora.getTime();
    passaram = passaram.filter((v) => em - v.em < MINUTO_MS);
    const doEndereco = passaram.filter((v) => v.endereco === endereco).length;
    if (doEndereco >= VOLTAS_POR_ENDERECO || passaram.length >= VOLTAS_AO_TODO) return false;
    passaram.push({ endereco, em });
    return true;
  };
}

/** Quem põe o endereço é o Caddy, no fim da lista; o que vier antes foi escrito por quem pediu. */
const enderecoDe = (c: Context) => c.req.header('X-Forwarded-For')?.split(',').at(-1)?.trim() ?? '';

// ---- As rotas ----

function voltarParaATela(c: Context, motivo: Motivo): Response {
  return c.redirect(`/?entrar=${motivo}`);
}

/** Só o tipo do erro vai para o log: a mensagem de um erro qualquer pode trazer um token ou um parâmetro do banco. */
function anotarFalha(erro: unknown): void {
  const tipo = erro instanceof ErroGoogle ? erro.message : erro instanceof Error ? erro.name : 'desconhecido';
  console.error(`Login com Google falhou: ${tipo}.`);
}

export function rotasSessaoGoogle(
  db: Banco,
  relogio: () => Date,
  google: LoginGoogle | null,
): Hono<AmbienteApp> {
  const rotas = new Hono<AmbienteApp>();
  const passaNoFreio = criarFreio();

  rotas.get('/sessao/google', (c) => {
    c.header('Cache-Control', 'no-store');
    if (!google) return voltarParaATela(c, 'desligado');

    const largadas = Object.keys(getCookie(c)).filter((nome) => nome.startsWith(PREFIXO));
    if (largadas.length >= MAX_ENTRADAS) for (const nome of largadas) gravarEntrada(c, nome, '', 0);

    const state = aleatorio();
    const nonce = aleatorio();
    const verificador = aleatorio();
    const venceEm = relogio().getTime() + VALIDADE_MS;
    gravarEntrada(c, PREFIXO + state, `${nonce}.${verificador}.${venceEm}`, VALIDADE_MS / 1000);
    return c.redirect(
      google.cliente.enderecoDeEntrada({
        state,
        nonce,
        desafio: createHash('sha256').update(verificador).digest('base64url'),
        enderecoRetorno: google.urlDoApp + CAMINHO_RETORNO,
      }),
    );
  });

  rotas.get('/sessao/google/retorno', async (c) => {
    c.header('Cache-Control', 'no-store');
    if (!google) return voltarParaATela(c, 'desligado');

    // O `state` vem antes de tudo: sem ele, nem o "cancelado" do Google é levado a sério.
    const state = c.req.query('state') ?? '';
    const nome = PREFIXO + state;
    const entrada = FORMATO_STATE.test(state) ? lerEntrada(getCookie(c, nome), relogio()) : null;
    if (!entrada) {
      console.error('Login com Google falhou: state.');
      return voltarParaATela(c, 'falhou');
    }

    const motivo = await conferirEAbrir(c, google, entrada);
    // Cada entrada vale uma volta só, dando certo ou não. Depois do cookie da sessão, que troca o cabeçalho inteiro.
    gravarEntrada(c, nome, '', 0);
    // Direto para `/`: a tela lê a sessão com um pedido dela mesma, do nosso site, que já leva o cookie `Strict`.
    return motivo ? voltarParaATela(c, motivo) : c.redirect('/');
  });

  /** Abre a sessão se a conta é a do dono (`null`), ou diz por que não abriu. */
  async function conferirEAbrir(
    c: Context,
    { cliente, clientId, emailDono, urlDoApp }: LoginGoogle,
    { nonce, verificador }: { nonce: string; verificador: string },
  ): Promise<Motivo | null> {
    const erroDoGoogle = c.req.query('error');
    if (erroDoGoogle === 'access_denied') return 'cancelado';
    const codigo = c.req.query('code');
    if (erroDoGoogle !== undefined || !codigo) {
      console.error('Login com Google falhou: volta sem código.');
      return 'falhou';
    }
    if (!passaNoFreio(enderecoDe(c), relogio())) {
      console.error('Login com Google falhou: tentativas demais em um minuto.');
      return 'falhou';
    }
    try {
      const enderecoRetorno = urlDoApp + CAMINHO_RETORNO;
      const idToken = await cliente.trocarCodigo({ codigo, verificador, enderecoRetorno });
      const agora = relogio();
      if (!ehODono(lerIdToken(idToken, { clientId, nonce, agora }), emailDono)) {
        console.error('Login com Google recusado: a conta não é a do dono.');
        return 'recusado';
      }
      gravarCookie(c, abrirSessao(db, agora, null));
      return null;
    } catch (erro) {
      anotarFalha(erro);
      return 'falhou';
    }
  }

  return rotas;
}
