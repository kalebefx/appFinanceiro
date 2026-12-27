import { type Parcela, parcelasDe } from '../cartao';
import { type Mes, mesDe } from '../datas';
import type { Centavos } from '../dinheiro';
import type {
  CompraParceladaSobra,
  ContaFuturaSobra,
  DadosSobra,
  DesejoSobra,
  DividaSobra,
  ValorAReceberSobra,
} from './tipos';

export interface ParcelaPrevista {
  compra: CompraParceladaSobra;
  parcela: Parcela;
}

// As parcelas que já têm lançamento ligado, em mês nenhum: "id:numero" da compra ou da dívida.
function pagas(dados: DadosSobra, ligacao: 'compra_parcelada_id' | 'divida_id'): Set<string> {
  return new Set(
    dados.lancamentos
      .filter((l) => l.estado === 'interpretado' && l[ligacao] !== null)
      .map((l) => `${l[ligacao]}:${l.numero_parcela}`),
  );
}

// RN09: as parcelas que caem no mês e ainda não têm lançamento ligado, em mês nenhum.
// A que já tem lançamento conta pelo real, no mês de caixa dele (RN06), e não aqui.
export function parcelasPrevistas(dados: DadosSobra, mes: Mes): ParcelaPrevista[] {
  const jaPagas = pagas(dados, 'compra_parcelada_id');
  const previstas: ParcelaPrevista[] = [];
  for (const compra of dados.compras_parceladas) {
    for (const parcela of parcelasDe(compra)) {
      if (parcela.mes === mes && !jaPagas.has(`${compra.id}:${parcela.numero}`)) {
        previstas.push({ compra, parcela });
      }
    }
  }
  return previstas;
}

// RN11: as parcelas de dívida do mês, com as mesmas regras da parcela de compra (RN09).
export function dividasPrevistas(dados: DadosSobra, mes: Mes): { divida: DividaSobra; parcela: Parcela }[] {
  const jaPagas = pagas(dados, 'divida_id');
  const previstas: { divida: DividaSobra; parcela: Parcela }[] = [];
  for (const divida of dados.dividas) {
    for (const parcela of parcelasDe(divida)) {
      if (parcela.mes === mes && !jaPagas.has(`${divida.id}:${parcela.numero}`)) {
        previstas.push({ divida, parcela });
      }
    }
  }
  return previstas;
}

// RN07: o que ainda falta receber das parcelas do mês. Quem pagou só uma parte deixa o resto a receber.
export function aReceberDoMes(
  dados: DadosSobra,
  mes: Mes,
): { valor: ValorAReceberSobra; parcela: Parcela; falta_centavos: Centavos }[] {
  const recebido = new Map<string, Centavos>();
  for (const l of dados.lancamentos) {
    if (l.estado !== 'interpretado' || l.valor_a_receber_id === null) continue;
    const chave = `${l.valor_a_receber_id}:${l.numero_parcela}`;
    recebido.set(chave, (recebido.get(chave) ?? 0) + l.valor_centavos);
  }
  return dados.valores_a_receber.flatMap((valor) =>
    parcelasDe(valor)
      .filter((p) => p.mes === mes)
      .map((parcela) => ({
        valor,
        parcela,
        falta_centavos: parcela.valor_centavos - (recebido.get(`${valor.id}:${parcela.numero}`) ?? 0),
      }))
      .filter((r) => r.falta_centavos > 0),
  );
}

// RN12: as contas futuras em aberto que pesam no mês. A vencida e não paga passa para o mês de hoje, até a pessoa
// pagar ou excluir: presa no mês fechado, ela sumiria da conta sem ninguém ver.
export function contasFuturasDoMes(dados: DadosSobra, mes: Mes): ContaFuturaSobra[] {
  const mesDeHoje = mesDe(dados.hoje);
  const pagas = new Set(
    dados.lancamentos.filter((l) => l.estado === 'interpretado').map((l) => l.conta_futura_id),
  );
  return dados.contas_futuras.filter((c) => {
    const doVencimento = mesDe(c.vencimento);
    return !pagas.has(c.id) && (doVencimento < mesDeHoje ? mesDeHoje : doVencimento) === mes;
  });
}

// RF23: o desejo planejado pesa uma parcela por mês a partir do mês dele. Se esse mês já passou sem
// compra, o desejo sai da conta, com as parcelas seguintes, e a tela pede outro mês (decisão 3 da S03).
// O que já tem lançamento ligado conta pelo real, no mês de caixa dele, e não aqui (RN04).
export function desejosDoMes(dados: DadosSobra, mes: Mes): { desejo: DesejoSobra; parcela: Parcela }[] {
  const mesDeHoje = mesDe(dados.hoje);
  const comprados = new Set(
    dados.lancamentos.filter((l) => l.estado === 'interpretado').map((l) => l.desejo_id),
  );
  const doMes: { desejo: DesejoSobra; parcela: Parcela }[] = [];
  for (const desejo of dados.desejos) {
    if (desejo.mes < mesDeHoje || comprados.has(desejo.id)) continue;
    for (const parcela of parcelasDe({ ...desejo, primeiro_mes: desejo.mes })) {
      if (parcela.mes === mes) doMes.push({ desejo, parcela });
    }
  }
  return doMes;
}
