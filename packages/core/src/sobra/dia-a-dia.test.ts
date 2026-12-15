import { expect, test } from 'vitest';
import { diaADia } from './dia-a-dia';

test('RN04 dia 10 com gasto de 200 vale o reservado', () =>
  expect(diaADia(100000, 20000, '2026-11', '2026-11-10')).toBe(100000));

test('RN04 dia 20 com gasto de 1.100 vale 1.433', () =>
  expect(diaADia(100000, 110000, '2026-11', '2026-11-20')).toBe(143333));

test('RN04 mês futuro vale o reservado', () =>
  expect(diaADia(100000, 0, '2026-12', '2026-11-20')).toBe(100000));

test('RN04 mês futuro com gasto anotado soma o gasto ao reservado (faltam todos os dias)', () =>
  expect(diaADia(100000, 30000, '2026-12', '2026-11-20')).toBe(130000));

test('RN04 mês passado vale o que foi gasto', () =>
  expect(diaADia(100000, 120000, '2026-10', '2026-11-20')).toBe(120000));

test('RN04 mês passado com gasto menor que o reservado vale o gasto', () =>
  expect(diaADia(100000, 80000, '2026-10', '2026-11-20')).toBe(80000));
