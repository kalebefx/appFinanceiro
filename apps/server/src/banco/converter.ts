// Da transação da Pluggy para o bruto (modelo de dados, bloco 5; RN27). O bruto guarda o que veio, como veio,
// menos o número do cartão e o da conta, que nunca são gravados (nem no `dados_json`).
import { dataLocal, type Data } from '@appfinanceiro/core';
import { mascararCartao } from '../texto';
import type { LancamentoPluggy } from './cliente';

// Os campos da Pluggy que trazem número de cartão ou de conta: `creditCardMetadata.cardNumber`,
// `paymentData.payer/receiver.accountNumber` e `branchNumber`, e `number`/`transferNumber` da conta.
const CAMPOS_COM_NUMERO = new Set([
  'cardNumber',
  'accountNumber',
  'branchNumber',
  'number',
  'transferNumber',
]);

/** Os campos de texto livre: alguns bancos escrevem o número do cartão ali. Id, documento e boleto ficam como vieram. */
const CAMPOS_DE_TEXTO = new Set(['description', 'descriptionRaw', 'name', 'businessName', 'reason']);

/** Uma cópia do objeto sem os números de cartão e de conta, em qualquer nível. */
export function semNumeros<T>(valor: T): T {
  if (Array.isArray(valor)) return valor.map((v: unknown) => semNumeros(v)) as T;
  if (valor !== null && typeof valor === 'object') {
    const limpo: Record<string, unknown> = {};
    for (const [chave, v] of Object.entries(valor)) {
      if (CAMPOS_COM_NUMERO.has(chave)) continue;
      limpo[chave] = typeof v === 'string' && CAMPOS_DE_TEXTO.has(chave) ? mascararCartao(v) : semNumeros(v);
    }
    return limpo as T;
  }
  return valor;
}

/** CPF ou CNPJ só com os dígitos; vazio vira `null`. */
export function soDigitosOuNulo(documento: string | null | undefined): string | null {
  const digitos = (documento ?? '').replace(/\D/g, '');
  return digitos === '' ? null : digitos;
}

/** As colunas do `lancamento_bruto` que vêm da Pluggy. A busca acrescenta a conta, a execução e o "visto em". */
export interface ColunasBruto {
  transacao_id_pluggy: string;
  data_hora_pluggy: string;
  /** Com sinal, como veio: saída negativa. */
  valor_centavos: number;
  descricao: string;
  documento_contraparte: string | null;
  nome_contraparte: string | null;
  categoria_pluggy: string | null;
  pendente: 0 | 1;
  dados_json: string;
}

export interface BrutoConvertido {
  /** O dia de São Paulo (RN27): 01h UTC de 01/02 ainda é 31/01. */
  data: Data;
  sentido: 'entra' | 'sai';
  /** Sempre positivo: o sentido diz se entra ou sai, como no `lancamento`. */
  valor_centavos: number;
  colunas: ColunasBruto;
}

export function paraBruto(l: LancamentoPluggy): BrutoConvertido {
  return {
    data: dataLocal(l.data_hora),
    sentido: l.valor_centavos < 0 ? 'sai' : 'entra',
    valor_centavos: Math.abs(l.valor_centavos),
    colunas: {
      transacao_id_pluggy: l.id,
      data_hora_pluggy: l.data_hora,
      valor_centavos: l.valor_centavos,
      descricao: mascararCartao(String(l.descricao ?? '')),
      documento_contraparte: soDigitosOuNulo(l.documento_contraparte),
      nome_contraparte: l.nome_contraparte === null ? null : mascararCartao(String(l.nome_contraparte)),
      categoria_pluggy: l.categoria,
      pendente: l.pendente ? 1 : 0,
      // De novo aqui: o falso, ou outro cliente, pode mandar o objeto sem limpar.
      dados_json: JSON.stringify(semNumeros(l.dados)),
    },
  };
}
