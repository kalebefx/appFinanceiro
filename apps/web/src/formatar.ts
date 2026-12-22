// Só formatação para a tela. Nenhuma conta aqui: os números vêm prontos do servidor (packages/core).
import { formatarReais, type Centavos, type Data, type Mes } from '@appfinanceiro/core';

/** "2026-12" → "Dezembro". */
export function nomeDoMes(mes: Mes): string {
  const nome = new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'UTC' }).format(
    new Date(`${mes}-01T12:00:00Z`),
  );
  return nome.charAt(0).toUpperCase() + nome.slice(1);
}

/** O valor sem o sinal, para frases que já dizem o lado: "Falta R$ 50", "−" na coluna das saídas. */
export function reaisSemSinal(c: Centavos): string {
  return formatarReais(Math.abs(c));
}

/** Um valor na coluna das saídas. Estorno maior que o gasto deixa o dia a dia negativo: aí ele soma. */
export function saida(c: Centavos): string {
  if (c === 0) return formatarReais(0);
  return `${c > 0 ? '−' : '+'} ${reaisSemSinal(c)}`;
}

/** "2026-12-15" → "15 de dezembro". */
export function diaEMes(data: Data): string {
  return new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
    new Date(`${data}T12:00:00Z`),
  );
}

/** "2026-12-15" → "15/12/2026". */
export function dataCurta(data: Data): string {
  const [ano, mes, dia] = data.split('-');
  return `${dia}/${mes}/${ano}`;
}

/** Um carimbo de hora (ISO) no horário de São Paulo: "15/12, 06:02". */
export function quando(carimbo: string): string {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'America/Sao_Paulo',
  }).format(new Date(carimbo));
}

/** "2027-02" → "fevereiro de 2027". */
export function mesPorExtenso(mes: Mes): string {
  return `${nomeDoMes(mes).toLowerCase()} de ${mes.slice(0, 4)}`;
}

/**
 * As parcelas que o servidor mandou, juntando as iguais em sequência: "R$ 33,34 + 2 × R$ 33,33".
 * Só agrupa para mostrar; os valores vêm prontos do servidor (RN09).
 */
export function resumoDasParcelas(parcelas: readonly { valor_centavos: Centavos }[]): string {
  const grupos: { vezes: number; valor: Centavos }[] = [];
  for (const p of parcelas) {
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo.valor === p.valor_centavos) ultimo.vezes++;
    else grupos.push({ vezes: 1, valor: p.valor_centavos });
  }
  return grupos
    .map((g) => (g.vezes === 1 ? formatarReais(g.valor) : `${g.vezes} × ${formatarReais(g.valor)}`))
    .join(' + ');
}

/** O dia de um carimbo de hora (ISO), no horário de São Paulo: "17/01/2027". */
export function diaDoCarimbo(carimbo: string): string {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'America/Sao_Paulo',
  }).format(new Date(carimbo));
}

/** O mês no meio da frase: "março", ou "março de 2027" quando não é o ano de hoje. */
export function mesNaFrase(mes: Mes, hoje: Data): string {
  return mes.slice(0, 4) === hoje.slice(0, 4) ? nomeDoMes(mes).toLowerCase() : mesPorExtenso(mes);
}

/** O mês como título ou no começo da linha: "Março", ou "Março de 2027" quando não é o ano de hoje. */
export function mesComoTitulo(mes: Mes, hoje: Data): string {
  const nome = mesNaFrase(mes, hoje);
  return nome.charAt(0).toUpperCase() + nome.slice(1);
}
