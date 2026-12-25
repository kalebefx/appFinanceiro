import { expect, test } from 'vitest';
import { mediaDoDiaADia, repetidos, type Movimento } from './historico';

const pix = (data: string, valor_centavos = 9000, chave = 'ACADEMIA'): Movimento => ({
  chave,
  data,
  valor_centavos,
});
const achados = (movimentos: Movimento[], hoje = '2027-02-20') =>
  repetidos(movimentos, hoje).map((r) => [r.ultimo.chave, r.dia, r.valor_centavos, r.varia]);

test('RN25 o Pix de R$ 90 dia 8 de janeiro e dia 9 de fevereiro se repete, todo dia 8', () => {
  expect(achados([pix('2027-02-09'), pix('2027-01-08')])).toEqual([['ACADEMIA', 8, 9000, false]]);
});

test('RN25 até 10% no valor e 3 dias na data; além disso, não é o mesmo pagamento', () => {
  expect(achados([pix('2027-01-08'), pix('2027-02-11', 9900)])).toEqual([['ACADEMIA', 8, 9900, true]]);
  expect(achados([pix('2027-01-08'), pix('2027-02-08', 9901)])).toEqual([]);
  expect(achados([pix('2027-01-08'), pix('2027-02-12')])).toEqual([]);
});

test('RN25 o mercado de toda semana aparece várias vezes no mês: não é conta fixa', () => {
  const semanas = ['2027-01-02', '2027-01-09', '2027-01-16', '2027-02-06'];
  expect(achados(semanas.map((d) => pix(d, 20000, 'MERCADO')))).toEqual([]);
});

test('RN25 precisa de 2 meses seguidos, e do último ainda perto de hoje', () => {
  expect(achados([pix('2026-12-08'), pix('2027-02-08')])).toEqual([]);
  expect(achados([pix('2027-02-08')])).toEqual([]);
  // Parou em dezembro: em fevereiro já não se repete; em janeiro, ainda.
  const ateDezembro = [pix('2026-11-08'), pix('2026-12-08')];
  expect(achados(ateDezembro)).toEqual([]);
  expect(achados(ateDezembro, '2027-01-05')).toHaveLength(1);
});

test('RN25 o dia 31 cai no último dia de fevereiro', () => {
  expect(achados([pix('2027-01-31'), pix('2027-02-28')], '2027-03-01')).toEqual([
    ['ACADEMIA', 31, 9000, false],
  ]);
});

test('RF63 a média é dos 3 últimos meses fechados, em reais inteiros', () => {
  const gastos: Record<string, number> = { '2026-10': 999999, '2026-11': 100000, '2026-12': 130000 };
  gastos['2027-01'] = 120050;
  gastos['2027-02'] = 500000; // aberto: fica fora
  expect(mediaDoDiaADia((m) => gastos[m] ?? 0, '2026-01-01', '2027-02-20')).toEqual({
    valor_centavos: 116700,
    meses: 3,
  });
});

test('RF63 com menos de 3 meses usa o que há; o mês que começou pela metade não conta', () => {
  const gasto = () => 100000;
  expect(mediaDoDiaADia(gasto, '2026-12-05', '2027-02-20')).toEqual({ valor_centavos: 100000, meses: 2 });
  expect(mediaDoDiaADia(gasto, '2026-12-06', '2027-02-20')).toEqual({ valor_centavos: 100000, meses: 1 });
  expect(mediaDoDiaADia(gasto, '2027-01-20', '2027-02-20')).toBeNull();
});
