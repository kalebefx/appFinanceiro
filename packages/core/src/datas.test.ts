import { expect, test } from 'vitest';
import {
  dataLocal,
  diaNoMes,
  diasNoMes,
  hojeEmSaoPaulo,
  horaEmSaoPaulo,
  listaMeses,
  mesDe,
  somarMeses,
} from './datas';

test('RN27 compra às 22h de 31/01 em SP fica em janeiro', () =>
  expect(dataLocal('2026-02-01T01:00:00Z')).toBe('2026-01-31'));

test('RN27 data sem horário fica como veio', () =>
  expect(dataLocal('2026-02-01T00:00:00.000Z')).toBe('2026-02-01'));

test('RN27 data só com o dia fica como veio', () => expect(dataLocal('2026-02-01')).toBe('2026-02-01'));

test('hoje em SP na virada do dia', () =>
  expect(hojeEmSaoPaulo(new Date('2026-02-01T01:00:00Z'))).toBe('2026-01-31'));

test('mês de uma data', () => expect(mesDe('2026-01-31')).toBe('2026-01'));

test('dias no mês, com ano bissexto', () => {
  expect(diasNoMes('2026-01')).toBe(31);
  expect(diasNoMes('2026-04')).toBe(30);
  expect(diasNoMes('2027-02')).toBe(28);
  expect(diasNoMes('2028-02')).toBe(29);
});

test('dia 31 em fevereiro vira o último dia', () => {
  expect(diaNoMes('2027-02', 31)).toBe('2027-02-28');
  expect(diaNoMes('2028-02', 31)).toBe('2028-02-29');
  expect(diaNoMes('2026-04', 30)).toBe('2026-04-30');
  expect(diaNoMes('2026-04', 5)).toBe('2026-04-05');
});

test('meses atravessam o ano', () => {
  expect(somarMeses('2026-12', 1)).toBe('2027-01');
  expect(somarMeses('2027-01', -1)).toBe('2026-12');
  expect(listaMeses('2026-11', '2027-02')).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
});

test('lista de um mês só e lista invertida', () => {
  expect(listaMeses('2026-12', '2026-12')).toEqual(['2026-12']);
  expect(listaMeses('2027-01', '2026-12')).toEqual([]);
});

test('RN27 meia-noite UTC com +00:00 também fica como veio', () =>
  expect(dataLocal('2026-02-01T00:00:00+00:00')).toBe('2026-02-01'));

test('mês fora de 01 a 12 lança erro', () => {
  expect(() => diasNoMes('2026-13')).toThrow();
  expect(() => diaNoMes('2026-00', 5)).toThrow();
});

test('horaEmSaoPaulo usa o horário de São Paulo, com 24 horas', () => {
  expect(horaEmSaoPaulo(new Date('2026-12-15T06:00:00Z'))).toBe('03:00');
  expect(horaEmSaoPaulo(new Date('2026-02-01T01:05:00Z'))).toBe('22:05');
  expect(horaEmSaoPaulo(new Date('2026-12-15T03:00:00Z'))).toBe('00:00');
});
