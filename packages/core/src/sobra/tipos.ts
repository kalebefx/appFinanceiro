// Os dados que a conta da sobra recebe e o que ela devolve.
// Nada aqui é gravado: o resumo e o detalhe do mês são recalculados a cada pedido.
import type { Centavos } from '../dinheiro';
import type { Data, Mes } from '../datas';

export interface EntradaSobra {
  id: number;
  nome: string;
  valor_centavos: Centavos;
  certeza: 'certa' | 'incerta';
  recorrente: boolean;
  dia_inicio: number;
  dia_fim: number;
  mes: Mes | null;
}

export interface ContaFixaSobra {
  id: number;
  nome: string;
  valor_centavos: Centavos;
  dia_vencimento: number;
  status: { status: 'ativa' | 'pausada'; desde_mes: Mes }[];
}

export interface ExcecaoSobra {
  entrada_id: number;
  mes: Mes;
  tipo: 'nao_vai_vir' | 'data_nova';
  data_nova: Data | null;
}

export interface CartaoSobra {
  id: number;
  apelido: string;
  dia_fechamento: number;
  dia_vencimento: number;
}

export interface CompraParceladaSobra {
  id: number;
  descricao: string;
  cartao_id: number | null;
  numero_parcelas: number;
  valor_parcela_centavos: Centavos;
  primeira_parcela_centavos: Centavos;
  primeiro_mes: Mes;
}

// RN11: a parcela de cada mês sai da sobra até acabar, como uma compra parcelada sem cartão.
export interface DividaSobra {
  id: number;
  descricao: string;
  numero_parcelas: number;
  valor_parcela_centavos: Centavos;
  primeira_parcela_centavos: Centavos;
  primeiro_mes: Mes;
}

/** RN07: o que alguém deve à pessoa. Só conta quando entra, a não ser que ela marque "conta como certo". */
export interface ValorAReceberSobra {
  id: number;
  descricao: string;
  numero_parcelas: number;
  valor_parcela_centavos: Centavos;
  primeira_parcela_centavos: Centavos;
  primeiro_mes: Mes;
  conta_como_certo: boolean;
}

/** RN12: gasto único com data (IPVA, matrícula). Pesa no mês do vencimento até ser paga. */
export interface ContaFuturaSobra {
  id: number;
  descricao: string;
  valor_centavos: Centavos;
  vencimento: Data;
}

/** RN18: a parte do Guardado separada para cobrir um mês. Quando ele fecha, deixa de contar. */
export interface ReservaSobra {
  id: number;
  mes: Mes;
  valor_centavos: Centavos;
  desejo_id: number | null;
}

/** RN17: quanto havia guardado no começo do `mes_inicio`. */
export interface GuardadoInicialSobra {
  valor_centavos: Centavos;
  mes_inicio: Mes;
}

/** Só os desejos ainda planejados: o comprado já é lançamento ou compra parcelada. */
export interface DesejoSobra {
  id: number;
  descricao: string;
  numero_parcelas: number;
  valor_parcela_centavos: Centavos;
  primeira_parcela_centavos: Centavos;
  // O mês escolhido; no parcelado, o da 1ª parcela.
  mes: Mes;
}

export interface LancamentoSobra {
  id: number;
  sentido: 'entra' | 'sai';
  valor_centavos: Centavos;
  data: Data;
  // Compra no cartão: o mês da fatura (RN08), já gravado assim pelo servidor.
  mes_caixa: Mes;
  estado: 'interpretado' | 'fora_da_conta' | 'juntado' | 'sumiu';
  entrada_id: number | null;
  conta_fixa_id: number | null;
  cartao_id: number | null;
  // A parcela de uma compra parcelada que este lançamento pagou (RN09).
  compra_parcelada_id: number | null;
  numero_parcela: number | null;
  // A parcela de uma dívida que este lançamento pagou (RN11), com o numero_parcela.
  divida_id: number | null;
  // O desejo comprado à vista (RN04): conta em desejos, nunca no dia a dia.
  desejo_id: number | null;
  // A conta futura que este lançamento pagou (RN12): conta no mês em que o dinheiro saiu.
  conta_futura_id: number | null;
  // A parcela de um valor a receber que este dinheiro pagou, inteira ou em parte (RN07), com o numero_parcela.
  valor_a_receber_id: number | null;
  // Pagamento de fatura (RN10): o cartão e o mês da fatura, que é o mes_caixa das compras dela.
  fatura_cartao_id: number | null;
  fatura_mes: Mes | null;
  motivo_fora: 'transferencia' | 'fatura' | 'pessoa' | null;
  // RN03: a previsão parecida que ele ocupa enquanto a pergunta de ligação não tem resposta.
  ocupa: { tipo: 'entrada' | 'conta_fixa'; id: number } | null;
}

export interface AjusteSobra {
  desde_mes: Mes;
  dia_a_dia_centavos: Centavos;
  folga_pct_centesimos: number;
  folga_minima_centavos: Centavos;
}

/** O cadastro excluído: só dá nome ao que já caiu ou já foi pago nele (RN03). */
export interface ExcluidoSobra {
  tipo: 'entrada' | 'conta_fixa' | 'conta_futura' | 'compra_parcelada' | 'divida' | 'valor_a_receber';
  id: number;
  nome: string;
  valor_centavos: Centavos;
  /** Só no que se paga ou recebe em parcelas. */
  numero_parcelas?: number | null;
}

export interface DadosSobra {
  hoje: Data;
  entradas: EntradaSobra[];
  contas_fixas: ContaFixaSobra[];
  excecoes: ExcecaoSobra[];
  lancamentos: LancamentoSobra[];
  ajustes: AjusteSobra[];
  cartoes: CartaoSobra[];
  compras_parceladas: CompraParceladaSobra[];
  dividas: DividaSobra[];
  contas_futuras: ContaFuturaSobra[];
  desejos: DesejoSobra[];
  excluidos: ExcluidoSobra[];
  reservas: ReservaSobra[];
  valores_a_receber: ValorAReceberSobra[];
  guardado_inicial: GuardadoInicialSobra | null;
}

export type Situacao = 'cabe' | 'apertado' | 'negativo';

export interface ResumoMes {
  mes: Mes;
  entradas_certas_centavos: Centavos;
  fixas_centavos: Centavos;
  parcelas_centavos: Centavos;
  futuras_centavos: Centavos;
  dia_a_dia_centavos: Centavos;
  desejos_centavos: Centavos;
  buraco_anterior_centavos: Centavos;
  /** O que veio do Guardado para cobrir este mês (RN18). Zero no mês fechado. */
  guardado_centavos: Centavos;
  livre_centavos: Centavos;
  folga_centavos: Centavos;
  situacao: Situacao;
}

export interface LinhaMes {
  tipo:
    | 'entrada'
    | 'conta_fixa'
    | 'parcela'
    | 'divida'
    | 'conta_futura'
    | 'a_receber'
    | 'desejo'
    | 'guardado'
    | 'fatura_sem_registro'
    | 'dia_a_dia';
  descricao: string;
  previsto_centavos: Centavos;
  real_centavos: Centavos | null;
  estado: 'previsto' | 'real' | 'atrasado' | 'a_receber' | 'incerto' | 'a_conferir';
  // A entrada, a conta fixa, a compra parcelada, a dívida, a conta futura, o desejo ou a reserva do Guardado da linha; na fatura sem registro, o pagamento.
  // `null` no dia a dia, nas outras entradas e no cadastro excluído: não há cadastro para abrir.
  ligado_a: number | null;
}

export interface DetalheMes extends ResumoMes {
  linhas: LinhaMes[];
}
