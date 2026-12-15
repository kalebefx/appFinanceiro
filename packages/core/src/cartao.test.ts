import { describe, expect, test } from 'vitest';
import { dividirParcelas, mesDaFatura, parcelasDe, vencimentoDaFatura } from './cartao';

const FECHA_25_VENCE_5 = { dia_fechamento: 25, dia_vencimento: 5 };

describe('RN08 · em que fatura cai a compra no cartão', () => {
  test('RN08 compra em 24/01, fecha 25 e vence 5, pesa em fevereiro', () =>
    expect(mesDaFatura('2027-01-24', FECHA_25_VENCE_5)).toBe('2027-02'));

  test('RN08 compra no dia do fechamento vai para a fatura seguinte', () =>
    expect(mesDaFatura('2027-01-25', FECHA_25_VENCE_5)).toBe('2027-03'));

  test('RN08 compra depois do fechamento também vai para a fatura seguinte', () =>
    expect(mesDaFatura('2027-01-26', FECHA_25_VENCE_5)).toBe('2027-03'));

  test('RN08 compra em 25/01 é paga em 05/03', () =>
    expect(vencimentoDaFatura(mesDaFatura('2027-01-25', FECHA_25_VENCE_5), FECHA_25_VENCE_5)).toBe(
      '2027-03-05',
    ));

  test('RN08 fecha 3 e vence 10 paga no mesmo mês', () =>
    expect(mesDaFatura('2027-01-02', { dia_fechamento: 3, dia_vencimento: 10 })).toBe('2027-01'));

  test('RN08 fechamento dia 31 em fevereiro vale o último dia', () =>
    expect(mesDaFatura('2027-02-28', { dia_fechamento: 31, dia_vencimento: 10 })).toBe('2027-04'));

  test('RN08 fechamento dia 31 em fevereiro: compra antes do último dia fica na fatura aberta', () =>
    expect(mesDaFatura('2027-02-27', { dia_fechamento: 31, dia_vencimento: 10 })).toBe('2027-03'));

  test('RN08 compra em dezembro atravessa o ano', () => {
    expect(mesDaFatura('2026-12-24', FECHA_25_VENCE_5)).toBe('2027-01');
    expect(mesDaFatura('2026-12-26', FECHA_25_VENCE_5)).toBe('2027-02');
  });

  test('RN08 vencimento no sábado 31/01, pago em 02/02, continua pesando em janeiro', () => {
    const cartao = { dia_fechamento: 20, dia_vencimento: 31 };
    expect(mesDaFatura('2026-01-10', cartao)).toBe('2026-01');
    expect(vencimentoDaFatura('2026-01', cartao)).toBe('2026-01-31');
  });

  test('RN08 vencimento dia 31 em fevereiro vale o último dia', () =>
    expect(vencimentoDaFatura('2027-02', { dia_fechamento: 20, dia_vencimento: 31 })).toBe('2027-02-28'));

  test('RN08 dia de fechamento ou vencimento fora de 1 a 31 é erro', () => {
    expect(() => mesDaFatura('2027-01-10', { dia_fechamento: 0, dia_vencimento: 5 })).toThrow();
    expect(() => mesDaFatura('2027-01-10', { dia_fechamento: 25, dia_vencimento: 32 })).toThrow();
    expect(() => vencimentoDaFatura('2027-01', { dia_fechamento: 25, dia_vencimento: 5.5 })).toThrow();
  });
});

test('RN08 data fora do formato ou dia que não existe é erro', () => {
  expect(() => mesDaFatura('2027-01', FECHA_25_VENCE_5)).toThrow();
  expect(() => mesDaFatura('2027-1-05', FECHA_25_VENCE_5)).toThrow();
  expect(() => mesDaFatura('2027-02-30', FECHA_25_VENCE_5)).toThrow();
  expect(() => mesDaFatura('2027-13-01', FECHA_25_VENCE_5)).toThrow();
});

describe('RN09 · parcelas', () => {
  test('RN09 R$ 100 em 3x é 3334 + 3333 + 3333', () =>
    expect(dividirParcelas(10000, 3)).toEqual({
      primeira_parcela_centavos: 3334,
      valor_parcela_centavos: 3333,
    }));

  test('RN09 total que divide certinho tem parcelas iguais', () =>
    expect(dividirParcelas(30000, 3)).toEqual({
      primeira_parcela_centavos: 10000,
      valor_parcela_centavos: 10000,
    }));

  test('RN09 compra à vista é uma parcela só', () =>
    expect(dividirParcelas(1990, 1)).toEqual({
      primeira_parcela_centavos: 1990,
      valor_parcela_centavos: 1990,
    }));

  test('RN09 parcelas do fone comprado em 10/01 caem de fevereiro a abril', () => {
    const { primeira_parcela_centavos, valor_parcela_centavos } = dividirParcelas(10000, 3);
    const primeiro_mes = mesDaFatura('2027-01-10', FECHA_25_VENCE_5);
    expect(
      parcelasDe({ numero_parcelas: 3, valor_parcela_centavos, primeira_parcela_centavos, primeiro_mes }),
    ).toEqual([
      { numero: 1, mes: '2027-02', valor_centavos: 3334 },
      { numero: 2, mes: '2027-03', valor_centavos: 3333 },
      { numero: 3, mes: '2027-04', valor_centavos: 3333 },
    ]);
  });

  test('RN09 parcelas atravessam o ano', () =>
    expect(
      parcelasDe({
        numero_parcelas: 2,
        valor_parcela_centavos: 5000,
        primeira_parcela_centavos: 5000,
        primeiro_mes: '2026-12',
      }).map((p) => p.mes),
    ).toEqual(['2026-12', '2027-01']));

  test('RN09 número de parcelas ou total inválido é erro', () => {
    expect(() => dividirParcelas(10000, 0)).toThrow();
    expect(() => dividirParcelas(10000, 2.5)).toThrow();
    expect(() => dividirParcelas(-100, 2)).toThrow();
    expect(() => dividirParcelas(100.5, 2)).toThrow();
    expect(() =>
      parcelasDe({
        numero_parcelas: 0,
        valor_parcela_centavos: 100,
        primeira_parcela_centavos: 100,
        primeiro_mes: '2027-01',
      }),
    ).toThrow();
  });
});
