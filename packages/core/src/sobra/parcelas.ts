import { type Parcela, parcelasDe } from '../cartao';
import type { Mes } from '../datas';
import type { CompraParceladaSobra, DadosSobra } from './tipos';

export interface ParcelaPrevista {
  compra: CompraParceladaSobra;
  parcela: Parcela;
}

// RN09: as parcelas que caem no mês e ainda não têm lançamento ligado, em mês nenhum.
// A que já tem lançamento conta pelo real, no mês de caixa dele (RN06), e não aqui.
export function parcelasPrevistas(dados: DadosSobra, mes: Mes): ParcelaPrevista[] {
  const pagas = new Set(
    dados.lancamentos
      .filter((l) => l.estado === 'interpretado' && l.compra_parcelada_id !== null)
      .map((l) => `${l.compra_parcelada_id}:${l.numero_parcela}`),
  );
  const previstas: ParcelaPrevista[] = [];
  for (const compra of dados.compras_parceladas) {
    for (const parcela of parcelasDe(compra)) {
      if (parcela.mes === mes && !pagas.has(`${compra.id}:${parcela.numero}`)) {
        previstas.push({ compra, parcela });
      }
    }
  }
  return previstas;
}
