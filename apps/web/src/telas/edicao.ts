// Para os formulários que corrigem algo que já existe: o valor no campo e só o que mudou no PATCH (docs/api.md).
import { formatarReais, type Centavos } from '@appfinanceiro/core';

/** "3.000" ou "33,33", para começar o campo de valor. */
export const noCampo = (centavos: Centavos) => formatarReais(centavos).replace('R$ ', '');

/** Os campos com valor diferente do que está gravado. */
export function soOQueMudou<T extends object>(antes: T, dados: Partial<T>): Partial<T> {
  return Object.fromEntries(
    Object.entries(dados).filter(([campo, valor]) => antes[campo as keyof T] !== valor),
  ) as Partial<T>;
}
