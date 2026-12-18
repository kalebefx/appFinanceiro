import type { Centavos } from '../dinheiro';
import type { Mes } from '../datas';
import { ehEstorno } from './estorno';
import { parcelasPrevistas } from './parcelas';
import type { DadosSobra, LancamentoSobra } from './tipos';

// RN10: as compras registradas numa fatura. Compra registrada é todo gasto interpretado do cartão com o mês
// de caixa da fatura, e a parcela prevista, ainda sem lançamento, de uma compra parcelada daquele cartão que
// cai nesse mês, menos os estornos do cartão nesse mês (RN08), no mínimo zero. A busca usa este total para
// achar de que cartão é um pagamento (Tarefa 7 da S02).
export function comprasDaFatura(cartao: number, mes: Mes, dados: DadosSobra): Centavos {
  const cartaoDaCompra = new Map(dados.compras_parceladas.map((c) => [c.id, c.cartao_id]));

  const lancadas = dados.lancamentos.filter(
    (l) =>
      l.estado === 'interpretado' &&
      l.sentido === 'sai' &&
      l.mes_caixa === mes &&
      // A parcela paga pelo banco pode vir sem o cartão no lançamento: vale o da compra.
      (l.cartao_id ?? (l.compra_parcelada_id !== null ? cartaoDaCompra.get(l.compra_parcelada_id) : null)) ===
        cartao,
  );
  const previstas = parcelasPrevistas(dados, mes).filter((p) => p.compra.cartao_id === cartao);
  const estornos = dados.lancamentos.filter(
    (l) => ehEstorno(l) && l.mes_caixa === mes && l.cartao_id === cartao,
  );

  const total =
    lancadas.reduce((soma, l) => soma + l.valor_centavos, 0) +
    previstas.reduce((soma, p) => soma + p.parcela.valor_centavos, 0) -
    estornos.reduce((soma, l) => soma + l.valor_centavos, 0);
  return Math.max(total, 0);
}

// RN10: a parte do pagamento da fatura sem compra registrada = valor pago − compras daquela fatura,
// no mínimo zero. Não é gravada: cadastrar uma compra antiga refaz a conta sozinho (RF42).
// Fatura paga em mais de uma vez: vale o total pago. Os pagamentos cobrem as compras na ordem (data, id), e
// cada um leva só o que passou delas, para a soma das partes ser max(total pago − compras, 0).
// Pagamento sem o cartão ou o mês da fatura não tem compra registrada: o valor inteiro fica a conferir
// (a visão mais cuidadosa, decisão de 15/12/2026).
export function parteSemRegistro(pagamento: LancamentoSobra, dados: DadosSobra): Centavos {
  const { fatura_cartao_id: cartao, fatura_mes: mes } = pagamento;
  if (cartao === null || mes === null) return pagamento.valor_centavos;
  const pagoAntes = dados.lancamentos
    .filter(
      (l) =>
        l.id !== pagamento.id &&
        l.estado === 'fora_da_conta' &&
        l.motivo_fora === 'fatura' &&
        l.sentido === 'sai' &&
        l.fatura_cartao_id === cartao &&
        l.fatura_mes === mes &&
        (l.data < pagamento.data || (l.data === pagamento.data && l.id < pagamento.id)),
    )
    .reduce((total, l) => total + l.valor_centavos, 0);
  const compras = comprasDaFatura(cartao, mes, dados);
  return Math.max(pagoAntes + pagamento.valor_centavos - compras, 0) - Math.max(pagoAntes - compras, 0);
}
