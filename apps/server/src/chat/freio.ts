// O freio de uso do chat (docs/seguranca-e-operacao.md, bloco 5, item 4): 10 mensagens por minuto e 5 chamadas
// de ferramenta por resposta. O limite do dia fica em `ia/uso.ts`, porque a revisão divide a mesma conta.
import type { ToolSet } from 'ai';
import type { Banco } from '../db/abrir';
import { ErroApi } from '../erros';

export const MENSAGENS_POR_MINUTO = 10;
export const CHAMADAS_POR_RESPOSTA = 5;
const MINUTO_MS = 60_000;

// Na memória, por banco: parar o servidor zera, e o limite do dia continua valendo.
const passaram = new WeakMap<Banco, number[]>();

/**
 * Deixa passar até 10 mensagens em qualquer janela de 60 s. Só conta a que passou: insistir com o freio puxado não
 * empurra a volta para mais longe.
 */
export function passarNoFreio(db: Banco, agora: Date): boolean {
  const instante = agora.getTime();
  const recentes = (passaram.get(db) ?? []).filter((t) => instante - t < MINUTO_MS);
  const passa = recentes.length < MENSAGENS_POR_MINUTO;
  if (passa) recentes.push(instante);
  passaram.set(db, recentes);
  return passa;
}

/** O que aconteceu com as ferramentas numa resposta. */
export interface Rodada {
  chamadas: number;
  /** A IA pediu mais do que as 5 chamadas: a 6ª não rodou. */
  freio: boolean;
  /** Um erro nosso (não um dado recusado) dentro de uma ferramenta. */
  falha: { erro: unknown } | null;
}

/**
 * As ferramentas com o limite de chamadas e o tratamento do erro. O dado recusado (`ErroApi`) vai para o modelo com
 * o código e os campos, para ele corrigir ou perguntar; o erro nosso não vai, e encerra a resposta.
 */
export function comFreio(ferramentas: ToolSet, rodada: Rodada): ToolSet {
  return Object.fromEntries(
    Object.entries(ferramentas).map(([nome, ferramenta]) => {
      const executar = ferramenta.execute;
      if (!executar) throw new Error(`A ferramenta ${nome} não tem o que executar.`);
      const comLimite: typeof executar = async (entrada, opcoes) => {
        if (rodada.falha) throw new Error('A resposta já parou.');
        if (rodada.chamadas >= CHAMADAS_POR_RESPOSTA) {
          rodada.freio = true;
          throw new Error('Limite de chamadas desta resposta.');
        }
        rodada.chamadas++;
        try {
          return await executar(entrada, opcoes);
        } catch (erro) {
          if (erro instanceof ErroApi) throw new Error(JSON.stringify(erro.paraJson()), { cause: erro });
          rodada.falha = { erro };
          throw new Error('Erro interno.', { cause: erro });
        }
      };
      return [nome, { ...ferramenta, execute: comLimite }];
    }),
  );
}
