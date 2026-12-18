import { describe, expect, test } from 'vitest';
import { type CompraPensada, cabe, ondeCabe } from './cabe';
import type { DadosSobra } from './sobra/tipos';
import { somarMeses } from './datas';

// Hoje é 10/01/2027. Entrada certa de R$ 3.000 todo mês → folga de R$ 150 (RN13).
// O livre de cada mês sai do dia a dia reservado: livre = 300000 − dia a dia. O último valor vale até o fim.
function dadosComLivre(livres: number[]): DadosSobra {
  return {
    hoje: '2027-01-10',
    entradas: [
      {
        id: 1,
        nome: 'Salário',
        valor_centavos: 300000,
        certeza: 'certa',
        recorrente: true,
        dia_inicio: 1,
        dia_fim: 5,
        mes: null,
      },
    ],
    contas_fixas: [],
    excecoes: [],
    lancamentos: [],
    cartoes: [],
    compras_parceladas: [],
    dividas: [],
    desejos: [],
    ajustes: livres.map((livre, i) => ({
      desde_mes: somarMeses('2027-01', i),
      dia_a_dia_centavos: 300000 - livre,
      folga_pct_centesimos: 500,
      folga_minima_centavos: 5000,
    })),
  };
}

function aVista(valor: number, mes = '2027-01'): CompraPensada {
  return { numero_parcelas: 1, valor_parcela_centavos: valor, primeira_parcela_centavos: valor, mes };
}

// O exemplo da RN15: livre jan R$ 500, fev R$ 350, mar R$ 250, abr em diante R$ 600.
const livresDoMonitor = [50000, 35000, 25000, 60000];
const monitor: CompraPensada = {
  numero_parcelas: 3,
  valor_parcela_centavos: 30000,
  primeira_parcela_centavos: 30000,
  mes: '2027-01',
};

