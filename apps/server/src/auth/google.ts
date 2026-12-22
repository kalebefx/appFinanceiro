// O login com Google visto pelo nosso código (docs/api.md, bloco 2; RNF13): o endereço da página de login, a troca
// do código pelo ID token e a conferência do que ele diz. Os endereços são os do documento de descoberta do Google
// (https://accounts.google.com/.well-known/openid-configuration), conferidos em 22/12/2026. Nos testes, a troca
// entra falsa (`test/google-falso.ts`).
import { z } from 'zod';

const PAGINA_DE_LOGIN = 'https://accounts.google.com/o/oauth2/v2/auth';
const ENDERECO_DE_TOKEN = 'https://oauth2.googleapis.com/token';
const EMISSORES = ['https://accounts.google.com', 'accounts.google.com'];

/** A pessoa está olhando uma tela parada enquanto a troca acontece: depois disso, é melhor dizer que falhou. */
const TEMPO_MAXIMO_MS = 10_000;

/** Códigos de erro fixos do OAuth que podem ir para o log. Qualquer outro texto do Google fica de fora. */
const CODIGOS_CONHECIDOS = [
  'invalid_request',
  'invalid_client',
  'invalid_grant',
  'unauthorized_client',
  'redirect_uri_mismatch',
];

export type MotivoGoogle = 'fora' | 'recusou' | 'resposta_estranha' | 'token_invalido';

/** Erro do login com Google. A mensagem é só o tipo: nunca leva código, token, segredo nem e-mail. */
export class ErroGoogle extends Error {
  readonly motivo: MotivoGoogle;

  constructor(motivo: MotivoGoogle, detalhe?: string) {
    super(detalhe ? `${motivo} (${detalhe})` : motivo);
    this.name = 'ErroGoogle';
    this.motivo = motivo;
  }
}

export interface PedidoDeEntrada {
  state: string;
  nonce: string;
  /** O SHA-256 do verificador, em base64url (PKCE, S256). */
  desafio: string;
  enderecoRetorno: string;
}

export interface PedidoDeTroca {
  codigo: string;
  verificador: string;
  enderecoRetorno: string;
}

export interface ClienteGoogle {
  /** A página de login do Google para onde a pessoa vai. */
  enderecoDeEntrada(pedido: PedidoDeEntrada): string;
  /** Troca o código pelo ID token, de servidor para servidor. */
  trocarCodigo(pedido: PedidoDeTroca): Promise<string>;
}

/** O que as rotas precisam para o login com Google. */
export interface LoginGoogle {
  cliente: ClienteGoogle;
  clientId: string;
  emailDono: string;
  /** A origem pública do app, sem barra no fim. O endereço de retorno sai daqui, nunca do cabeçalho `Host`. */
  urlDoApp: string;
}

