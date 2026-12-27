import { describe, expect, test } from 'vitest';
import { cabe, ondeCabe, situacaoDosDesejos } from './cabe';
import { somarMeses, type Data, type Mes } from './datas';
import { guardado } from './guardado';
import { calcularMeses, detalharMes } from './sobra/calcular';
import type { DadosSobra, LancamentoSobra } from './sobra/tipos';

let proximo = 1;
function lancamento(sentido: 'entra' | 'sai', data: Data, valor_centavos: number): LancamentoSobra {
  return {
    id: proximo++,
    sentido,
    valor_centavos,
    data,
    mes_caixa: data.slice(0, 7),
    estado: 'interpretado',
    entrada_id: null,
    conta_fixa_id: null,
    cartao_id: null,
    compra_parcelada_id: null,
    numero_parcela: null,
    divida_id: null,
    desejo_id: null,
    conta_futura_id: null,
    valor_a_receber_id: null,
    fatura_cartao_id: null,
    fatura_mes: null,
    motivo_fora: null,
    ocupa: null,
  };
}

/** O livre previsto de cada mês, do mês de hoje em diante; o último vale até o fim. */
function dados(hoje: Data, livres: number[], mais: Partial<DadosSobra> = {}): DadosSobra {
  return {
    hoje,
    entradas: [
      {
        id: 1,
        nome: 'Salário',
        valor_centavos: 300000,
        certeza: 'certa',
        recorrente: true,
        dia_inicio: 28,
        dia_fim: 28,
        mes: null,
      },
    ],
    contas_fixas: [],
    excecoes: [],
    lancamentos: [],
    cartoes: [],
    compras_parceladas: [],
    dividas: [],
    contas_futuras: [],
    desejos: [],
    excluidos: [],
    reservas: [],
    valores_a_receber: [],
    guardado_inicial: null,
    ajustes: livres.map((livre, i) => ({
      desde_mes: somarMeses(hoje.slice(0, 7), i),
      dia_a_dia_centavos: 300000 - livre,
      folga_pct_centesimos: 500,
      folga_minima_centavos: 5000,
    })),
    ...mais,
  };
}

const inicial = (valor_centavos: number, mes_inicio: Mes) => ({ valor_centavos, mes_inicio });
const reserva = (mes: Mes, valor_centavos: number, desejo_id: number | null = null) => ({
  id: 1,
  mes,
  valor_centavos,
  desejo_id,
});
const aVista = (valor: number, mes: Mes) => ({
  numero_parcelas: 1,
  valor_parcela_centavos: valor,
  primeira_parcela_centavos: valor,
  mes,
});

describe('guardado', () => {
  // Dezembro fechou em +R$ 300 e janeiro em −R$ 100; R$ 200 reservados para fevereiro.
  const exemplo = () =>
    dados('2027-02-10', [100000], {
      guardado_inicial: inicial(50000, '2026-12'),
      reservas: [reserva('2027-02', 20000)],
      lancamentos: [
        lancamento('entra', '2026-12-05', 100000),
        lancamento('sai', '2026-12-20', 70000),
        lancamento('sai', '2027-01-20', 10000),
      ],
    });

  test('RN17 inicial R$ 500, dezembro +R$ 300, janeiro −R$ 100 e R$ 200 reservados: R$ 500', () => {
    expect(guardado(exemplo())).toEqual({
      valor_centavos: 50000,
      inicial_centavos: 50000,
      mes_inicio: '2026-12',
      meses_fechados_centavos: 20000,
      reservado_centavos: 20000,
    });
  });

  test('RN17 um gasto de R$ 40 de dezembro que chega em fevereiro baixa o Guardado sozinho', () => {
    const d = exemplo();
    d.lancamentos.push(lancamento('sai', '2026-12-30', 4000));
    expect(guardado(d)?.valor_centavos).toBe(46000);
  });

  test('RN17 sem o valor inicial não há Guardado; o mês atual, ainda aberto, não entra', () => {
    expect(guardado(dados('2027-02-10', [100000]))).toBeNull();
    const d = dados('2027-02-10', [100000], {
      guardado_inicial: inicial(-5000, '2027-02'),
      lancamentos: [lancamento('entra', '2027-02-05', 100000), lancamento('entra', '2027-01-05', 100000)],
    });
    expect(guardado(d)?.valor_centavos).toBe(-5000);
  });

  test('RN18 fevereiro previsto em −R$ 200 e coberto fecha em −R$ 150: o Guardado cai R$ 150', () => {
    const mais = { guardado_inicial: inicial(100000, '2027-02'), reservas: [reserva('2027-02', 20000)] };
    const aberto = dados('2027-02-10', [-20000, 40000], mais);
    expect(guardado(aberto)?.valor_centavos).toBe(80000);
    expect(calcularMeses(aberto, '2027-02', '2027-03').map((m) => m.livre_centavos)).toEqual([0, 40000]);
    expect(detalharMes(aberto, '2027-02')).toMatchObject({ guardado_centavos: 20000 });
    expect(detalharMes(aberto, '2027-02').linhas.at(-1)).toMatchObject({ tipo: 'guardado', ligado_a: 1 });

    const fechou = (valor: number, sentido: 'entra' | 'sai') =>
      dados('2027-03-02', [40000], { ...mais, lancamentos: [lancamento(sentido, '2027-02-10', valor)] });
    expect(guardado(fechou(15000, 'sai'))?.valor_centavos).toBe(85000);
    expect(calcularMeses(fechou(15000, 'sai'), '2027-02', '2027-02')[0]).toMatchObject({
      livre_centavos: -15000,
      guardado_centavos: 0,
    });
    // Fechou com +R$ 80, mesmo com a reserva: sobe R$ 80.
    expect(guardado(fechou(8000, 'entra'))?.valor_centavos).toBe(108000);
  });
});

