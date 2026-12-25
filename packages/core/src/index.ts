// A conta da sobra, o "cabe?" e o Guardado: funções puras, usadas no servidor e na tela.
// Cada número que a pessoa vê sai daqui (docs/superpowers/specs/2026-12-12-v01-design.md, seção 5.7).
export const NOME_DO_PRODUTO = 'appFinanceiro';

export { type Centavos, formatarReais, paraCentavos } from './dinheiro';
export {
  type Data,
  type Mes,
  dataLocal,
  diaNoMes,
  diasNoMes,
  hojeEmSaoPaulo,
  horaEmSaoPaulo,
  listaMeses,
  mesDe,
  somarMeses,
} from './datas';
export {
  type DiasDoCartao,
  type Parcela,
  dividirParcelas,
  mesDaFatura,
  parcelasDe,
  vencimentoDaFatura,
} from './cartao';

export type {
  AjusteSobra,
  CartaoSobra,
  CompraParceladaSobra,
  ContaFixaSobra,
  ContaFuturaSobra,
  DadosSobra,
  DesejoSobra,
  DetalheMes,
  DividaSobra,
  EntradaSobra,
  ExcecaoSobra,
  ExcluidoSobra,
  GuardadoInicialSobra,
  LancamentoSobra,
  LinhaMes,
  ReservaSobra,
  ResumoMes,
  Situacao,
  ValorAReceberSobra,
} from './sobra/tipos';
export { calcularFolga, situacaoDoMes } from './sobra/folga';
export { diaADia } from './sobra/dia-a-dia';
export { ehEstorno } from './sobra/estorno';
export { comprasDaFatura, parteSemRegistro } from './sobra/fatura';
export { calcularMeses, detalharMes, fixaAtiva } from './sobra/calcular';
export { aReceberDoMes, contasFuturasDoMes, desejosDoMes, dividasPrevistas } from './sobra/parcelas';
export { type Guardado, guardado } from './guardado';
export { type Movimento, type Repetido, mediaDoDiaADia, repetidos } from './historico';
export {
  type CompraPensada,
  type RespostaCabe,
  type ReservaNecessaria,
  type ResultadoCabe,
  type SituacaoDoDesejo,
  cabe,
  ondeCabe,
  situacaoDosDesejos,
} from './cabe';
