// Cartão de crédito e parcelas: em que mês cada compra pesa (RN08) e como o total se divide (RN09).
import type { Centavos } from './dinheiro';
import { type Data, type Mes, diaNoMes, diasNoMes, mesDe, somarMeses } from './datas';

export interface DiasDoCartao {
  dia_fechamento: number;
  dia_vencimento: number;
}

export interface Parcela {
  numero: number;
  mes: Mes;
  valor_centavos: Centavos;
}

function conferirDia(dia: number, nome: string): void {
  if (!Number.isInteger(dia) || dia < 1 || dia > 31) {
    throw new Error(`Dia de ${nome} inválido: ${dia}. Use um dia de 1 a 31.`);
  }
}

function conferirCartao(cartao: DiasDoCartao): void {
  conferirDia(cartao.dia_fechamento, 'fechamento');
  conferirDia(cartao.dia_vencimento, 'vencimento');
}

// Data fora do formato AAAA-MM-DD, ou dia que não existe no mês, é erro: nunca vira fatura errada calada.
function diaDaData(data: Data): number {
  const partes = /^\d{4}-\d{2}-(\d{2})$/.exec(data);
  const dia = Number(partes?.[1]);
  if (!partes || dia < 1 || dia > diasNoMes(mesDe(data))) {
    throw new Error(`Data inválida: "${data}". Use o formato AAAA-MM-DD.`);
  }
  return dia;
}

function conferirNumeroDeParcelas(n: number): void {
  if (!Number.isInteger(n) || n < 1) {
    throw new Error(`Número de parcelas inválido: ${n}. Use 1 ou mais.`);
  }
}

// RN08: o mês em que a compra pesa é o do vencimento da fatura dela.
// Compra antes do fechamento vai na fatura que fecha no mês da compra; no dia ou depois, na seguinte.
// Fechamento dia 31 em fevereiro vale o último dia do mês.
export function mesDaFatura(data: Data, cartao: DiasDoCartao): Mes {
  conferirCartao(cartao);
  const dia = diaDaData(data);
  const mesDaCompra = mesDe(data);
  const fechamento = Math.min(cartao.dia_fechamento, diasNoMes(mesDaCompra));
  const mesDoFechamento = dia < fechamento ? mesDaCompra : somarMeses(mesDaCompra, 1);
  // Vencimento depois do fechamento: paga no mesmo mês; senão, no mês seguinte.
  return cartao.dia_vencimento > cartao.dia_fechamento ? mesDoFechamento : somarMeses(mesDoFechamento, 1);
}

// RN08: o dia do vencimento, sem pular fim de semana (vencimento no sábado continua no mês dele).
export function vencimentoDaFatura(mesDaFatura: Mes, cartao: DiasDoCartao): Data {
  conferirCartao(cartao);
  return diaNoMes(mesDaFatura, cartao.dia_vencimento);
}

// RN09: os centavos que sobram da divisão vão na 1ª parcela (R$ 100 em 3x = 3334 + 3333 + 3333).
export function dividirParcelas(
  total: Centavos,
  n: number,
): { primeira_parcela_centavos: Centavos; valor_parcela_centavos: Centavos } {
  conferirNumeroDeParcelas(n);
  if (!Number.isSafeInteger(total) || total < 0) {
    throw new Error(`Total inválido: ${total}. Use centavos inteiros, zero ou mais.`);
  }
  const valor = Math.floor(total / n);
  return { primeira_parcela_centavos: valor + (total % n), valor_parcela_centavos: valor };
}

// RN09: cada parcela pesa no mês dela, uma por mês a partir do primeiro.
export function parcelasDe(c: {
  numero_parcelas: number;
  valor_parcela_centavos: Centavos;
  primeira_parcela_centavos: Centavos;
  primeiro_mes: Mes;
}): Parcela[] {
  conferirNumeroDeParcelas(c.numero_parcelas);
  return Array.from({ length: c.numero_parcelas }, (_, i) => ({
    numero: i + 1,
    mes: somarMeses(c.primeiro_mes, i),
    valor_centavos: i === 0 ? c.primeira_parcela_centavos : c.valor_parcela_centavos,
  }));
}
