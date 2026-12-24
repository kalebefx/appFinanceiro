// O Meu Pluggy de mentira para os testes: nenhuma chamada sai do computador. As transações seguem o formato
// real da Pluggy (o objeto da `GET /v2/transactions`, visto no teste do Inter, docs/referencias/teste-pluggy.md),
// montadas à mão, sem nenhum dado real. O teste muda o `cenario` entre uma busca e outra: some uma transação,
// confirma um pendente, a Pluggy cai na conta X.
import type { Data } from '@appfinanceiro/core';
import {
  ErroPluggy,
  type ClientePluggy,
  type ContaPluggy,
  type ItemPluggy,
  type LancamentoPluggy,
} from '../src/banco/cliente';

export interface ItemDoFalso {
  item: ItemPluggy;
  contas: ContaPluggy[];
  /** CPF ou CNPJ do titular, só dígitos; `null` quando o banco não manda a identidade. */
  documento: string | null;
}

export interface CenarioPluggy {
  itens: Record<string, ItemDoFalso>;
  lancamentos: LancamentoPluggy[];
  /** A Pluggy inteira fora do ar (ou chave errada): tudo falha. */
  fora: boolean;
  /** Contas em que a leitura dos lançamentos falha (a Pluggy cai no meio da busca). */
  falharNaConta: Set<string>;
}

export interface PluggyFalso extends ClientePluggy {
  cenario: CenarioPluggy;
  /** Cada chamada feita, na ordem (ex.: `item:item-1`), para o teste conferir o que foi pedido. */
  chamadas: string[];
}

export function criarPluggyFalso(inicial: Partial<CenarioPluggy> = {}): PluggyFalso {
  const cenario: CenarioPluggy = {
    itens: {},
    lancamentos: [],
    fora: false,
    falharNaConta: new Set(),
    ...inicial,
  };
  const chamadas: string[] = [];

  function itemOuFalhar(itemId: string): ItemDoFalso {
    if (cenario.fora) throw new ErroPluggy('fora', 'Pluggy de mentira fora do ar.');
    const achado = cenario.itens[itemId];
    if (!achado) throw new ErroPluggy('nao_encontrado', 'Item não encontrado.');
    return achado;
  }

  return {
    cenario,
    chamadas,
    item(itemId) {
      chamadas.push(`item:${itemId}`);
      return Promise.resolve().then(() => ({ ...itemOuFalhar(itemId).item }));
    },
    contas(itemId) {
      chamadas.push(`contas:${itemId}`);
      return Promise.resolve().then(() => itemOuFalhar(itemId).contas.map((c) => ({ ...c })));
    },
    documentoDoTitular(itemId) {
      chamadas.push(`documento:${itemId}`);
      return Promise.resolve().then(() => itemOuFalhar(itemId).documento);
    },
    lancamentos(contaId: string, desde: Data) {
      chamadas.push(`lancamentos:${contaId}:${desde}`);
      return Promise.resolve().then(() => {
        if (cenario.fora || cenario.falharNaConta.has(contaId)) {
          throw new ErroPluggy('fora', 'Pluggy de mentira caiu no meio.');
        }
        // Como o `dateFrom` da Pluggy: pelo dia do carimbo.
        return cenario.lancamentos
          .filter((l) => l.conta_id === contaId && l.data_hora.slice(0, 10) >= desde)
          .map((l) => structuredClone(l));
      });
    },
    apagarItem(itemId) {
      chamadas.push(`apagar:${itemId}`);
      return Promise.resolve().then(() => {
        if (cenario.fora) throw new ErroPluggy('fora', 'Pluggy de mentira fora do ar.');
        const existia = itemId in cenario.itens;
        delete cenario.itens[itemId];
        return existia;
      });
    },
  };
}

// ---- Montadores, com valores de mentira ----

export function itemFalso(id: string, banco: string, extra: Partial<ItemPluggy> = {}): ItemPluggy {
  return {
    id,
    banco_nome: banco,
    status: 'UPDATED',
    ultima_atualizacao_em: '2026-12-14T09:00:00.000Z',
    autorizacao_vence_em: '2027-12-12T00:00:00.000Z',
    ...extra,
  };
}

export function contaFalsa(id: string, extra: Partial<ContaPluggy> = {}): ContaPluggy {
  return {
    id,
    tipo: 'conta',
    nome: 'Conta Corrente',
    saldo_centavos: 150000,
    dia_fechamento: null,
    dia_vencimento: null,
    ...extra,
  };
}

export interface TransacaoFalsa {
  id: string;
  conta_id: string;
  data_hora: string;
  /** Com sinal: saída negativa. */
  valor_centavos: number;
  descricao?: string;
  documento?: string | null;
  nome?: string | null;
  categoria?: string | null;
  pendente?: boolean;
  /** Compra no cartão: o `creditCardMetadata` vem preenchido, com o número do cartão. */
  cartao?: { parcela?: { numero: number; total: number }; fatura_vencimento?: string };
}

/**
 * Uma transação no formato da Pluggy. O `dados` traz, de propósito, o número do cartão e o da conta
 * (de mentira), como a Pluggy manda: é o que o conversor tem de apagar.
 */
export function transacaoFalsa(t: TransacaoFalsa): LancamentoPluggy {
  const sai = t.valor_centavos < 0;
  const documento = t.documento === undefined ? '12345678000190' : t.documento;
  const nome = t.nome === undefined ? null : t.nome;
  const descricao = t.descricao ?? 'Compra de mentira';
  const participante = {
    ...(documento
      ? { documentNumber: { type: documento.length > 11 ? 'CNPJ' : 'CPF', value: documento } }
      : {}),
    ...(nome ? { name: nome } : {}),
    accountNumber: '00000-0',
    branchNumber: '0000',
    routingNumber: '000',
  };
  const creditCardMetadata = t.cartao
    ? {
        ...(t.cartao.parcela
          ? { installmentNumber: t.cartao.parcela.numero, totalInstallments: t.cartao.parcela.total }
          : {}),
        cardNumber: '0000',
        billId: 'fatura-de-mentira',
        ...(t.cartao.fatura_vencimento ? { billForecastDate: t.cartao.fatura_vencimento } : {}),
      }
    : null;
  const dados: Record<string, unknown> = {
    id: t.id,
    accountId: t.conta_id,
    date: t.data_hora,
    description: descricao,
    descriptionRaw: descricao.toUpperCase(),
    type: sai ? 'DEBIT' : 'CREDIT',
    amount: t.valor_centavos / 100,
    amountInAccountCurrency: null,
    balance: 0,
    currencyCode: 'BRL',
    category: t.categoria ?? null,
    categoryId: null,
    status: t.pendente ? 'PENDING' : 'POSTED',
    operationType: t.cartao ? null : 'PIX',
    paymentData: t.cartao
      ? null
      : { [sai ? 'receiver' : 'payer']: participante, paymentMethod: 'PIX', boletoMetadata: null },
    creditCardMetadata,
    merchant: null,
  };
  return {
    id: t.id,
    conta_id: t.conta_id,
    data_hora: t.data_hora,
    valor_centavos: t.valor_centavos,
    descricao,
    documento_contraparte: t.cartao ? null : documento,
    nome_contraparte: nome,
    categoria: t.categoria ?? null,
    pendente: t.pendente ?? false,
    parcela: t.cartao?.parcela ?? null,
    fatura_vencimento: t.cartao?.fatura_vencimento ?? null,
    dados,
  };
}
