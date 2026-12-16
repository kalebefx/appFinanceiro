import type { Centavos } from '../dinheiro';
import type { Mes } from '../datas';
import { parcelasPrevistas } from './parcelas';
import type { DadosSobra, LancamentoSobra } from './tipos';

// RN10: as compras registradas numa fatura. Compra registrada é todo gasto interpretado do cartão com o mês
// de caixa da fatura, e a parcela prevista, ainda sem lançamento, de uma compra parcelada daquele cartão que
// cai nesse mês. A busca usa este total para achar de que cartão é um pagamento (Tarefa 7 da S02).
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

  return (
    lancadas.reduce((total, l) => total + l.valor_centavos, 0) +
    previstas.reduce((total, p) => total + p.parcela.valor_centavos, 0)
  );
}

// RN10: a parte do pagamento da fatura sem compra registrada = valor pago − compras daquela fatura,
// no mínimo zero. Não é gravada: cadastrar uma compra antiga refaz a conta sozinho (RF42).
// Pagamento sem o cartão ou o mês da fatura não tem compra registrada: o valor inteiro fica a conferir
// (a visão mais cuidadosa, decisão de 15/12/2026).
export function parteSemRegistro(pagamento: LancamentoSobra, dados: DadosSobra): Centavos {
  const { fatura_cartao_id: cartao, fatura_mes: mes } = pagamento;
  if (cartao === null || mes === null) return pagamento.valor_centavos;
  return Math.max(pagamento.valor_centavos - comprasDaFatura(cartao, mes, dados), 0);
}
