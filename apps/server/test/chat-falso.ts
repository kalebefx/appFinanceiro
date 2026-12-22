// Ajuda dos testes do chat: o modelo de mentira do AI SDK, passo a passo, e o app com a pessoa de mentira do seed.
// Nada aqui sai do computador.
import { APICallError } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { expect } from 'vitest';
import type { IaDoChat } from '../src/chat/conversa';
import type { EventoDoChat } from '../src/chat/eventos';
import { semear } from '../src/cli/seed';
import type { Banco } from '../src/db/abrir';
import { criarAppDeTeste, json, pedir } from './ajuda';

// 18/12/2026 ao meio-dia em São Paulo.
export const AGORA = new Date('2026-12-18T15:00:00.000Z');
export const PAUSA = {
  tipo: 'ia_pausada',
  mensagem: 'A IA está em pausa. Você pode anotar pelo formulário.',
} as const;
export const NAO_ENTENDI = { tipo: 'texto', texto: 'Não entendi. Quer anotar pelo formulário?' } as const;

// ---- O modelo de mentira ----

type Resultado = Awaited<ReturnType<MockLanguageModelV4['doStream']>>;
export type Parte = Resultado['stream'] extends ReadableStream<infer P> ? P : never;
export type Passo = Parte[] | AsyncIterable<Parte> | (() => Promise<Parte[]> | Parte[]) | Error;

export const fim = (motivo: 'stop' | 'tool-calls' | 'length' | 'content-filter' | 'other'): Parte => ({
  type: 'finish',
  finishReason: { unified: motivo, raw: undefined },
  usage: {
    inputTokens: { total: 100, noCache: 100, cacheRead: undefined, cacheWrite: undefined },
    outputTokens: { total: 20, text: 20, reasoning: undefined },
  },
});
export const pedacos = (...textos: string[]): Parte[] => [
  { type: 'text-start', id: 't' },
  ...textos.map((delta): Parte => ({ type: 'text-delta', id: 't', delta })),
  { type: 'text-end', id: 't' },
];
export const fala = (...textos: string[]): Parte[] => [...pedacos(...textos), fim('stop')];
let chamadas = 0;
export const chama = (toolName: string, entrada: unknown): Parte => ({
  type: 'tool-call',
  toolCallId: `chamada-${++chamadas}`,
  toolName,
  input: JSON.stringify(entrada),
});
export const usa = (...partes: Parte[]): Parte[] => [...partes, fim('tool-calls')];
export const TENIS = { descricao: 'Tênis', numero_parcelas: 1, total_centavos: 30000, mes: '2027-01' };

/** Um passo por chamada ao modelo, na ordem. Chamada a mais do que os passos é erro do teste. */
export function modeloFalso(...passos: Passo[]): MockLanguageModelV4 {
  let vez = 0;
  return new MockLanguageModelV4({
    doStream: async () => {
      const passo = passos[vez++];
      if (passo === undefined) throw new Error('O teste não esperava esta chamada ao modelo.');
      if (passo instanceof Error) throw passo;
      const partes = typeof passo === 'function' ? await passo() : passo;
      return { stream: ReadableStream.from(partes) as ReadableStream<Parte> };
    },
  });
}

export const limiteDaGroq = (corpo: unknown = {}) =>
  new APICallError({
    message: `Rate limit reached: ${JSON.stringify(corpo)}`,
    url: 'https://exemplo.test',
    requestBodyValues: corpo,
    statusCode: 429,
    responseBody: JSON.stringify(corpo),
  });

/** Uma porta que o teste abre quando quer: segura o modelo no meio da resposta. */
export function porta() {
  let abrir: () => void = () => undefined;
  const aberta = new Promise<void>((r) => (abrir = r));
  return { abrir, aberta };
}

// ---- O app do teste ----

export async function preparar(
  modelo: MockLanguageModelV4 | null,
  opcoes: { limiteDia?: number; relogio?: () => Date; ia?: IaDoChat } = {},
) {
  const { app, db, cookie } = await criarAppDeTeste({
    agora: opcoes.relogio ?? (() => AGORA),
    chat: opcoes.ia ?? (modelo && { nome: 'modelo-falso', modelo }),
    ia: { temChave: modelo !== null, limiteDia: opcoes.limiteDia ?? 1000 },
  });
  semear(db, AGORA);
  let vez = 0;
  const mandar = (texto: unknown, chave = `chave-${++vez}`) =>
    pedir(app, 'POST', '/api/v1/mensagens', { corpo: { texto }, cookie, chave });
  const conversar = async (texto: string, chave?: string) => lerEventos(await mandar(texto, chave));
  const enviar = (metodo: string, caminho: string, corpo?: unknown) =>
    pedir(app, metodo, `/api/v1${caminho}`, {
      cookie,
      chave: `rota-${++vez}`,
      ...(corpo === undefined ? {} : { corpo }),
    });
  const historico = async (consulta = '') =>
    json<{ itens: MensagemLida[]; proximo_cursor: string | null }>(
      await pedir(app, 'GET', `/api/v1/mensagens${consulta}`, { cookie }),
    );
  return { app, db, cookie, mandar, conversar, enviar, historico };
}

export interface MensagemLida {
  id: number;
  criado_em: string;
  papel: 'pessoa' | 'ia';
  texto: string;
  eventos: EventoDoChat[];
  chave: string | null;
  resposta_id: number | null;
}

/** Os eventos do SSE, conferindo que o nome do evento é o `tipo` do JSON. */
export function lerSse(corpo: string): EventoDoChat[] {
  return corpo
    .split('\n\n')
    .filter((bloco) => bloco !== '')
    .map((bloco) => {
      const [evento, dados, ...resto] = bloco.split('\n');
      expect(resto).toEqual([]);
      const lido = JSON.parse(dados?.replace(/^data: /, '') ?? '') as EventoDoChat;
      expect(evento).toBe(`event: ${lido.tipo}`);
      return lido;
    });
}

export async function lerEventos(resposta: Response): Promise<EventoDoChat[]> {
  expect(resposta.status, resposta.status === 200 ? '' : await resposta.clone().text()).toBe(200);
  expect(resposta.headers.get('Content-Type')).toContain('text/event-stream');
  return lerSse(await resposta.text());
}

/** Os eventos sem o `fim`, com os pedaços de texto juntos. */
export function semFim(eventos: EventoDoChat[]): EventoDoChat[] {
  expect(eventos.at(-1)?.tipo).toBe('fim');
  const juntos: EventoDoChat[] = [];
  for (const e of eventos.slice(0, -1)) {
    const ultimo = juntos.at(-1);
    if (e.tipo === 'texto' && ultimo?.tipo === 'texto') {
      juntos[juntos.length - 1] = { tipo: 'texto', texto: ultimo.texto + e.texto };
    } else juntos.push(e);
  }
  return juntos;
}

export const quantas = (db: Banco, tabela: string) =>
  db.$client.prepare(`SELECT count(*) FROM ${tabela}`).pluck().get() as number;
export const uso = (db: Banco) =>
  db.$client.prepare('SELECT modelo, pedidos, tokens_entrada, tokens_saida FROM uso_ia').all();
/** Tudo o que foi para o modelo na chamada `n`, em texto. */
export const pedidoAoModelo = (m: MockLanguageModelV4, n = 0) => JSON.stringify(m.doStreamCalls[n]?.prompt);
