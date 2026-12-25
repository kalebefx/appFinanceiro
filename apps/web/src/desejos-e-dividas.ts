// As mudanças de desejos e dívidas (RF18, RF20, RF22–RF25; docs/api.md, blocos 4 e 5). Cada gancho é um
// `useComando` com as rotas dele e as leituras que ele deixa velhas: serve direto no `Formulario`, e as
// funções devolvem a resposta (com a operação do Desfazer) ou `null`, com o erro em `erro`.
import type { Centavos, Data, Mes } from '@appfinanceiro/core';
import { useComando, type RespostaDeMudanca } from './comando';
import type { CompraParcelada, Desejo, Divida, Lancamento } from './leituras';

/** O valor como a pessoa fala: o total ou a parcela. As parcelas quem calcula é o servidor (RN09). */
type Valor = { total_centavos: Centavos } | { valor_parcela_centavos: Centavos };

/** Sem `numero_parcelas`, à vista. O `mes` é de hoje em diante. */
export type NovoDesejo = {
  descricao: string;
  mes: Mes;
  numero_parcelas?: number;
  /** Guardado por um cartão do chat: a mensagem e a posição dele nela. O mesmo cartão não guarda duas vezes. */
  cartao?: { mensagem_id: number; posicao: number };
  /** O valor do Guardado que a pessoa viu e confirmou (RN16): reserva junto, com um Desfazer só. */
  usar_guardado_centavos?: Centavos;
} & Valor;

interface DadosDaDivida {
  /** A quem deve. */
  pessoa: string;
  descricao: string;
  motivo?: string | null;
  numero_parcelas: number;
  primeiro_mes: Mes;
}

export type NovaDivida = DadosDaDivida & Valor;

/** Só os campos que mudam. Mudar o `numero_parcelas` pede o total ou a parcela junto. */
export type EdicaoDaDivida = Partial<
  DadosDaDivida & { total_centavos: Centavos; valor_parcela_centavos: Centavos }
>;

export type FormaPagamento = 'pix' | 'debito' | 'cartao' | 'dinheiro' | 'outro';

/** "Comprei". Desejo parcelado, por enquanto, só com `cartao`; o `cartao_id` vem junto com ele, e só com ele. */
export interface CompraDoDesejo {
  data: Data;
  forma_pagamento: FormaPagamento;
  cartao_id?: number;
  /** O total que saiu de verdade; sem ele, o do desejo. */
  valor_centavos?: Centavos;
}

/** À vista vem o `lancamento`; parcelado, a `compra_parcelada` (sem a lista de parcelas). */
export interface DesejoComprado extends RespostaDeMudanca<Desejo> {
  lancamento: Lancamento | null;
  compra_parcelada: Omit<CompraParcelada, 'parcelas'> | null;
}

/** Guardar, "Mudar de mês", usar o Guardado e "Desistir". */
export function useMudarDesejos() {
  const comando = useComando(['desejos', 'mes', 'mensagens']);
  return {
    ...comando,
    guardar: (desejo: NovoDesejo) =>
      comando.executar<RespostaDeMudanca<Desejo>>('POST', '/api/v1/desejos', desejo),
    mudarDeMes: (id: number, mes: Mes) =>
      comando.executar<RespostaDeMudanca<Desejo>>('PATCH', `/api/v1/desejos/${id}`, { mes }),
    usarGuardado: (id: number, valor_centavos: Centavos) =>
      comando.executar<RespostaDeMudanca<Desejo>>('POST', `/api/v1/desejos/${id}/usar-guardado`, {
        valor_centavos,
      }),
    desistir: (id: number) =>
      comando.executar<RespostaDeMudanca<Desejo>>('POST', `/api/v1/desejos/${id}/desistir`),
  };
}

/** "Comprei": o desejo vira gasto, à vista ou parcelado, numa operação só. */
export function useComprarDesejo() {
  const comando = useComando(['desejos', 'mes', 'lancamentos', 'compras-parceladas']);
  return {
    ...comando,
    comprar: (id: number, compra: CompraDoDesejo) =>
      comando.executar<DesejoComprado>('POST', `/api/v1/desejos/${id}/comprar`, compra),
  };
}

export function useMudarDividas() {
  const comando = useComando(['dividas', 'mes']);
  return {
    ...comando,
    cadastrar: (divida: NovaDivida) =>
      comando.executar<RespostaDeMudanca<Divida>>('POST', '/api/v1/dividas', divida),
    editar: (id: number, campos: EdicaoDaDivida) =>
      comando.executar<RespostaDeMudanca<Divida>>('PATCH', `/api/v1/dividas/${id}`, campos),
    /** O `item` vem `null` quando a dívida não tinha parcela paga e foi apagada de vez. */
    excluir: (id: number) =>
      comando.executar<RespostaDeMudanca<Divida | null>>('DELETE', `/api/v1/dividas/${id}`),
  };
}

/** O que a pessoa pode dizer do pagamento. Sem `numero_parcela`, vale a primeira parcela em aberto. */
export interface PagamentoDeParcela {
  numero_parcela?: number;
  data?: Data;
  valor_centavos?: Centavos;
  forma_pagamento?: FormaPagamento;
  cartao_id?: number;
}

/** A baixa de uma parcela de dívida. Relê a revisão: ligar um lançamento responde a pergunta aberta dele. */
export function useBaixaDeDivida() {
  const comando = useComando(['dividas', 'mes', 'lancamentos', 'revisao']);
  const darBaixa = (corpo: object) =>
    comando.executar<RespostaDeMudanca<Lancamento>>('POST', '/api/v1/baixas', { tipo: 'divida', ...corpo });
  return {
    ...comando,
    /** "Paguei esta parcela": cria o lançamento. */
    pagarParcela: (dividaId: number, pagamento: PagamentoDeParcela = {}) =>
      darBaixa({ id: dividaId, ...pagamento }),
    /** "É parcela de uma dívida": liga o lançamento que já existe, com o valor, a data e a forma dele. */
    ligarLancamento: (dividaId: number, lancamentoId: number, numeroParcela?: number) =>
      darBaixa({
        id: dividaId,
        lancamento_id: lancamentoId,
        ...(numeroParcela === undefined ? {} : { numero_parcela: numeroParcela }),
      }),
  };
}
