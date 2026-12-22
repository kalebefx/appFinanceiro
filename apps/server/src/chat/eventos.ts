// O contrato do chat com a tela (docs/api.md, bloco 7): cada evento da resposta em fluxo e os cartões com o
// número oficial, montados pelo código. O `resultado_json` da mensagem da IA guarda os mesmos eventos.
import type { Centavos, Mes, ResumoMes } from '@appfinanceiro/core';
import type { LancamentoDaApi } from '../consultas/lancamentos';
import type { PedidoCabe, RespostaCabeApi } from '../sobra/cabe';

// O `guardado`, o `desfeita` e o `apagado` só vêm no histórico e na resposta repetida: são o estado de agora,
// calculado na leitura (`historico.ts`), e nunca ficam gravados.
export type EventoDoChat =
  | { tipo: 'texto'; texto: string }
  /** `guardado`: o desejo que saiu deste cartão "cabe?", se ainda vale; a operação é a do Desfazer. */
  | { tipo: 'cartao'; cartao: CartaoDoChat; guardado?: { operacao_id: number; mes: Mes } }
  | {
      tipo: 'pergunta';
      texto: string;
      opcoes: string[];
      apagar_lancamento_id?: number;
      apagado?: true;
    }
  | { tipo: 'operacao'; operacao_id: number; descricao: string; lancamento_id?: number; desfeita?: true }
  | { tipo: 'ia_pausada'; mensagem: string }
  | { tipo: 'erro'; mensagem: string }
  | { tipo: 'fim'; mensagem_id: number };

export type CartaoDoChat =
  | {
      tipo: 'cabe';
      descricao: string;
      pedido: PedidoCabe;
      /** O preço inteiro, com todas as parcelas: o "Guardar como desejo" manda este número, sem a tela somar. */
      total_centavos: Centavos;
      resultado: RespostaCabeApi;
    }
  | { tipo: 'meses'; meses: ResumoMes[] }
  | { tipo: 'lancamentos'; itens: LancamentoDaApi[]; ha_mais: boolean }
  | {
      tipo: 'somas';
      agrupar: 'categoria' | 'mes';
      grupos: { rotulo: string; total_centavos: Centavos }[];
    };

/** Quem recebe cada evento, na ordem. */
export type Emitir = (evento: EventoDoChat) => Promise<void>;
