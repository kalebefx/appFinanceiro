import { expect, test } from 'vitest';
import { formatarReais, paraCentavos } from './dinheiro';

test('RN01 R$ 19,90 vira 1990', () => expect(paraCentavos('19,90')).toBe(1990));

test('RN01 10 + 20 centavos é 30', () => expect(paraCentavos('0,10') + paraCentavos('0,20')).toBe(30));

test('RN01 aceita R$, milhar e valor sem centavos', () => {
  expect(paraCentavos('R$ 1.433,33')).toBe(143333);
  expect(paraCentavos('40')).toBe(4000);
  expect(paraCentavos('0,5')).toBe(50);
});

test('RN01 texto inválido lança erro', () => {
  expect(() => paraCentavos('')).toThrow();
  expect(() => paraCentavos('abc')).toThrow();
  expect(() => paraCentavos('19,999')).toThrow();
  expect(() => paraCentavos('1.2,00')).toThrow();
});

test('formata sem ,00 e com milhar', () => {
  expect(formatarReais(42000)).toBe('R$ 420');
  expect(formatarReais(143333)).toBe('R$ 1.433,33');
  expect(formatarReais(-5000)).toBe('−R$ 50');
});

test('formata centavos menores que um real', () => {
  expect(formatarReais(5)).toBe('R$ 0,05');
  expect(formatarReais(0)).toBe('R$ 0');
  expect(formatarReais(123456789)).toBe('R$ 1.234.567,89');
});

test('RN01 aceita espaço antes do R$', () => expect(paraCentavos(' R$ 19,90')).toBe(1990));

test('RN01 valor que não é inteiro não é formatado', () => expect(() => formatarReais(1990.5)).toThrow());
