// O "cabe?" enquanto a pessoa digita (RF22, RF23; docs/api.md, bloco 3). A conta é toda do servidor
// (packages/core): aqui só se espera a última tecla, se pergunta e se joga fora a resposta que ficou velha.
import type { Centavos, Mes, ResultadoCabe } from '@appfinanceiro/core';
import { useEffect, useState } from 'react';
import { ErroDaApi, pedir } from './api';
import type { ErroDoComando } from './comando';
import { useConectado } from './componentes/SemConexao';
import { mensagemDe } from './consultas';

/** O corpo do `POST /cabe`. Sem `mes`, vale o de hoje; com `cartao_id`, o da fatura, e o `mes` não vai junto. */
export interface PedidoCabe {
  numero_parcelas: number;
  valor_parcela_centavos: Centavos;
  primeira_parcela_centavos?: Centavos;
  mes?: Mes;
  cartao_id?: number;
  desejo_id?: number;
}

/** Com `cabe_com_guardado`, quanto usar dele ao todo (RN16); nas outras respostas, `null`. */
export type RespostaCabeApi = ResultadoCabe & { guardado_necessario_centavos: Centavos | null };

export const ESPERA_AO_DIGITAR_MS = 400;

export interface Cabe {
  resposta: RespostaCabeApi | null;
  /** Da primeira tecla até a resposta chegar, contando a espera. */
  calculando: boolean;
  erro: ErroDoComando | null;
}

/**
 * Pergunta "cabe?" 400 ms depois da última mudança do pedido (`null` enquanto falta algum campo). O que ele
 * devolve é sempre do pedido de agora: mudou o preço, a resposta do preço anterior some, e a que ainda estava a
 * caminho é descartada quando chega. Sem conexão não pergunta; quando a internet volta, pergunta sozinho.
 */
export function useCabe(pedido: PedidoCabe | null): Cabe {
  const conectado = useConectado();
  // Em texto, para um objeto novo com os mesmos valores não contar como outro pedido.
  const texto = pedido && JSON.stringify(pedido);
  const [ultima, setUltima] = useState<(Omit<Cabe, 'calculando'> & { texto: string }) | null>(null);

  useEffect(() => {
    if (texto === null || !conectado) return;
    let valendo = true;
    async function perguntar(corpo: string) {
      let resposta: RespostaCabeApi | null = null;
      let erro: ErroDoComando | null = null;
      try {
        resposta = await pedir<RespostaCabeApi>('POST', '/api/v1/cabe', JSON.parse(corpo));
      } catch (e) {
        erro = { mensagem: mensagemDe(e), campos: e instanceof ErroDaApi ? e.campos : {} };
      }
      if (valendo) setUltima({ texto: corpo, resposta, erro });
    }
    const espera = setTimeout(() => void perguntar(texto), ESPERA_AO_DIGITAR_MS);
    return () => {
      valendo = false;
      clearTimeout(espera);
    };
  }, [texto, conectado]);

  const atual = ultima?.texto === texto ? ultima : null;
  return {
    resposta: atual?.resposta ?? null,
    calculando: texto !== null && conectado && atual === null,
    erro: atual?.erro ?? null,
  };
}
