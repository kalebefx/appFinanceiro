import { expect, test } from 'vitest';
import type { Data, Mes } from '../datas';
import { calcularMeses, detalharMes } from './calcular';
import type { DadosSobra, LancamentoSobra, ValorAReceberSobra } from './tipos';

/** O exemplo da RN07: o João deve R$ 600 em 3x, de janeiro a março. */
const JOAO: ValorAReceberSobra = {
  id: 1,
  descricao: 'Som do João',
  numero_parcelas: 3,
  valor_parcela_centavos: 20000,
  primeira_parcela_centavos: 20000,
  primeiro_mes: '2027-01',
  conta_como_certo: false,
};

const entrou = (data: Data, valor_centavos: number, numero_parcela = 1): LancamentoSobra => ({
  id: valor_centavos + numero_parcela,
  sentido: 'entra',
  valor_centavos,
  data,
  mes_caixa: data.slice(0, 7),
  estado: 'interpretado',
  entrada_id: null,
  conta_fixa_id: null,
  cartao_id: null,
  compra_parcelada_id: null,
  numero_parcela,
  divida_id: null,
  desejo_id: null,
  conta_futura_id: null,
  valor_a_receber_id: 1,
  fatura_cartao_id: null,
  fatura_mes: null,
  motivo_fora: null,
  ocupa: null,
});

const dados = (
  lancamentos: LancamentoSobra[] = [],
  certo = false,
  hoje: Data = '2027-01-10',
): DadosSobra => ({
  hoje,
  entradas: [],
  contas_fixas: [],
  excecoes: [],
  lancamentos,
  ajustes: [],
  cartoes: [],
  compras_parceladas: [],
  dividas: [],
  contas_futuras: [],
  desejos: [],
  excluidos: [],
  reservas: [],
  guardado_inicial: null,
  valores_a_receber: [{ ...JOAO, conta_como_certo: certo }],
});

const livres = (d: DadosSobra) => calcularMeses(d, '2027-01', '2027-04').map((m) => m.livre_centavos);
const linhas = (d: DadosSobra, mes: Mes) =>
  detalharMes(d, mes)
    .linhas.filter((l) => l.tipo === 'a_receber')
    .map((l) => [l.descricao, l.previsto_centavos, l.real_centavos, l.estado]);

test('RN07 a parcela aparece no mês dela e não conta; quando o Pix cai, o livre sobe', () => {
  expect(livres(dados())).toEqual([0, 0, 0, 0]);
  expect(linhas(dados(), '2027-01')).toEqual([['Som do João (1/3)', 20000, null, 'a_receber']]);
  const pagou = dados([entrou('2027-01-08', 20000)]);
  expect(livres(pagou)).toEqual([20000, 0, 0, 0]);
  expect(linhas(pagou, '2027-01')).toEqual([['Som do João (1/3)', 20000, 20000, 'real']]);
});

test('RN07 pagou R$ 150 de R$ 200: contam os R$ 150, e R$ 50 continuam a receber', () => {
  const parte = dados([entrou('2027-01-08', 15000)]);
  expect(livres(parte)).toEqual([15000, 0, 0, 0]);
  expect(linhas(parte, '2027-01')).toEqual([
    ['Som do João (1/3)', 20000, 15000, 'real'],
    ['Som do João (1/3)', 5000, null, 'a_receber'],
  ]);
});

test('RN07 "conta como certo" conta desde já, e o que caiu não conta duas vezes', () => {
  expect(livres(dados([], true))).toEqual([20000, 20000, 20000, 0]);
  expect(livres(dados([entrou('2027-01-08', 15000)], true))).toEqual([20000, 20000, 20000, 0]);
  expect(linhas(dados([], true), '2027-02')).toEqual([['Som do João (2/3)', 20000, null, 'previsto']]);
});

test('RN07 no mês fechado, o que não veio aparece sem contar, mesmo o certo', () => {
  const fevereiro = dados([], true, '2027-02-10');
  expect(livres(fevereiro)).toEqual([0, 20000, 20000, 0]);
  expect(linhas(fevereiro, '2027-01')).toEqual([['Som do João (1/3)', 20000, null, 'a_receber']]);
});

test('RN07 a parcela de janeiro paga em fevereiro conta em fevereiro, quando o dinheiro entrou', () => {
  const atrasou = dados([entrou('2027-02-03', 20000)], false, '2027-02-10');
  expect(livres(atrasou)).toEqual([0, 20000, 0, 0]);
  expect(linhas(atrasou, '2027-01')).toEqual([]);
  expect(linhas(atrasou, '2027-02')).toEqual([
    ['Som do João (1/3)', 20000, 20000, 'real'],
    ['Som do João (2/3)', 20000, null, 'a_receber'],
  ]);
});