export function criarClienteGoogle(
  cfg: { clientId: string; clientSecret: string },
  buscar: typeof fetch = fetch,
  tempoMaximoMs = TEMPO_MAXIMO_MS,
): ClienteGoogle {
  return {
    enderecoDeEntrada({ state, nonce, desafio, enderecoRetorno }) {
      const endereco = new URL(PAGINA_DE_LOGIN);
      endereco.search = new URLSearchParams({
        client_id: cfg.clientId,
        response_type: 'code',
        scope: 'openid email',
        redirect_uri: enderecoRetorno,
        state,
        nonce,
        code_challenge: desafio,
        code_challenge_method: 'S256',
        // Sempre deixa escolher a conta: sem isso, quem foi recusado com a conta errada voltaria direto com ela.
        // Sem `login_hint`: o e-mail do dono apareceria para qualquer um que abrisse esta rota.
        prompt: 'select_account',
      }).toString();
      return endereco.href;
    },

    async trocarCodigo({ codigo, verificador, enderecoRetorno }) {
      let resposta: Response;
      let corpo: unknown;
      try {
        resposta = await buscar(ENDERECO_DE_TOKEN, {
          method: 'POST',
          body: new URLSearchParams({
            grant_type: 'authorization_code',
            code: codigo,
            client_id: cfg.clientId,
            client_secret: cfg.clientSecret,
            redirect_uri: enderecoRetorno,
            code_verifier: verificador,
          }),
          // O segredo e o código só vão para o Google: um redirecionamento é erro.
          redirect: 'error',
          // Vale para a resposta inteira, não só para o começo dela.
          signal: AbortSignal.timeout(tempoMaximoMs),
        });
        const texto = await resposta.text();
        corpo = lerJson(texto);
      } catch {
        // O erro original fica de fora de propósito: só o tipo sai daqui.
        throw new ErroGoogle('fora');
      }
      if (resposta.status >= 500) throw new ErroGoogle('fora');
      if (!resposta.ok) {
        const codigoDoErro = z.object({ error: z.enum(CODIGOS_CONHECIDOS) }).safeParse(corpo);
        throw new ErroGoogle('recusou', codigoDoErro.data?.error);
      }
      const lido = z.object({ id_token: z.string().min(1) }).safeParse(corpo);
      if (!lido.success) throw new ErroGoogle('resposta_estranha');
      return lido.data.id_token;
    },
  };
}

function lerJson(texto: string): unknown {
  try {
    return JSON.parse(texto);
  } catch {
    return null;
  }
}

export interface ContaGoogle {
  email: unknown;
  emailConfirmado: boolean;
}

/**
 * Lê o ID token e confere se ele foi feito pelo Google, para este app, para esta entrada, e se ainda vale.
 *
 * A assinatura NÃO é conferida. Só pode ser assim porque o token chega direto do endereço de token do Google, por
 * HTTPS e com o nosso `client_secret`: a documentação do Google diz que, nesse caminho, dá para confiar que ele é
 * do Google (https://developers.google.com/identity/openid-connect/openid-connect, passo 5, "Obtain user
 * information from the ID token"). Um token que venha do navegador, ou de qualquer outro lugar, nunca pode passar
 * por aqui sem antes conferir a assinatura.
 */
export function lerIdToken(
  idToken: string,
  esperado: { clientId: string; nonce: string; agora: Date },
): ContaGoogle {
  const partes = idToken.split('.');
  const dados = partes.length === 3 ? lerJson(Buffer.from(partes[1] ?? '', 'base64url').toString()) : null;
  const lido = z
    .object({
      iss: z.enum(EMISSORES),
      aud: z.literal(esperado.clientId),
      // Em segundos. No segundo em que vence, já não vale.
      exp: z.number().refine((exp) => exp * 1000 > esperado.agora.getTime()),
      nonce: z.literal(esperado.nonce),
      email: z.unknown().optional(),
      email_verified: z.unknown().optional(),
    })
    .safeParse(dados);
  if (!lido.success) {
    // Só o nome da claim que não bateu, nunca o valor.
    throw new ErroGoogle('token_invalido', lido.error.issues[0]?.path.map(String).join('.') || undefined);
  }
  // A documentação descreve um booleano, mas o exemplo dela traz o texto "true": valem os dois, e mais nada.
  const confirmado = lido.data.email_verified;
  return { email: lido.data.email, emailConfirmado: confirmado === true || confirmado === 'true' };
}

// Só A–Z: o `toLowerCase` transforma letras de outros alfabetos em letras comuns ("K" de kelvin vira "k"), e um
// e-mail parecido passaria pelo do dono.
function minusculas(texto: string): string {
  return texto.replace(/[A-Z]/g, (letra) => letra.toLowerCase());
}

/** `true` só para o e-mail do dono, confirmado pelo Google. */
export function ehODono(conta: ContaGoogle, emailDono: string): boolean {
  return (
    conta.emailConfirmado &&
    typeof conta.email === 'string' &&
    minusculas(conta.email) === minusculas(emailDono)
  );
}
