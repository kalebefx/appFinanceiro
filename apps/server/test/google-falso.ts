// O Google de mentira para os testes: nenhuma chamada sai do computador. O endereço da página de login é o do
// cliente real; só a troca do código é falsa. Como o Google, cada código vale uma vez e só com o verificador
// do PKCE e o endereço de retorno da entrada que o pediu.
import { createHash } from 'node:crypto';
import { criarClienteGoogle, ErroGoogle, type ClienteGoogle, type LoginGoogle } from '../src/auth/google';

export const CLIENT_ID = 'cliente-de-teste.apps.googleusercontent.com';
export const CLIENT_SECRET = 'segredo-de-teste';
export const EMAIL_DONO = 'dono@exemplo.com';

/** Um ID token no formato do Google (cabeçalho.dados.assinatura), com a assinatura de mentira. */
export function idTokenFalso(claims: Record<string, unknown>): string {
  const parte = (dados: unknown) => Buffer.from(JSON.stringify(dados)).toString('base64url');
  return `${parte({ alg: 'RS256', typ: 'JWT' })}.${parte(claims)}.assinatura-de-mentira`;
}

interface CodigoEmitido {
  idToken: string;
  desafio: string;
  enderecoRetorno: string;
}

export interface GoogleFalso {
  login: LoginGoogle;
  /** Quantas vezes o servidor tentou trocar um código. */
  trocas: () => number;
  /**
   * A pessoa escolhe a conta na página do Google: devolve o caminho da volta, com `code` e `state`. `claims`
   * muda o que o ID token diz (uma chave `undefined` some do token).
   */
  aprovar: (enderecoDoGoogle: string, agora: Date, claims?: Record<string, unknown>) => string;
  /** O que a próxima troca faz no lugar do normal: falhar, ou devolver outro texto como ID token. */
  proximaTroca: (resposta: () => Promise<string>) => void;
}

export function criarGoogleFalso(extra: Partial<LoginGoogle> = {}): GoogleFalso {
  const real = criarClienteGoogle({ clientId: CLIENT_ID, clientSecret: CLIENT_SECRET }, () =>
    Promise.reject(new Error('Nenhum teste chama o Google de verdade.')),
  );
  const codigos = new Map<string, CodigoEmitido>();
  let trocas = 0;
  let emitidos = 0;
  let especial: (() => Promise<string>) | null = null;

  const cliente: ClienteGoogle = {
    enderecoDeEntrada: (pedido) => real.enderecoDeEntrada(pedido),
    async trocarCodigo({ codigo, verificador, enderecoRetorno }) {
      trocas += 1;
      if (especial) {
        const resposta = especial;
        especial = null;
        return resposta();
      }
      const emitido = codigos.get(codigo);
      codigos.delete(codigo);
      const desafio = createHash('sha256').update(verificador).digest('base64url');
      if (!emitido || emitido.desafio !== desafio || emitido.enderecoRetorno !== enderecoRetorno) {
        throw new ErroGoogle('recusou', 'invalid_grant');
      }
      return emitido.idToken;
    },
  };

  return {
    login: {
      cliente,
      clientId: CLIENT_ID,
      emailDono: EMAIL_DONO,
      urlDoApp: 'https://financeiro.exemplo.com',
      ...extra,
    },
    trocas: () => trocas,
    aprovar(enderecoDoGoogle, agora, claims = {}) {
      const pedido = new URL(enderecoDoGoogle).searchParams;
      const codigo = `codigo-de-teste-${++emitidos}`;
      const segundos = Math.floor(agora.getTime() / 1000);
      codigos.set(codigo, {
        desafio: pedido.get('code_challenge') ?? '',
        enderecoRetorno: pedido.get('redirect_uri') ?? '',
        idToken: idTokenFalso({
          iss: 'https://accounts.google.com',
          aud: pedido.get('client_id'),
          sub: '1234567890',
          iat: segundos,
          exp: segundos + 3600,
          nonce: pedido.get('nonce'),
          email: EMAIL_DONO,
          email_verified: true,
          ...claims,
        }),
      });
      return caminhoDeVolta(enderecoDoGoogle, { code: codigo });
    },
    proximaTroca(resposta) {
      especial = resposta;
    },
  };
}

/** O caminho para onde o Google manda a pessoa de volta, com o `state` da entrada. */
export function caminhoDeVolta(enderecoDoGoogle: string, dados: Record<string, string>): string {
  const pedido = new URL(enderecoDoGoogle).searchParams;
  const volta = new URL(pedido.get('redirect_uri') ?? '');
  for (const [chave, valor] of Object.entries({ state: pedido.get('state') ?? '', ...dados })) {
    volta.searchParams.set(chave, valor);
  }
  return volta.pathname + volta.search;
}
