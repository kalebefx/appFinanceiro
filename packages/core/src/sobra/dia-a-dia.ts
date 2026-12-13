import type { Centavos } from '../dinheiro';
import { type Data, type Mes, diasNoMes, mesDe } from '../datas';

// RN04: o dia a dia vale o maior entre o reservado e "o já gasto + o ritmo normal dos dias que faltam".
// Ritmo normal = reservado ÷ dias do mês. Mês futuro: o reservado. Mês passado: só o que foi gasto.
export function diaADia(reservado: Centavos, gasto: Centavos, mes: Mes, hoje: Data): Centavos {
  const mesDeHoje = mesDe(hoje);
  if (mes > mesDeHoje) return reservado;
  if (mes < mesDeHoje) return gasto;

  const dias = diasNoMes(mes);
  const diasQueFaltam = dias - Number(hoje.slice(8, 10));
  return Math.max(reservado, gasto + Math.round((reservado * diasQueFaltam) / dias));
}
