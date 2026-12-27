// As mudanças de desejos e dívidas (RF18, RF20, RF22–RF25; docs/api.md, blocos 4 e 5). Cada gancho é um
// `useComando` com as rotas dele e as leituras que ele deixa velhas: serve direto no `Formulario`, e as
// funções devolvem a resposta (com a operação do Desfazer) ou `null`, com o erro em `erro`.
import type { Centavos, Data, Mes } from '@appfinanceiro/core';
import { useComando, type Leitura, type RespostaDeMudanca } from './comando';
import type { CompraParcelada, Desejo, Divida, Lancamento, ValorAReceber } from './leituras';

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

/** "Comprei". O `cartao_id` vem junto com a forma `cartao`, e só com ela. */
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

/** O que se paga ou se recebe em parcelas, com a leitura de cada um. O parcelado é só o carnê. */
export type TipoDeParcela = 'divida' | 'compra_parcelada' | 'valor_a_receber';
const LEITURA_DO_TIPO: Record<TipoDeParcela, Leitura> = {
  divida: 'dividas',
  compra_parcelada: 'compras-parceladas',
  valor_a_receber: 'valores-a-receber',
};

/** A baixa de uma parcela. Relê a revisão: ligar um lançamento responde a pergunta aberta dele. */
export function useBaixaDeParcela(tipo: TipoDeParcela) {
  const comando = useComando([LEITURA_DO_TIPO[tipo], 'mes', 'lancamentos', 'revisao']);
  const darBaixa = (corpo: object) =>
    comando.executar<RespostaDeMudanca<Lancamento>>('POST', '/api/v1/baixas', { tipo, ...corpo });
  return {
    ...comando,
    /** "Paguei esta parcela": cria o lançamento. */
    pagarParcela: (id: number, pagamento: PagamentoDeParcela = {}) => darBaixa({ id, ...pagamento }),
    /** "É parcela de…": liga o lançamento que já existe, com o valor, a data e a forma dele. */
    ligarLancamento: (id: number, lancamentoId: number, numeroParcela?: number) =>
      darBaixa({
        id,
        lancamento_id: lancamentoId,
        ...(numeroParcela === undefined ? {} : { numero_parcela: numeroParcela }),
      }),
  };
}

export type DadosAReceber = DadosDaDivida & { conta_como_certo?: 0 | 1; documento?: string | null };

export type NovoAReceber = DadosAReceber & Valor;

export type EdicaoAReceber = Partial<
  DadosAReceber & { total_centavos: Centavos; valor_parcela_centavos: Centavos }
>;

/** Valores a receber (RF52): `pessoa` é quem deve. */
export function useMudarAReceber() {
  const comando = useComando(['valores-a-receber', 'mes']);
  return {
    ...comando,
    cadastrar: (valor: NovoAReceber) =>
      comando.executar<RespostaDeMudanca<ValorAReceber>>('POST', '/api/v1/valores-a-receber', valor),
    editar: (id: number, campos: EdicaoAReceber) =>
      comando.executar<RespostaDeMudanca<ValorAReceber>>('PATCH', `/api/v1/valores-a-receber/${id}`, campos),
    excluir: (id: number) =>
      comando.executar<RespostaDeMudanca<ValorAReceber | null>>('DELETE', `/api/v1/valores-a-receber/${id}`),
  };
}
