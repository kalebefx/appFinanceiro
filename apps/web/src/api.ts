// A única porta da tela para o servidor (docs/api.md). Erro sempre vira ErroDaApi com uma mensagem para a pessoa.

export type Metodo = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** Os códigos do bloco 1 do docs/api.md, mais SEM_CONEXAO: a resposta não chegou, ou o fluxo do chat parou no meio. */
export type CodigoDoErro =
  | 'NAO_AUTENTICADO'
  | 'VALIDACAO'
  | 'NAO_ENCONTRADO'
  | 'CONFLITO'
  | 'BANCO_FORA'
  | 'ORIGEM_RECUSADA'
  | 'ERRO_INTERNO'
  | 'SEM_CONEXAO';

export class ErroDaApi extends Error {
  readonly codigo: CodigoDoErro;
  readonly mensagem: string;
  readonly campos: Record<string, string>;

  constructor(codigo: CodigoDoErro, mensagem: string, campos: Record<string, string> = {}) {
    super(mensagem);
    this.name = 'ErroDaApi';
    this.codigo = codigo;
    this.mensagem = mensagem;
    this.campos = campos;
  }
}

export const MENSAGEM_SEM_CONEXAO = 'Sem conexão. Tente de novo quando a internet voltar.';

const MENSAGEM_DEMOROU = 'O servidor demorou para responder. Tente de novo.';
/** Sem limite, um servidor que não responde deixaria o botão preso, sem dizer nada. */
const LIMITE_MS = 20_000;

/** Pode ter gravado sem a resposta chegar: tentar de novo tem de levar a MESMA chave (RN28). */
export function podeTerGravado(erro: unknown): boolean {
  return erro instanceof ErroDaApi && ['SEM_CONEXAO', 'ERRO_INTERNO', 'BANCO_FORA'].includes(erro.codigo);
}

// Mudança de dado com a rede caindo no meio: tenta de novo com a MESMA chave, para o servidor não gravar em dobro (RN28).
const ESPERAS_ENTRE_TENTATIVAS_MS = [300, 1000];

/** Uma chave por toque: crie com esta função no toque e passe a mesma em `opcoes.chave` se a pessoa tocar de novo. */
export function novaChave(): string {
  return crypto.randomUUID();
}

/**
 * Chama a API. `POST`, `PUT`, `PATCH` e `DELETE` levam o cabeçalho `Chave-Comando` (RN28): a dada em
 * `opcoes.chave` ou uma nova. Resposta de erro vira `ErroDaApi { codigo, mensagem, campos }`.
 */
export async function pedir<T>(
  metodo: Metodo,
  caminho: string,
  corpo?: unknown,
  opcoes: { chave?: string } = {},
): Promise<T> {
  const cabecalhos: Record<string, string> = {};
  if (corpo !== undefined) cabecalhos['Content-Type'] = 'application/json';
  const mudaDado = metodo !== 'GET';
  if (mudaDado) cabecalhos['Chave-Comando'] = opcoes.chave ?? novaChave();

  const init: RequestInit = { method: metodo, headers: cabecalhos, credentials: 'same-origin' };
  if (corpo !== undefined) init.body = JSON.stringify(corpo);

  const limite = new AbortController();
  const relogio = setTimeout(() => limite.abort(), LIMITE_MS);
  try {
    init.signal = limite.signal;
    const resposta = await buscar(caminho, init, mudaDado ? ESPERAS_ENTRE_TENTATIVAS_MS : []);
    if (!resposta.ok) throw await lerErro(resposta);
    if (resposta.status === 204) return undefined as T;
    return (await resposta.json()) as T;
  } catch (erro) {
    throw limite.signal.aborted ? new ErroDaApi('SEM_CONEXAO', MENSAGEM_DEMOROU) : erro;
  } finally {
    clearTimeout(relogio);
  }
}

async function buscar(caminho: string, init: RequestInit, esperas: number[]): Promise<Response> {
  for (let tentativa = 0; ; tentativa++) {
    try {
      return await fetch(caminho, init);
    } catch {
      const espera = esperas[tentativa];
      if (espera === undefined || init.signal?.aborted)
        throw new ErroDaApi('SEM_CONEXAO', MENSAGEM_SEM_CONEXAO);
      await new Promise((pronto) => setTimeout(pronto, espera));
    }
  }
}

/** A resposta de erro como `ErroDaApi`. O `fluxo.ts` também usa: o erro antes do fluxo vem no mesmo formato. */
export async function lerErro(resposta: Response): Promise<ErroDaApi> {
  const corpo: unknown = await resposta.json().catch(() => null);
  const erro = (corpo as { erro?: { codigo?: unknown; mensagem?: unknown; campos?: unknown } } | null)?.erro;
  if (erro && typeof erro.codigo === 'string' && typeof erro.mensagem === 'string' && erro.mensagem !== '') {
    const campos = typeof erro.campos === 'object' && erro.campos !== null ? erro.campos : {};
    return new ErroDaApi(erro.codigo as CodigoDoErro, erro.mensagem, campos as Record<string, string>);
  }
  // Resposta fora do formato (proxy, servidor fora do ar): nunca deixar a pessoa sem mensagem.
  if (resposta.status === 401) return new ErroDaApi('NAO_AUTENTICADO', 'Entre de novo.');
  return new ErroDaApi(
    'ERRO_INTERNO',
    `O servidor não respondeu direito (código ${resposta.status}). Tente de novo em alguns minutos.`,
  );
}
