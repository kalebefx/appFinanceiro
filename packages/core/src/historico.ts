// O que o histórico ensina: o pagamento que se repete todo mês (RF64, RF67, RN25) e a média do dia a dia (RF63).
import { type Data, type Mes, diaNoMes, listaMeses, mesDe, somarMeses } from './datas';
import type { Centavos } from './dinheiro';

/** Um pagamento (ou um recebimento). A `chave` diz de quem é: o documento ou, sem ele, o nome no extrato. */
export interface Movimento {
  chave: string;
  data: Data;
  valor_centavos: Centavos;
}

export interface Repetido<T extends Movimento> {
  ultimo: T;
  /** O dia do mês em que ele costuma cair: o do penúltimo mês. */
  dia: number;
  /** O valor mais recente. */
  valor_centavos: Centavos;
  varia: boolean;
}

/** RN25: até 10% de diferença no valor e 3 dias na data. */
const TOLERANCIA = 10;
const DIAS = 3;

const diaDe = (data: Data) => Number(data.slice(8, 10));

/**
 * O que aparece uma vez em cada um dos 2 últimos meses dele, seguidos, com valor e dia parecidos (RN25). Só vale se o
 * último é do mês de hoje ou do anterior: o que parou há mais tempo não se repete mais.
 */
export function repetidos<T extends Movimento>(movimentos: readonly T[], hoje: Data): Repetido<T>[] {
  const porChave = new Map<string, T[]>();
  for (const m of movimentos) porChave.set(m.chave, [...(porChave.get(m.chave) ?? []), m]);

  const achados: Repetido<T>[] = [];
  for (const dele of porChave.values()) {
    const mes = dele.reduce((maior, m) => (mesDe(m.data) > maior ? mesDe(m.data) : maior), '');
    if (mes < somarMeses(mesDe(hoje), -1)) continue;
    const [ultimo, outro] = dele.filter((m) => mesDe(m.data) === mes);
    const [anterior, outroAnterior] = dele.filter((m) => mesDe(m.data) === somarMeses(mes, -1));
    if (!ultimo || outro || !anterior || outroAnterior) continue;
    const dia = diaDe(anterior.data);
    const longeNoDia = Math.abs(diaDe(ultimo.data) - diaDe(diaNoMes(mes, dia))) > DIAS;
    const diferenca = Math.abs(ultimo.valor_centavos - anterior.valor_centavos);
    if (longeNoDia || diferenca * TOLERANCIA > anterior.valor_centavos) continue;
    achados.push({ ultimo, dia, valor_centavos: ultimo.valor_centavos, varia: diferenca > 0 });
  }
  return achados;
}

/** Quem começou a ser acompanhado até o dia 5 tem o mês inteiro. */
const DIA_DE_MES_INTEIRO = 5;
const MESES_DA_MEDIA = 3;

/**
 * RF63: a média do dia a dia nos últimos 3 meses fechados, em reais inteiros. Com menos meses acompanhados, usa os que
 * há e diz quantos; sem nenhum inteiro, `null`: meio mês daria um valor baixo demais e um "cabe" falso.
 */
export function mediaDoDiaADia(
  gastoDoMes: (mes: Mes) => Centavos,
  acompanhadoDesde: Data,
  hoje: Data,
): { valor_centavos: Centavos; meses: number } | null {
  const comeco = mesDe(acompanhadoDesde);
  const primeiroInteiro = diaDe(acompanhadoDesde) <= DIA_DE_MES_INTEIRO ? comeco : somarMeses(comeco, 1);
  const meses = listaMeses(primeiroInteiro, somarMeses(mesDe(hoje), -1)).slice(-MESES_DA_MEDIA);
  if (meses.length === 0) return null;
  const soma = meses.reduce((total, m) => total + gastoDoMes(m), 0);
  return { valor_centavos: Math.round(soma / meses.length / 100) * 100, meses: meses.length };
}