describe('cabe', () => {
  test.each([
    [30000, 'cabe', 20000],
    [40000, 'apertado', 10000],
    [55000, 'nao_cabe', -5000],
    [35000, 'cabe', 15000],
  ] as const)('RN13 compra de %i centavos → %s', (valor, resposta, livreDepois) => {
    const r = cabe(dadosComLivre([50000]), aVista(valor));
    expect(r.resposta).toBe(resposta);
    expect(r.meses[0]).toMatchObject({
      mes: '2027-01',
      livre_antes_centavos: 50000,
      livre_depois_centavos: livreDepois,
    });
  });

  test('RN15 monitor em 3x: março aperta e cabe a partir de abril', () => {
    const r = cabe(dadosComLivre(livresDoMonitor), monitor);
    expect(r).toMatchObject({
      resposta: 'nao_cabe',
      mes_que_aperta: '2027-03',
      primeiro_mes_que_cabe: '2027-04',
    });
    expect(r.meses.slice(0, 3).map((m) => [m.livre_depois_centavos, m.situacao])).toEqual([
      [20000, 'cabe'],
      [5000, 'apertado'],
      [-5000, 'negativo'],
    ]);
  });

  test('RN15 primeiro mês que cabe aceita o apertado', () => {
    const r = cabe(dadosComLivre([10000, 40000, 10000]), aVista(30000));
    // Janeiro fica em −R$ 200; fevereiro fica em R$ 100, apertado, e já serve.
    expect(r).toMatchObject({
      resposta: 'nao_cabe',
      mes_que_aperta: '2027-01',
      primeiro_mes_que_cabe: '2027-02',
    });
  });

  test('RN15 quando cabe, o primeiro mês que cabe é o pedido', () => {
    const r = cabe(dadosComLivre([50000]), aVista(30000, '2027-03'));
    expect(r).toMatchObject({ resposta: 'cabe', mes_que_aperta: null, primeiro_mes_que_cabe: '2027-03' });
  });

  test('RN14 à vista: o mês que fica negativo aperta o seguinte, e os dois aparecem em meses', () => {
    const r = cabe(dadosComLivre([50000, 15000, 50000]), aVista(52000));
    expect(r.resposta).toBe('nao_cabe');
    expect(r.mes_que_aperta).toBe('2027-01');
    expect(r.meses.slice(0, 3)).toEqual([
      { mes: '2027-01', livre_antes_centavos: 50000, livre_depois_centavos: -2000, situacao: 'negativo' },
      { mes: '2027-02', livre_antes_centavos: 15000, livre_depois_centavos: 13000, situacao: 'apertado' },
      { mes: '2027-03', livre_antes_centavos: 50000, livre_depois_centavos: 50000, situacao: 'cabe' },
    ]);
  });

  test('um mês negativo que a compra não mexe não muda a resposta', () => {
    const r = cabe(dadosComLivre([50000, 50000, -10000, 50000]), aVista(20000));
    expect(r).toMatchObject({ resposta: 'cabe', mes_que_aperta: null, primeiro_mes_que_cabe: '2027-01' });
    expect(r.meses[2]).toMatchObject({ mes: '2027-03', situacao: 'negativo' });
  });

  test('não cabe em nenhum dos 12 meses: primeiro_mes_que_cabe é null', () => {
    const r = cabe(dadosComLivre([10000]), aVista(50000));
    expect(r).toMatchObject({ resposta: 'nao_cabe', mes_que_aperta: '2027-01', primeiro_mes_que_cabe: null });
  });

  test('a 1ª parcela maior, com os centavos da divisão, é a que pesa no 1º mês', () => {
    // R$ 1.000 em 3x = 33334 + 33333 + 33333 (RN09). Com R$ 483,33 livres, janeiro fica 1 centavo abaixo da folga.
    const r = cabe(dadosComLivre([48333]), {
      numero_parcelas: 3,
      valor_parcela_centavos: 33333,
      primeira_parcela_centavos: 33334,
      mes: '2027-01',
    });
    expect(r).toMatchObject({ resposta: 'apertado', mes_que_aperta: '2027-01' });
    expect(r.meses.slice(0, 3).map((m) => m.livre_depois_centavos)).toEqual([14999, 15000, 15000]);
  });

  test('meses vai do mês de hoje até 11 meses à frente ou até a última parcela, o que vier depois', () => {
    expect(cabe(dadosComLivre([50000]), aVista(100)).meses.map((m) => m.mes)).toEqual(
      Array.from({ length: 12 }, (_, i) => somarMeses('2027-01', i)),
    );
    const longe = cabe(dadosComLivre([50000]), { ...monitor, mes: '2027-12' });
    expect(longe.meses).toHaveLength(14);
    expect(longe.meses.at(-1)?.mes).toBe('2028-02');
  });

  test('compra num mês que já passou é erro, nunca "cabe" calado', () => {
    expect(() => cabe(dadosComLivre([50000]), aVista(100, '2026-12'))).toThrow();
  });

  test('a conta não muda os dados que recebeu', () => {
    const d = dadosComLivre(livresDoMonitor);
    const copia: DadosSobra = JSON.parse(JSON.stringify(d));
    cabe(d, monitor);
    ondeCabe(d, monitor);
    expect(d).toEqual(copia);
  });
});

describe('ondeCabe', () => {
  test('RF24 ondeCabe devolve 12 meses, cada um com a resposta de começar nele', () => {
    const r = ondeCabe(dadosComLivre(livresDoMonitor), monitor);
    expect(r).toHaveLength(12);
    expect(r.slice(0, 4)).toEqual([
      { mes: '2027-01', resposta: 'nao_cabe', mes_que_aperta: '2027-03' },
      { mes: '2027-02', resposta: 'nao_cabe', mes_que_aperta: '2027-03' },
      { mes: '2027-03', resposta: 'nao_cabe', mes_que_aperta: '2027-03' },
      { mes: '2027-04', resposta: 'cabe', mes_que_aperta: null },
    ]);
    expect(r.at(-1)).toEqual({ mes: '2027-12', resposta: 'cabe', mes_que_aperta: null });
  });
});
