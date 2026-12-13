import { expect, test } from 'vitest';
import { calcularFolga, situacaoDoMes } from './folga';
import type { AjusteSobra } from './tipos';

const ajustePadrao: AjusteSobra = {
  desde_mes: '2026-01',
  dia_a_dia_centavos: 100000,
  folga_pct_centesimos: 500,
  folga_minima_centavos: 5000,
};

test('RN13 folga de R$ 150 com entradas de R$ 3.000', () =>
  expect(calcularFolga(300000, ajustePadrao)).toBe(15000));

test('RN13 entradas de R$ 800 usam a mínima de R$ 50', () =>
  expect(calcularFolga(80000, ajustePadrao)).toBe(5000));

test('RN13 sem entrada certa a folga é R$ 50', () => expect(calcularFolga(0, ajustePadrao)).toBe(5000));

test('RN13 a pessoa pode ajustar a folga', () =>
  expect(calcularFolga(300000, { ...ajustePadrao, folga_pct_centesimos: 1000 })).toBe(30000));

test('RN13 livre igual à folga é cabe', () => expect(situacaoDoMes(15000, 15000)).toBe('cabe'));

test('RN13 livre de R$ 200 com folga de R$ 150 é cabe', () =>
  expect(situacaoDoMes(20000, 15000)).toBe('cabe'));

test('RN13 livre entre 0 e a folga é apertado', () => {
  expect(situacaoDoMes(10000, 15000)).toBe('apertado');
  expect(situacaoDoMes(0, 15000)).toBe('apertado');
});

test('RN13 livre abaixo de zero é negativo', () => expect(situacaoDoMes(-5000, 15000)).toBe('negativo'));
