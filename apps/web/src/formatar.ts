// Só formatação para a tela. Nenhuma conta aqui: os números vêm prontos do servidor (packages/core).
import { formatarReais, type Centavos, type Mes } from '@appfinanceiro/core';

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
