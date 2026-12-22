// A IA de mentira do teste de ponta a ponta (apps/web/e2e/s03.spec.ts): responde a frases fixas chamando as mesmas
// ferramentas do chat. Nada sai do computador. As travas são as do servidor.ts: fora do build, só com a variável do
// e2e e só com um banco na pasta temporária.
import { MockLanguageModelV4 } from 'ai/test';
import type { IaDoChat } from '../../src/chat/conversa';

type Resultado = Awaited<ReturnType<MockLanguageModelV4['doStream']>>;
type Parte = Resultado['stream'] extends ReadableStream<infer P> ? P : never;

const fim = (motivo: 'stop' | 'tool-calls'): Parte => ({
  type: 'finish',
  finishReason: { unified: motivo, raw: undefined },
  usage: {
    inputTokens: { total: 100, noCache: 100, cacheRead: undefined, cacheWrite: undefined },
    outputTokens: { total: 20, text: 20, reasoning: undefined },
  },
});

let chamadas = 0;
const usa = (toolName: string, entrada: unknown): Parte[] => [
  { type: 'tool-call', toolCallId: `e2e-${++chamadas}`, toolName, input: JSON.stringify(entrada) },
  fim('tool-calls'),
];
const fala = (texto: string): Parte[] => [
  { type: 'text-start', id: 't' },
  { type: 'text-delta', id: 't', delta: texto },
  { type: 'text-end', id: 't' },
  fim('stop'),
];

/** O que a IA responde a cada frase do e2e. O valor sai da frase, para o teste escolher quanto. */
function responder(frase: string): Parte[] {
  const gasto = /^Gastei (\d+) no mercado$/i.exec(frase);
  if (gasto) {
    const item = { sentido: 'sai', descricao: 'Mercado', valor_centavos: Number(gasto[1]) * 100 };
    return usa('lancar', { itens: [item] });
  }
  const compra = /^Cabe um tênis de (\d+)\?$/i.exec(frase);
  if (compra) return usa('cabe', { descricao: 'Tênis', total_centavos: Number(compra[1]) * 100 });
  return fala('Posso anotar um gasto ou dizer se uma compra cabe.');
}

export function iaDoE2e(): IaDoChat {
  const modelo = new MockLanguageModelV4({
    doStream: async ({ prompt }) => {
      const ultima = prompt.at(-1);
      const frase =
        ultima?.role === 'user'
          ? ultima.content.flatMap((p) => (p.type === 'text' ? [p.text] : [])).join(' ')
          : '';
      // Como a Groq fora do ar: o chat responde que está em pausa e mostra o formulário (RF62).
      if (/^A IA caiu$/i.test(frase.trim())) throw new Error('IA fora do ar no e2e');
      return { stream: ReadableStream.from(responder(frase.trim())) as ReadableStream<Parte> };
    },
  });
  return { nome: 'modelo-do-e2e', modelo };
}
