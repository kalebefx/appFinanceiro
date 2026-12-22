import { expect, test } from 'vitest';
import { lerValor } from './Formulario';

test.each([
  ['19,90', 1990],
  ['19.90', 1990],
  ['10.5', 1050],
  ['1.000', 100000],
  ['1 000', 100000],
  ['1.234,56', 123456],
  ['5,', 500],
  [',50', 50],
  ['R$ 30', 3000],
])('RN01 %s vira %i centavos', (texto, centavos) => {
  const campos = {};
  expect(lerValor(texto, campos)).toBe(centavos);
  expect(campos).toEqual({});
});

test.each([
  ['', 'Digite o valor.'],
  ['0', 'O valor precisa ser maior que zero.'],
  ['12,345', 'Use o formato 19,90.'],
  ['-5', 'Use o formato 19,90.'],
  ['99999999999999999999', 'Esse valor é grande demais.'],
])('%j não vira valor: %s', (texto, mensagem) => {
  const campos: Record<string, string> = {};
  expect(lerValor(texto, campos)).toBeNull();
  expect(campos).toEqual({ valor_centavos: mensagem });
});