describe('cabe usando o Guardado', () => {
  const com = (valor: number, livres = [30000, 100000], mais: Partial<DadosSobra> = {}) =>
    dados('2027-01-10', livres, { guardado_inicial: inicial(valor, '2027-01'), ...mais });

  test('RN16 livre de R$ 300, TV de R$ 500 e R$ 1.000 guardados: cabe usando R$ 200', () => {
    expect(cabe(com(100000), aVista(50000, '2027-01'))).toMatchObject({
      resposta: 'cabe_com_guardado',
      mes_que_aperta: '2027-01',
      primeiro_mes_que_cabe: '2027-02',
      reservas_necessarias: [{ mes: '2027-01', valor_centavos: 20000 }],
    });
  });

  test.each([0, -10000, 19999])('RN16 com %i centavos guardados, só "Não cabe"', (valor) => {
    expect(cabe(com(valor), aVista(50000, '2027-01'))).toMatchObject({
      resposta: 'nao_cabe',
      primeiro_mes_que_cabe: '2027-02',
      reservas_necessarias: [],
    });
  });

  test('RN16 quando cabe só com o mês, o Guardado nem aparece', () => {
    expect(cabe(com(100000), aVista(25000, '2027-01'))).toMatchObject({
      resposta: 'apertado',
      reservas_necessarias: [],
    });
  });

  test('RN16 no parcelado, soma o que falta em cada mês, sem cobrar o mesmo buraco duas vezes', () => {
    // Janeiro fica em −R$ 200 e fevereiro em −R$ 100, que sem cobrir janeiro seriam −R$ 300.
    const compra = {
      numero_parcelas: 2,
      valor_parcela_centavos: 50000,
      primeira_parcela_centavos: 50000,
      mes: '2027-01',
    };
    expect(cabe(com(30000, [30000, 40000, 100000]), compra).reservas_necessarias).toEqual([
      { mes: '2027-01', valor_centavos: 20000 },
      { mes: '2027-02', valor_centavos: 10000 },
    ]);
    expect(cabe(com(29999, [30000, 40000, 100000]), compra).resposta).toBe('nao_cabe');
  });

  test('RN16 um mês que já estava negativo sem relação com a compra não entra no que falta', () => {
    const r = cabe(com(100000, [30000, 100000, -40000, 100000]), aVista(50000, '2027-01'));
    expect(r.reservas_necessarias).toEqual([{ mes: '2027-01', valor_centavos: 20000 }]);
  });

  test('RN16, RN18 o que já está reservado não cobre outra compra', () => {
    const d = com(100000, [30000, 100000], { reservas: [reserva('2027-03', 90000)] });
    expect(cabe(d, aVista(50000, '2027-01')).resposta).toBe('nao_cabe');
  });

  test('RN16, RN18 num mês que já estava negativo, depois de reservar o que o app pediu, o desejo cabe', () => {
    // Janeiro em −R$ 100 e fevereiro em −R$ 200: a TV de R$ 300 em janeiro pede R$ 400 do Guardado.
    const sem = dados('2027-01-10', [-10000, -20000, 50000], {
      guardado_inicial: inicial(100000, '2027-01'),
    });
    const r = cabe(sem, aVista(30000, '2027-01'));
    expect(r).toMatchObject({
      resposta: 'cabe_com_guardado',
      reservas_necessarias: [{ mes: '2027-01', valor_centavos: 40000 }],
    });
    // Outro desejo, em fevereiro, faz a lista olhar também esse mês: negativo, mas melhor do que sem a TV.
    const tv = { id: 7, descricao: 'TV', ...aVista(30000, '2027-01') };
    const livro = { id: 8, descricao: 'Livro', ...aVista(1000, '2027-02') };
    const com = { ...sem, desejos: [tv, livro], reservas: [reserva('2027-01', 40000, 7)] };
    expect(situacaoDosDesejos(com).find((d) => d.id === 7)).toMatchObject({
      resposta: 'apertado',
      reservas_necessarias: [],
    });
  });

  test('RN16 o desejo da lista e o "Mudar de mês" dão a mesma resposta do "cabe?"', () => {
    const desejo = {
      id: 7,
      descricao: 'TV',
      numero_parcelas: 1,
      valor_parcela_centavos: 50000,
      primeira_parcela_centavos: 50000,
      mes: '2027-01',
    };
    const semReserva = com(100000, [30000, 100000], { desejos: [desejo] });
    expect(situacaoDosDesejos(semReserva)).toEqual([
      {
        id: 7,
        resposta: 'cabe_com_guardado',
        mes_que_aperta: '2027-01',
        reservas_necessarias: [{ mes: '2027-01', valor_centavos: 20000 }],
      },
    ]);
    expect(ondeCabe(com(100000), aVista(50000, '2027-01')).slice(0, 2)).toMatchObject([
      { mes: '2027-01', resposta: 'cabe_com_guardado' },
      { mes: '2027-02', resposta: 'cabe' },
    ]);
    // Confirmado, o mês fica em zero: não falta mais nada.
    const coberto = { ...semReserva, reservas: [reserva('2027-01', 20000, 7)] };
    expect(situacaoDosDesejos(coberto)[0]).toMatchObject({ resposta: 'apertado', reservas_necessarias: [] });
  });
});
