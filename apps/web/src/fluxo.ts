// O fluxo do chat (RF26; docs/api.md, bloco 7): manda a mensagem e lê a resposta em SSE, evento por evento.
// O `EventSource` do navegador só faz GET e não leva a Chave-Comando, por isso a leitura é daqui.
import type { Centavos, Mes, ResumoMes } from '@appfinanceiro/core';
import { ErroDaApi, MENSAGEM_SEM_CONEXAO, lerErro } from './api';
import type { PedidoCabe, RespostaCabeApi } from './cabe';
import type { Lancamento } from './leituras';

export type CartaoDoChat =
  | {
      tipo: 'cabe';
      descricao: string;
      pedido: PedidoCabe;
      /** O preço inteiro. Os cartões guardados antes de 22/12/2026 não têm. */
      total_centavos?: Centavos;
      resultado: RespostaCabeApi;
    }
  | { tipo: 'meses'; meses: ResumoMes[] }
  | { tipo: 'lancamentos'; itens: Lancamento[]; ha_mais: boolean }
  | { tipo: 'somas'; agrupar: 'categoria' | 'mes'; grupos: { rotulo: string; total_centavos: Centavos }[] };

/** O desejo que um cartão "cabe" já virou, e o mês em que ele está. */
export interface DesejoGuardado {
  operacao_id: number;
  mes: Mes;
}

/** O contrato com o servidor (plano da S03, Tarefa 8). O `data` de cada evento SSE é um destes, em JSON. */
export type EventoDoChat =
  | { tipo: 'texto'; texto: string }
  /** `guardado`, `apagado` e `desfeita` só vêm no histórico: como a resposta está agora. */
  | { tipo: 'cartao'; cartao: CartaoDoChat; guardado?: DesejoGuardado }
  | {
      tipo: 'pergunta';
      texto: string;
      opcoes: string[];
      apagar_lancamento_id?: number;
      apagado?: boolean;
    }
  | { tipo: 'operacao'; operacao_id: number; descricao: string; lancamento_id?: number; desfeita?: boolean }
  | { tipo: 'ia_pausada'; mensagem: string }
  | { tipo: 'erro'; mensagem: string }
  | { tipo: 'fim'; mensagem_id: number };

const RESPOSTA_PELA_METADE = 'A resposta parou no meio. Tente de novo.';

/**
 * Manda a mensagem e chama `aoEvento` a cada evento. Um evento partido entre dois pedaços da rede é remontado.
 *
 * Termina no `fim`, ou calada quando `sinal` cancela. O resto é `ErroDaApi`: a resposta de erro do servidor,
 * `SEM_CONEXAO` quando a rede não deixou mandar ou o fluxo parou sem o `fim`, ou a mensagem do evento `erro`,
 * quando foi ele que encerrou o fluxo (o evento também chega no `aoEvento`: mostre um só).
 * "Tentar de novo" manda a MESMA chave: o servidor não lança em dobro (RN28) e repete os eventos desde o começo,
 * então a tela joga fora os que já mostrou. Não reenvia sozinha, como o
 * `pedir` faz: o servidor pode ainda estar respondendo, e a mesma chave daria `CONFLITO`.
 */
export async function mandarMensagem(
  texto: string,
  chave: string,
  aoEvento: (e: EventoDoChat) => void,
  sinal: AbortSignal,
): Promise<void> {
  let resposta: Response;
  try {
    resposta = await fetch('/api/v1/mensagens', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Chave-Comando': chave },
      credentials: 'same-origin',
      body: JSON.stringify({ texto }),
      signal: sinal,
    });
  } catch {
    if (sinal.aborted) return;
    throw new ErroDaApi('SEM_CONEXAO', MENSAGEM_SEM_CONEXAO);
  }
  if (!resposta.ok) {
    const erro = await lerErro(resposta);
    if (sinal.aborted) return;
    throw erro;
  }

  const leitor = resposta.body?.getReader();
  // Com `stream`, o decodificador guarda o byte que sobrou de um acento partido entre dois pedaços.
  const decodificador = new TextDecoder();
  const separar = criarSeparador();
  let ultimo: EventoDoChat | null = null;
  try {
    while (leitor) {
      // A rede que cai no meio da leitura acaba igual ao fluxo que fecha sem o `fim`.
      const pedaco = await leitor.read().catch(() => null);
      if (sinal.aborted) return;
      if (pedaco === null || pedaco.done) break;
      for (const dado of separar(decodificador.decode(pedaco.value, { stream: true }))) {
        const evento = lerEvento(dado);
        aoEvento(evento);
        ultimo = evento;
        if (evento.tipo === 'fim' || sinal.aborted) return;
      }
    }
  } finally {
    void leitor?.cancel().catch(() => undefined);
  }
  if (ultimo?.tipo === 'erro') throw new ErroDaApi('ERRO_INTERNO', ultimo.mensagem);
  throw new ErroDaApi('SEM_CONEXAO', RESPOSTA_PELA_METADE);
}

/**
 * Junta os pedaços e devolve o `data` de cada evento completo (formato SSE: linhas terminadas em `\n`, `\r\n`
 * ou `\r`, e uma linha em branco fecha o evento). Comentário, `event`, `id` e evento sem dado não contam.
 */
function criarSeparador(): (pedaco: string) => string[] {
  let resto = '';
  let dados: string[] = [];
  let acabouEmCR = false;
  return (pedaco) => {
    // Só bytes de um caractere pela metade: nada novo para ler ainda.
    if (pedaco === '') return [];
    // O `\n` que começa este pedaço é a outra metade do `\r\n` do anterior, não uma linha em branco.
    const novo = acabouEmCR && pedaco.startsWith('\n') ? pedaco.slice(1) : pedaco;
    acabouEmCR = pedaco.endsWith('\r');
    const linhas = (resto + novo).split(/\r\n|\n|\r/);
    resto = linhas.pop() ?? '';

    const prontos: string[] = [];
    for (const linha of linhas) {
      if (linha === '') {
        const dado = dados.join('\n');
        if (dado !== '') prontos.push(dado);
        dados = [];
      } else if (linha.startsWith('data:')) {
        dados.push(linha.slice('data:'.length).replace(/^ /, ''));
      }
    }
    return prontos;
  };
}

function lerEvento(dado: string): EventoDoChat {
  try {
    const evento = JSON.parse(dado) as { tipo?: unknown } | null;
    if (typeof evento?.tipo === 'string') return evento as EventoDoChat;
  } catch {
    // cai no erro abaixo
  }
  throw new ErroDaApi('ERRO_INTERNO', 'A resposta chegou com defeito. Tente de novo.');
}
