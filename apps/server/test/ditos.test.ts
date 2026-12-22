// O valor que a IA quer gravar tem de estar no que a pessoa escreveu (RNF03; docs/agente.md, item 3): a leitura dos
// números de uma frase, em algarismo e por extenso.
import { describe, expect, test } from 'vitest';
import { lerDitos, nomeFoiDito, valorFoiDito } from '../src/chat/ditos';

const reais = (texto: string) => [...lerDitos([texto]).valores].map((v) => v / 100).sort((a, b) => a - b);

describe('RNF03 os valores de uma frase', () => {
  test.each<[string, number[]]>([
    ['gastei 30 no mercado', [30]],
    ['foi 30,50', [30.5]],
    ['foi 30.50', [30.5]],
    ['foi 30,5', [30.5]],
    ['R$ 30', [30]],
    ['R$\u00a030', [30]],
    ['r$30,00', [30]],
    ['rs30', [30]],
    ['30 reais', [30]],
    ['30reais', [30]],
    ['tv de 1.000', [1000]],
    ['tv de 1.234,56', [1234.56]],
    ['ganhei 1.000.000', [1000000]],
    ['tv de 2 mil', [2000]],
    ['tv de 2k', [2000]],
    ['tv de 1,5 mil', [1500]],
    ['tv de 2 mil e 500', [2500]],
    ['tv de 2 mil e quinhentos', [2500]],
    ['50 centavos', [0.5]],
    ['30 reais e 50 centavos', [0.5, 30, 30.5]],
    ['30 reais e 50', [30, 30.5, 50]],
    ['trinta', [30]],
    ['trinta reais', [30]],
    ['vinte e cinco', [25]],
    ['cento e vinte', [120]],
    ['cento e trinta e dois', [132]],
    ['cem reais', [100]],
    ['mil', [1000]],
    ['mil e duzentos', [1200]],
    ['dois mil e quinhentos', [2500]],
    ['três mil quatrocentos e vinte', [3420]],
    ['duzentos e cinquenta mil', [250000]],
    ['um milhão', [1000000]],
    ['um milhão e meio de coisas', [1000000]],
    ['trinta e cinco e cinquenta', [35, 35.5, 50]],
    ['doze e noventa', [12, 12.9, 90]],
    ['TRINTA E DOIS', [32]],
    ['ontem foram 12 de ônibus e 25 no lanche, no pix', [12, 25]],
    ['12 de ônibus, 25 no lanche e 8,90 no café', [8.9, 12, 25]],
    ['foi 62, não 26', [26, 62]],
    ['dia 10, 25 no lanche', [25]],
    ['１２３ no mercado', [123]],
  ])('%s', (texto, valores) => {
    expect(reais(texto)).toEqual(valores);
  });

  test.each([
    'oi',
    'apaga o lanche de ontem',
    'como fica março?',
    'foi no dia 10',
    'foi em 10/12/2026',
    'foi em 2026-12-10',
    'um PS5 e um café',
    'em 3x, em 10 vezes ou em 12 parcelas',
    'às 20h',
    'quanto é 10%?',
  ])('sem valor: %s', (texto) => {
    expect(reais(texto)).toEqual([]);
  });

  test('os textos se somam, e os valores não se misturam entre um e outro', () => {
    const ditos = lerDitos(['gastei trinta e', 'cinquenta']);
    expect([...ditos.valores]).toEqual([3000, 5000]);
  });
});

describe('RN09 o valor que sai da conta das parcelas', () => {
  test('"3x de 50" vale a parcela e o total', () => {
    const ditos = lerDitos(['comprei um fone de 3x de 50']);
    expect(valorFoiDito(ditos, 5000, 3)).toBe(true);
    expect(valorFoiDito(ditos, 15000, 3)).toBe(true);
    expect(valorFoiDito(ditos, 15000)).toBe(false);
    expect(valorFoiDito(ditos, 10000, 2)).toBe(false); // ninguém falou em 2
  });

  test('"100 em três vezes" vale o total e a parcela, com o arredondamento', () => {
    const ditos = lerDitos(['fone de 100 em três vezes']);
    for (const v of [10000, 3333, 3334]) expect(valorFoiDito(ditos, v, 3)).toBe(true);
    for (const v of [3300, 3400, 999900]) expect(valorFoiDito(ditos, v, 3)).toBe(false);
  });
});

test('o nome novo tem uma palavra que a pessoa escreveu', () => {
  const ditos = lerDitos(['muda o mercado para Feira do Zé']);
  expect(nomeFoiDito(ditos, 'Feira')).toBe(true);
  expect(nomeFoiDito(ditos, 'feira do ze')).toBe(true);
  expect(nomeFoiDito(ditos, 'Transferência')).toBe(false);
  expect(nomeFoiDito(ditos, 'do')).toBe(false);
});
