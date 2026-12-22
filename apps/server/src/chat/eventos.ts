// O contrato do chat com a tela (docs/api.md, bloco 7): cada evento da resposta em fluxo e os cartões com o
// número oficial, montados pelo código. O `resultado_json` da mensagem da IA guarda os mesmos eventos.
import type { Centavos, ResumoMes } from '@appfinanceiro/core';
import type { LancamentoDaApi } from '../consultas/lancamentos';
import type { PedidoCabe, RespostaCabeApi } from '../sobra/cabe';

export type EventoDoChat =
  | { tipo: 'texto'; texto: string }
  | { tipo: 'cartao'; cartao: CartaoDoChat }
  | { tipo: 'pergunta'; texto: string; opcoes: string[]; apagar_lancamento_id?: number }
  | { tipo: 'operacao'; operacao_id: number; descricao: string; lancamento_id?: number }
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
