// Contas de dia da esteira, com datas AAAA-MM-DD (sem hora, sem fuso).
import { diaNoMes, mesDe, somarMeses, type Data } from '@appfinanceiro/core';

const UM_DIA = 24 * 60 * 60 * 1000;

function emMs(d: Data): number {
  return Date.parse(`${d}T00:00:00Z`);
}

export function somarDias(d: Data, n: number): Data {
  return new Date(emMs(d) + n * UM_DIA).toISOString().slice(0, 10);
}

/** Quantos dias de `de` até `ate` (negativo se `ate` vem antes). */
export function diasEntre(de: Data, ate: Data): number {
  return Math.round((emMs(ate) - emMs(de)) / UM_DIA);
}

export const menorData = (a: Data, b: Data): Data => (a < b ? a : b);
export const maiorData = (a: Data, b: Data): Data => (a > b ? a : b);

/**
 * O primeiro dia da fatura aberta: o último fechamento até hoje. A compra no dia do fechamento já vai para a
 * fatura seguinte (RN08, `mesDaFatura`), então a fatura aberta começa no próprio dia do fechamento.
 */
export function inicioDaFaturaAberta(hoje: Data, diaFechamento: number): Data {
  const fechamentoDesteMes = diaNoMes(mesDe(hoje), diaFechamento);
  return fechamentoDesteMes <= hoje
    ? fechamentoDesteMes
    : diaNoMes(somarMeses(mesDe(hoje), -1), diaFechamento);
}
