import { describe, expect, test } from 'vitest';
import { calcularMeses, detalharMes } from './calcular';
import { ehEstorno } from './estorno';
import { comprasDaFatura as totalDaFatura, parteSemRegistro } from './fatura';
import type {
  CartaoSobra,
  CompraParceladaSobra,
  ContaFixaSobra,
  ContaFuturaSobra,
  DadosSobra,
  DesejoSobra,
  DividaSobra,
  EntradaSobra,
  LancamentoSobra,
  LinhaMes,
} from './tipos';

// Dados de partida: hoje é 10/01/2027, R$ 1.000 de dia a dia e a folga padrão (5%, mínimo R$ 50).
function dados(parcial: Partial<DadosSobra> = {}): DadosSobra {
  return {
    hoje: '2027-01-10',
    entradas: [],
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
    ajustes: [
      {
        desde_mes: '2026-01',
        dia_a_dia_centavos: 100000,
        folga_pct_centesimos: 500,
        folga_minima_centavos: 5000,
      },
    ],
    ...parcial,
  };
}

function entrada(parcial: Partial<EntradaSobra> = {}): EntradaSobra {
  return {
    id: 1,
    nome: 'Salário',
    valor_centavos: 300000,
    certeza: 'certa',
    recorrente: true,
    dia_inicio: 1,
    dia_fim: 5,
    mes: null,
    ...parcial,
  };
}

function fixa(parcial: Partial<ContaFixaSobra> = {}): ContaFixaSobra {
  return {
    id: 1,
    nome: 'Aluguel',
    valor_centavos: 120000,
    dia_vencimento: 10,
    status: [{ status: 'ativa', desde_mes: '2026-01' }],
    ...parcial,
  };
}

let proximoId = 1;
function lancamento(parcial: Partial<LancamentoSobra> = {}): LancamentoSobra {
  return {
    id: proximoId++,
    sentido: 'sai',
    valor_centavos: 0,
    data: '2027-01-05',
    mes_caixa: '2027-01',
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
    ...parcial,
  };
}

function umMes(d: DadosSobra, mes: string) {
  const [resumo] = calcularMeses(d, mes, mes);
  if (!resumo) throw new Error(`sem resumo para ${mes}`);
  return resumo;
}

const base = () => dados({ entradas: [entrada()], contas_fixas: [fixa()] });

describe('RN02 o livre do mês', () => {
  test('RN02 livre de R$ 300', () => {
    // Exemplo da RN02 sem parcelas e sem desejo (entram na S02 e na S03): 3.000 − 1.200 − 1.000 = 800.
    expect(umMes(base(), '2027-02')).toEqual({
      mes: '2027-02',
      entradas_certas_centavos: 300000,
      fixas_centavos: 120000,
      parcelas_centavos: 0,
      futuras_centavos: 0,
      dia_a_dia_centavos: 100000,
      desejos_centavos: 0,
      buraco_anterior_centavos: 0,
      guardado_centavos: 0,
      livre_centavos: 80000,
      folga_centavos: 15000,
      situacao: 'cabe',
    });
  });

  test('RN02 freela incerto aparece mas não soma', () => {
    const d = dados({
      entradas: [entrada(), entrada({ id: 2, nome: 'Freela', valor_centavos: 40000, certeza: 'incerta' })],
      contas_fixas: [fixa()],
    });
    const resumo = umMes(d, '2027-02');
    expect(resumo.entradas_certas_centavos).toBe(300000);
    expect(resumo.livre_centavos).toBe(80000);
    expect(detalharMes(d, '2027-02').linhas).toContainEqual(
      expect.objectContaining({ descricao: 'Freela', estado: 'incerto' }),
    );
  });

  test('RN02 conta fixa pausada não entra', () => {
    const d = dados({
      entradas: [entrada()],
      contas_fixas: [
        fixa(),
        fixa({
          id: 2,
          nome: 'Academia',
          valor_centavos: 9000,
          status: [
            { status: 'ativa', desde_mes: '2026-01' },
            { status: 'pausada', desde_mes: '2026-12' },
          ],
        }),
      ],
    });
    expect(umMes(d, '2027-02').fixas_centavos).toBe(120000);
  });
});

describe('RN03 mês atual: real no que já aconteceu', () => {
  test('RN03 luz prevista 130 paga por 143 conta 143', () => {
    const d = dados({
      contas_fixas: [fixa({ id: 7, nome: 'Luz', valor_centavos: 13000 })],
      lancamentos: [lancamento({ valor_centavos: 14300, conta_fixa_id: 7 })],
    });
    const detalhe = detalharMes(d, '2027-01');
    expect(detalhe.fixas_centavos).toBe(14300);
    expect(detalhe.dia_a_dia_centavos).toBe(100000);
    expect(detalhe.linhas).toContainEqual({
      tipo: 'conta_fixa',
      descricao: 'Luz',
      previsto_centavos: 13000,
      real_centavos: 14300,
      estado: 'real',
      ligado_a: 7,
    });
  });

  test('RN03 internet ainda não paga conta o previsto', () => {
    const d = dados({ contas_fixas: [fixa({ id: 8, nome: 'Internet', valor_centavos: 12000 })] });
    const detalhe = detalharMes(d, '2027-01');
    expect(detalhe.fixas_centavos).toBe(12000);
    expect(detalhe.linhas).toContainEqual({
      tipo: 'conta_fixa',
      descricao: 'Internet',
      previsto_centavos: 12000,
      real_centavos: null,
      estado: 'previsto',
      ligado_a: 8,
    });
  });

  test('RN03 entrada sem ligação soma nas entradas do mês atual', () => {
    const d = dados({ lancamentos: [lancamento({ sentido: 'entra', valor_centavos: 25000 })] });
    expect(umMes(d, '2027-01').entradas_certas_centavos).toBe(25000);
  });

  test('RN04 no mês atual o dia a dia usa o gasto sem ligação', () => {
    // Dia 20 de janeiro (31 dias), gastou R$ 1.100: 1.100 + 1.000 × 11/31 = 1.454,84.
    const d = dados({
      hoje: '2027-01-20',
      contas_fixas: [fixa()],
      lancamentos: [
        lancamento({ valor_centavos: 110000 }),
        lancamento({ valor_centavos: 120000, conta_fixa_id: 1 }),
      ],
    });
    const resumo = umMes(d, '2027-01');
    expect(resumo.dia_a_dia_centavos).toBe(145484);
    expect(resumo.fixas_centavos).toBe(120000);
  });
});

describe('RN03 cadastro excluído com o mês já pago', () => {
  const pagos = [
    lancamento({ sentido: 'entra', valor_centavos: 310000, entrada_id: 5 }),
    lancamento({ valor_centavos: 9000, conta_fixa_id: 6 }),
    lancamento({ valor_centavos: 500, conta_fixa_id: 6 }),
  ];
  const excluidos: DadosSobra['excluidos'] = [
    { tipo: 'entrada', id: 5, nome: 'Salário antigo', valor_centavos: 300000 },
    { tipo: 'conta_fixa', id: 6, nome: 'Academia', valor_centavos: 9900 },
  ];
  const somaDe = (linhas: LinhaMes[], tipo: LinhaMes['tipo']) =>
    linhas
      .filter((l) => l.tipo === tipo)
      .reduce((total, l) => total + (l.real_centavos ?? l.previsto_centavos), 0);

  // Dezembro (fechado), janeiro (atual) e fevereiro (pago adiantado).
  test.each(['2026-12', '2027-01', '2027-02'])(
    'RN03 em %s a linha aparece com o nome e o real, e a soma das linhas é o total',
    (mes) => {
      const d = { ...base(), excluidos, lancamentos: pagos.map((l) => ({ ...l, mes_caixa: mes })) };
      const detalhe = detalharMes(d, mes);
      expect(detalhe.linhas).toContainEqual({
        tipo: 'entrada',
        descricao: 'Salário antigo',
        previsto_centavos: 300000,
        real_centavos: 310000,
        estado: 'real',
        ligado_a: null,
      });
      expect(detalhe.linhas).toContainEqual({
        tipo: 'conta_fixa',
        descricao: 'Academia',
        previsto_centavos: 9900,
        real_centavos: 9500,
        estado: 'real',
        ligado_a: null,
      });
      expect(somaDe(detalhe.linhas, 'entrada')).toBe(detalhe.entradas_certas_centavos);
      expect(somaDe(detalhe.linhas, 'conta_fixa')).toBe(detalhe.fixas_centavos);
      // Nenhum total muda por causa da linha.
      expect(detalhe).toMatchObject(umMes({ ...d, excluidos: [] }, mes));
    },
  );

  test('RN03 a parcela paga de um plano excluído mostra o nome e o número dela', () => {
    const d: DadosSobra = {
      ...base(),
      excluidos: [
        { tipo: 'compra_parcelada', id: 7, nome: 'Fone', valor_centavos: 5000, numero_parcelas: 3 },
        { tipo: 'divida', id: 7, nome: 'Geladeira', valor_centavos: 10000, numero_parcelas: 4 },
        { tipo: 'valor_a_receber', id: 7, nome: 'João', valor_centavos: 20000, numero_parcelas: 2 },
      ],
      lancamentos: [
        lancamento({ valor_centavos: 5000, compra_parcelada_id: 7, numero_parcela: 2 }),
        lancamento({ valor_centavos: 10000, divida_id: 7, numero_parcela: 1 }),
        lancamento({ sentido: 'entra', valor_centavos: 20000, valor_a_receber_id: 7, numero_parcela: 2 }),
      ].map((l) => ({ ...l, mes_caixa: '2027-01' })),
    };
    const pagas = detalharMes(d, '2027-01').linhas.filter((l) => l.real_centavos !== null);
    expect(pagas.map((l) => [l.descricao, l.real_centavos, l.ligado_a])).toEqual(
      expect.arrayContaining([
        ['Fone (2/3)', 5000, null],
        ['Geladeira (1/4)', 10000, null],
        ['João (2/2)', 20000, null],
      ]),
    );
  });

  test('RN03 o excluído sem nada pago no mês não aparece nem conta', () => {
    expect(detalharMes({ ...base(), excluidos }, '2027-01')).toEqual(detalharMes(base(), '2027-01'));
  });

  test('RN03 a entrada de um mês só, recebida em outro mês, também tem linha', () => {
    const d = dados({
      entradas: [entrada({ id: 5, nome: 'Bico', recorrente: false, mes: '2027-02' })],
      lancamentos: [lancamento({ sentido: 'entra', valor_centavos: 50000, entrada_id: 5 })],
    });
    const detalhe = detalharMes(d, '2027-01');
    expect(somaDe(detalhe.linhas, 'entrada')).toBe(detalhe.entradas_certas_centavos);
    expect(detalhe.linhas).toContainEqual(
      expect.objectContaining({ descricao: 'Bico', real_centavos: 50000, ligado_a: 5 }),
    );
  });
});

describe('RN03 a entrada sem cadastro', () => {
  const pix = (parcial: Partial<LancamentoSobra> = {}) =>
    lancamento({ sentido: 'entra', valor_centavos: 5000, ...parcial });
  const outras = (d: DadosSobra) =>
    detalharMes(d, '2027-01').linhas.filter((l) => l.descricao === 'Outras entradas');

  test('RN03 as avulsas do mês somam numa linha só, e o total não muda', () => {
    const d = dados({
      entradas: [entrada()],
      lancamentos: [
        lancamento({ sentido: 'entra', valor_centavos: 300000, entrada_id: 1 }),
        pix(),
        pix({ valor_centavos: 2000 }),
        pix({ mes_caixa: '2026-12' }),
        pix({ estado: 'fora_da_conta', motivo_fora: 'transferencia' }),
      ],
    });
    expect(outras(d)).toEqual([
      {
        tipo: 'entrada',
        descricao: 'Outras entradas',
        previsto_centavos: 7000,
        real_centavos: 7000,
        estado: 'real',
        ligado_a: null,
      },
    ]);
    const detalhe = detalharMes(d, '2027-01');
    expect(detalhe.entradas_certas_centavos).toBe(307000);
    expect(
      detalhe.linhas.filter((l) => l.tipo === 'entrada').reduce((t, l) => t + (l.real_centavos ?? 0), 0),
    ).toBe(307000);
  });

  test('RN03 a que ocupa o lugar do salário fica na linha dele; com o salário já pago, é avulsa', () => {
    const ocupa = pix({ valor_centavos: 299000, ocupa: { tipo: 'entrada', id: 1 } });
    expect(outras(dados({ entradas: [entrada()], lancamentos: [ocupa] }))).toEqual([]);
    const pago = lancamento({ sentido: 'entra', valor_centavos: 300000, entrada_id: 1 });
    expect(outras(dados({ entradas: [entrada()], lancamentos: [pago, ocupa] }))).toMatchObject([
      { real_centavos: 299000 },
    ]);
  });

  test('RN08 o estorno no cartão não é entrada: não ganha linha', () => {
    expect(outras(dados({ lancamentos: [pix({ cartao_id: 1 })] }))).toEqual([]);
  });
});

describe('RN05 entrada certa, incerta e atrasada', () => {
  test('RN05 salário atrasado continua contando e aparece atrasado', () => {
    const d = dados({ hoje: '2027-01-07', entradas: [entrada()] });
    const detalhe = detalharMes(d, '2027-01');
    expect(detalhe.entradas_certas_centavos).toBe(300000);
    expect(detalhe.linhas).toContainEqual({
      tipo: 'entrada',
      descricao: 'Salário',
      previsto_centavos: 300000,
      real_centavos: null,
      estado: 'atrasado',
      ligado_a: 1,
    });
  });

  test('RN05 dentro da janela o salário é previsto', () => {
    const d = dados({ hoje: '2027-01-05', entradas: [entrada()] });
    expect(detalharMes(d, '2027-01').linhas).toContainEqual(
      expect.objectContaining({ descricao: 'Salário', estado: 'previsto' }),
    );
  });

  test('RN05 não vai vir sai da conta', () => {
    const d = dados({
      hoje: '2027-01-07',
      entradas: [entrada()],
      excecoes: [{ entrada_id: 1, mes: '2027-01', tipo: 'nao_vai_vir', data_nova: null }],
    });
    const detalhe = detalharMes(d, '2027-01');
    expect(detalhe.entradas_certas_centavos).toBe(0);
    expect(detalhe.linhas.filter((l) => l.tipo === 'entrada')).toEqual([]);
    // A exceção vale só para o mês dela.
    expect(umMes(d, '2027-02').entradas_certas_centavos).toBe(300000);
  });

  test('RN05 data nova tira o atrasado', () => {
    const d = dados({
      hoje: '2027-01-07',
      entradas: [entrada()],
      excecoes: [{ entrada_id: 1, mes: '2027-01', tipo: 'data_nova', data_nova: '2027-01-15' }],
    });
    const detalhe = detalharMes(d, '2027-01');
    expect(detalhe.entradas_certas_centavos).toBe(300000);
    expect(detalhe.linhas).toContainEqual(
      expect.objectContaining({ descricao: 'Salário', estado: 'previsto' }),
    );
  });

  test('RN05 data nova que também passou volta a ser atrasado', () => {
    const d = dados({
      hoje: '2027-01-16',
      entradas: [entrada()],
      excecoes: [{ entrada_id: 1, mes: '2027-01', tipo: 'data_nova', data_nova: '2027-01-15' }],
    });
    expect(detalharMes(d, '2027-01').linhas).toContainEqual(
      expect.objectContaining({ descricao: 'Salário', estado: 'atrasado' }),
    );
  });

  test('RN05 incerta só conta quando cai', () => {
    const freela = entrada({ id: 2, nome: 'Freela', valor_centavos: 40000, certeza: 'incerta' });
    expect(umMes(dados({ entradas: [freela] }), '2027-01').entradas_certas_centavos).toBe(0);

    const caiu = dados({
      entradas: [freela],
      lancamentos: [lancamento({ sentido: 'entra', valor_centavos: 40000, entrada_id: 2 })],
    });
    const detalhe = detalharMes(caiu, '2027-01');
    expect(detalhe.entradas_certas_centavos).toBe(40000);
    expect(detalhe.linhas).toContainEqual({
      tipo: 'entrada',
      descricao: 'Freela',
      previsto_centavos: 40000,
      real_centavos: 40000,
      estado: 'real',
      ligado_a: 2,
    });
  });

  test('RN05 entrada de um mês só aparece só no mês dela', () => {
    const d = dados({ entradas: [entrada({ id: 3, nome: '13º', recorrente: false, mes: '2027-02' })] });
    expect(umMes(d, '2027-02').entradas_certas_centavos).toBe(300000);
    expect(umMes(d, '2027-03').entradas_certas_centavos).toBe(0);
  });
});

describe('RN13 folga e situação no resumo', () => {
  test('RN13 livre entre 0 e a folga é apertado', () => {
    // 3.000 − 1.200 − 1.700 = 100, abaixo da folga de 150.
    const d = dados({
      entradas: [entrada()],
      contas_fixas: [fixa()],
      ajustes: [
        {
          desde_mes: '2026-01',
          dia_a_dia_centavos: 170000,
          folga_pct_centesimos: 500,
          folga_minima_centavos: 5000,
        },
      ],
    });
    expect(umMes(d, '2027-02')).toMatchObject({
      livre_centavos: 10000,
      folga_centavos: 15000,
      situacao: 'apertado',
    });
  });

  test('RN13 sem ajuste nenhum vale dia a dia 0 e a folga padrão', () => {
    const d = dados({ entradas: [entrada({ valor_centavos: 80000 })], ajustes: [] });
    expect(umMes(d, '2027-02')).toMatchObject({
      dia_a_dia_centavos: 0,
      folga_centavos: 5000,
      livre_centavos: 80000,
    });
  });
});

describe('RN14 o buraco passa adiante', () => {
  // Fevereiro com R$ 2.300 de dia a dia (livre −500) e março com R$ 1.400 (livre 400).
  const comFevereiroNegativo = () =>
    dados({
      entradas: [entrada()],
      contas_fixas: [fixa()],
      ajustes: [
        {
          desde_mes: '2026-01',
          dia_a_dia_centavos: 100000,
          folga_pct_centesimos: 500,
          folga_minima_centavos: 5000,
        },
        {
          desde_mes: '2027-02',
          dia_a_dia_centavos: 230000,
          folga_pct_centesimos: 500,
          folga_minima_centavos: 5000,
        },
        {
          desde_mes: '2027-03',
          dia_a_dia_centavos: 140000,
          folga_pct_centesimos: 500,
          folga_minima_centavos: 5000,
        },
      ],
    });

  test('RN14 fevereiro −500 leva março de 400 para −100', () => {
    const [janeiro, fevereiro, marco] = calcularMeses(comFevereiroNegativo(), '2027-01', '2027-03');
    expect(janeiro?.livre_centavos).toBe(80000);
    expect(fevereiro).toMatchObject({ livre_centavos: -50000, situacao: 'negativo' });
    expect(marco).toMatchObject({
      buraco_anterior_centavos: -50000,
      livre_centavos: -10000,
      situacao: 'negativo',
    });
  });

  test('RN14 pedir só março ainda leva o buraco de fevereiro', () => {
    expect(umMes(comFevereiroNegativo(), '2027-03')).toMatchObject({
      buraco_anterior_centavos: -50000,
      livre_centavos: -10000,
    });
  });

  test('RN14 sobra positiva não passa adiante', () => {
    const [, marco] = calcularMeses(base(), '2027-02', '2027-03');
    expect(marco).toMatchObject({ buraco_anterior_centavos: 0, livre_centavos: 80000 });
  });

  test('RN14 mês fechado não passa nada', () => {
    // Dezembro fechou em −R$ 500 de verdade; janeiro não herda.
    const d = dados({
      lancamentos: [lancamento({ valor_centavos: 50000, data: '2026-12-15', mes_caixa: '2026-12' })],
    });
    const [dezembro, janeiro] = calcularMeses(d, '2026-12', '2027-01');
    expect(dezembro?.livre_centavos).toBe(-50000);
    expect(janeiro?.buraco_anterior_centavos).toBe(0);
  });
});

describe('RN24 conta fixa ativa ou pausada', () => {
  const academia = () =>
    fixa({
      id: 2,
      nome: 'Academia',
      valor_centavos: 9000,
      dia_vencimento: 8,
      status: [
        { status: 'ativa', desde_mes: '2026-01' },
        { status: 'pausada', desde_mes: '2027-03' },
      ],
    });

  test('RN24 fixa pausada em março sai de março em diante e conta em fevereiro', () => {
    const [fevereiro, marco, abril] = calcularMeses(
      dados({ contas_fixas: [academia()] }),
      '2027-02',
      '2027-04',
    );
    expect(fevereiro?.fixas_centavos).toBe(9000);
    expect(marco?.fixas_centavos).toBe(0);
    expect(abril?.fixas_centavos).toBe(0);
  });

  test('RN24 fixa pausada que foi paga no mês conta o que foi pago', () => {
    const d = dados({
      hoje: '2027-03-10',
      contas_fixas: [academia()],
      lancamentos: [
        lancamento({ valor_centavos: 9000, conta_fixa_id: 2, data: '2027-03-08', mes_caixa: '2027-03' }),
      ],
    });
    const detalhe = detalharMes(d, '2027-03');
    expect(detalhe.fixas_centavos).toBe(9000);
    expect(detalhe.linhas).toContainEqual(expect.objectContaining({ descricao: 'Academia', estado: 'real' }));
  });

  test('RN24 fixa reativada volta a contar', () => {
    const d = dados({
      contas_fixas: [
        fixa({
          status: [
            { status: 'ativa', desde_mes: '2026-01' },
            { status: 'pausada', desde_mes: '2027-02' },
            { status: 'ativa', desde_mes: '2027-04' },
          ],
        }),
      ],
    });
    expect(calcularMeses(d, '2027-03', '2027-04').map((r) => r.fixas_centavos)).toEqual([0, 120000]);
  });
});

describe('meses e datas', () => {
  test('fixa com vencimento dia 31 em fevereiro', () => {
    const d = dados({ contas_fixas: [fixa({ dia_vencimento: 31 })] });
    expect(umMes(d, '2027-02').fixas_centavos).toBe(120000);
  });

  test('janela até o dia 31 em fevereiro termina no dia 28', () => {
    const d = dados({ hoje: '2027-02-28', entradas: [entrada({ dia_inicio: 25, dia_fim: 31 })] });
    expect(detalharMes(d, '2027-02').linhas).toContainEqual(
      expect.objectContaining({ descricao: 'Salário', estado: 'previsto' }),
    );
  });

  test('ajuste novo vale do mês dele em diante', () => {
    const d = dados({
      ajustes: [
        {
          desde_mes: '2026-01',
          dia_a_dia_centavos: 100000,
          folga_pct_centesimos: 500,
          folga_minima_centavos: 5000,
        },
        {
          desde_mes: '2027-03',
          dia_a_dia_centavos: 50000,
          folga_pct_centesimos: 1000,
          folga_minima_centavos: 5000,
        },
      ],
      entradas: [entrada()],
    });
    const [fevereiro, marco] = calcularMeses(d, '2027-02', '2027-03');
    expect(fevereiro).toMatchObject({ dia_a_dia_centavos: 100000, folga_centavos: 15000 });
    expect(marco).toMatchObject({ dia_a_dia_centavos: 50000, folga_centavos: 30000 });
  });

  test('mês fechado usa só o real', () => {
    const d = dados({
      entradas: [entrada(), entrada({ id: 2, nome: 'Freela', valor_centavos: 40000, certeza: 'incerta' })],
      contas_fixas: [fixa(), fixa({ id: 2, nome: 'Internet', valor_centavos: 12000 })],
      lancamentos: [
        lancamento({ sentido: 'entra', valor_centavos: 280000, entrada_id: 1, mes_caixa: '2026-12' }),
        lancamento({ valor_centavos: 125000, conta_fixa_id: 1, mes_caixa: '2026-12' }),
        lancamento({ valor_centavos: 30000, mes_caixa: '2026-12' }),
        lancamento({ valor_centavos: 99999, mes_caixa: '2026-12', estado: 'fora_da_conta' }),
        lancamento({ valor_centavos: 88888, mes_caixa: '2026-12', estado: 'sumiu' }),
      ],
    });
    expect(umMes(d, '2026-12')).toMatchObject({
      entradas_certas_centavos: 280000,
      fixas_centavos: 125000,
      dia_a_dia_centavos: 30000,
      buraco_anterior_centavos: 0,
      guardado_centavos: 0,
      livre_centavos: 125000,
      folga_centavos: 14000,
      situacao: 'cabe',
    });
  });

  test('mês fechado não lista entrada nem fixa que não aconteceram', () => {
    const d = dados({
      entradas: [entrada()],
      contas_fixas: [fixa()],
      lancamentos: [lancamento({ valor_centavos: 30000, mes_caixa: '2026-10' })],
    });
    const tipos = detalharMes(d, '2026-10').linhas.map((l) => l.tipo);
    expect(tipos).toEqual(['dia_a_dia']);
  });

  test('RN06 baixa adiantada de um mês futuro conta o real no mês da previsão', () => {
    // Hoje é 10/01/2027: o salário e o aluguel de fevereiro já foram baixados em janeiro.
    const d = dados({
      entradas: [entrada(), entrada({ id: 2, nome: 'Freela', valor_centavos: 40000, certeza: 'incerta' })],
      contas_fixas: [fixa()],
      lancamentos: [
        lancamento({
          sentido: 'entra',
          valor_centavos: 310000,
          entrada_id: 1,
          data: '2027-01-09',
          mes_caixa: '2027-02',
        }),
        lancamento({
          sentido: 'entra',
          valor_centavos: 40000,
          entrada_id: 2,
          data: '2027-01-09',
          mes_caixa: '2027-02',
        }),
        lancamento({ valor_centavos: 125000, conta_fixa_id: 1, data: '2027-01-09', mes_caixa: '2027-02' }),
      ],
    });

    const fevereiro = detalharMes(d, '2027-02');
    expect(fevereiro).toMatchObject({ entradas_certas_centavos: 350000, fixas_centavos: 125000 });
    expect(
      fevereiro.linhas.filter((l) => l.tipo !== 'dia_a_dia').map((l) => [l.estado, l.real_centavos]),
    ).toEqual([
      ['real', 310000],
      ['real', 40000],
      ['real', 125000],
    ]);
    // Janeiro não ganha nada a mais.
    expect(umMes(d, '2027-01')).toMatchObject({ entradas_certas_centavos: 300000, fixas_centavos: 120000 });
  });

  test('mês futuro sem nada anotado nele usa só o previsto', () => {
    const d = dados({ entradas: [entrada()], contas_fixas: [fixa()] });
    expect(umMes(d, '2027-02')).toMatchObject({
      entradas_certas_centavos: 300000,
      fixas_centavos: 120000,
      dia_a_dia_centavos: 100000,
    });
  });

  test('gasto e entrada anotados com data futura contam no mês deles (decisão de 14/12/2026)', () => {
    // Hoje é 10/01/2027: um gasto de R$ 300 em 10/02 e uma entrada de R$ 250 em 15/02, sem previsão.
    const d = dados({
      entradas: [entrada()],
      lancamentos: [
        lancamento({ valor_centavos: 30000, data: '2027-02-10', mes_caixa: '2027-02' }),
        lancamento({ sentido: 'entra', valor_centavos: 25000, data: '2027-02-15', mes_caixa: '2027-02' }),
      ],
    });
    const fevereiro = detalharMes(d, '2027-02');
    // RN04 com todos os dias por vir: o gasto já anotado + o reservado.
    expect(fevereiro).toMatchObject({ entradas_certas_centavos: 325000, dia_a_dia_centavos: 130000 });
    expect(fevereiro.linhas).toContainEqual({
      tipo: 'dia_a_dia',
      descricao: 'Dia a dia',
      previsto_centavos: 100000,
      real_centavos: 30000,
      estado: 'previsto',
      ligado_a: null,
    });
    // Janeiro não muda.
    expect(umMes(d, '2027-01')).toMatchObject({
      entradas_certas_centavos: 300000,
      dia_a_dia_centavos: 100000,
    });
  });

  test('conta fixa que passou do vencimento sem pagamento aparece vencida e continua contando', () => {
    // Hoje é 10/01/2027: a academia venceu dia 5; o aluguel vence hoje, dia 10.
    const d = dados({
      contas_fixas: [fixa(), fixa({ id: 2, nome: 'Academia', valor_centavos: 9000, dia_vencimento: 5 })],
    });
    const janeiro = detalharMes(d, '2027-01');
    expect(janeiro.fixas_centavos).toBe(129000);
    expect(janeiro.linhas.filter((l) => l.tipo === 'conta_fixa').map((l) => [l.descricao, l.estado])).toEqual(
      [
        ['Aluguel', 'previsto'],
        ['Academia', 'atrasado'],
      ],
    );
    // Paga, deixa de ser vencida; no mês que vem ainda é só previsão.
    const paga = dados({
      contas_fixas: d.contas_fixas,
      lancamentos: [lancamento({ valor_centavos: 9000, conta_fixa_id: 2 })],
    });
    expect(detalharMes(paga, '2027-01').linhas.find((l) => l.ligado_a === 2)?.estado).toBe('real');
    expect(detalharMes(d, '2027-02').linhas.find((l) => l.ligado_a === 2)?.estado).toBe('previsto');
  });

  test('a conta que passa do maior inteiro exato dá erro, nunca um número errado', () => {
    const d = dados({
      entradas: [entrada({ valor_centavos: Number.MAX_SAFE_INTEGER })],
      lancamentos: [lancamento({ sentido: 'entra', valor_centavos: Number.MAX_SAFE_INTEGER })],
    });
    expect(() => detalharMes(d, '2027-01')).toThrow('passou do maior valor');
  });

  test('o detalhe traz a linha do dia a dia', () => {
    const d = dados({ lancamentos: [lancamento({ valor_centavos: 20000 })] });
    expect(detalharMes(d, '2027-01').linhas).toContainEqual({
      tipo: 'dia_a_dia',
      descricao: 'Dia a dia',
      previsto_centavos: 100000,
      real_centavos: 20000,
      estado: 'previsto',
      ligado_a: null,
    });
  });
});

// S02: cartão, parcelas, fatura e o "a conferir". O cartão fecha dia 25 e vence dia 5 (RN08).
const nubank: CartaoSobra = { id: 1, apelido: 'Nubank', dia_fechamento: 25, dia_vencimento: 5 };
const inter: CartaoSobra = { id: 2, apelido: 'Inter', dia_fechamento: 10, dia_vencimento: 20 };

// Fone de R$ 100 em 3x no Nubank, comprado em 10/01: 3334 em fevereiro, 3333 em março e em abril (RN09).
function compra(parcial: Partial<CompraParceladaSobra> = {}): CompraParceladaSobra {
  return {
    id: 1,
    descricao: 'Fone',
    cartao_id: 1,
    numero_parcelas: 3,
    valor_parcela_centavos: 3333,
    primeira_parcela_centavos: 3334,
    primeiro_mes: '2027-02',
    ...parcial,
  };
}

function linhaDoDiaADia(d: DadosSobra, mes: string) {
  return detalharMes(d, mes).linhas.find((l) => l.tipo === 'dia_a_dia');
}

describe('RN09 parcelas', () => {
  test('RN09 parcela prevista conta em "parcelas do mês" e não no dia a dia', () => {
    const d = dados({ cartoes: [nubank], compras_parceladas: [compra()] });
    expect(calcularMeses(d, '2027-01', '2027-05').map((m) => m.parcelas_centavos)).toEqual([
      0, 3334, 3333, 3333, 0,
    ]);
    const fevereiro = detalharMes(d, '2027-02');
    expect(fevereiro.dia_a_dia_centavos).toBe(100000);
    expect(fevereiro.linhas).toContainEqual({
      tipo: 'parcela',
      descricao: 'Fone (1/3)',
      previsto_centavos: 3334,
      real_centavos: null,
      estado: 'previsto',
      ligado_a: 1,
    });
  });

  test('RN09 parcela paga pelo banco troca o previsto pelo real', () => {
    const d = dados({
      cartoes: [nubank],
      compras_parceladas: [compra()],
      lancamentos: [
        lancamento({
          valor_centavos: 3400,
          data: '2027-01-10',
          mes_caixa: '2027-02',
          cartao_id: 1,
          compra_parcelada_id: 1,
          numero_parcela: 1,
        }),
      ],
    });
    const fevereiro = detalharMes(d, '2027-02');
    expect(fevereiro.parcelas_centavos).toBe(3400);
    expect(fevereiro.dia_a_dia_centavos).toBe(100000);
    expect(fevereiro.linhas).toContainEqual(
      expect.objectContaining({
        tipo: 'parcela',
        previsto_centavos: 3334,
        real_centavos: 3400,
        estado: 'real',
      }),
    );
    expect(linhaDoDiaADia(d, '2027-02')?.real_centavos).toBeNull();
  });

  test('RN09 parcela paga sem o número da parcela aparece sem número, nunca "(null/3)"', () => {
    const d = dados({
      cartoes: [nubank],
      compras_parceladas: [compra()],
      lancamentos: [
        lancamento({
          valor_centavos: 3334,
          data: '2027-01-10',
          mes_caixa: '2027-02',
          cartao_id: 1,
          compra_parcelada_id: 1,
          numero_parcela: null,
        }),
      ],
    });
    const descricoes = detalharMes(d, '2027-02')
      .linhas.filter((l) => l.tipo === 'parcela')
      .map((l) => l.descricao);
    expect(descricoes).toContain('Fone');
    expect(descricoes.join(' ')).not.toContain('null');
  });

  test('RN09 parcela que o banco trouxe em outro mês conta só no mês em que saiu', () => {
    // A 2ª parcela estava prevista para março, mas o banco a pôs na fatura de abril.
    const d = dados({
      cartoes: [nubank],
      compras_parceladas: [compra()],
      lancamentos: [
        lancamento({ valor_centavos: 3333, mes_caixa: '2027-04', compra_parcelada_id: 1, numero_parcela: 2 }),
      ],
    });
    expect(calcularMeses(d, '2027-02', '2027-04').map((m) => m.parcelas_centavos)).toEqual([3334, 0, 6666]);
  });

  test('RN09 mês fechado conta só a parcela que tem lançamento', () => {
    // Carnê sem cartão de 3x R$ 50 desde novembro. Hoje é 10/01: novembro e dezembro já fecharam.
    const d = dados({
      compras_parceladas: [
        compra({
          descricao: 'Carnê',
          cartao_id: null,
          valor_parcela_centavos: 5000,
          primeira_parcela_centavos: 5000,
          primeiro_mes: '2026-11',
        }),
      ],
      lancamentos: [
        lancamento({
          valor_centavos: 5000,
          data: '2026-11-15',
          mes_caixa: '2026-11',
          compra_parcelada_id: 1,
          numero_parcela: 1,
        }),
      ],
    });
    expect(calcularMeses(d, '2026-11', '2027-01').map((m) => m.parcelas_centavos)).toEqual([5000, 0, 5000]);
    expect(detalharMes(d, '2026-12').linhas.some((l) => l.tipo === 'parcela')).toBe(false);
  });

  test('RN02 livre com parcelas de R$ 300', () => {
    // O exemplo da RN02 sem o desejo, que entra na S03: 3.000 − 1.200 − 300 − 1.000 = 500.
    const d = dados({
      entradas: [entrada()],
      contas_fixas: [fixa()],
      compras_parceladas: [
        compra({
          descricao: 'Geladeira',
          cartao_id: null,
          numero_parcelas: 10,
          valor_parcela_centavos: 30000,
          primeira_parcela_centavos: 30000,
          primeiro_mes: '2027-01',
        }),
      ],
    });
    expect(umMes(d, '2027-02')).toEqual({
      mes: '2027-02',
      entradas_certas_centavos: 300000,
      fixas_centavos: 120000,
      parcelas_centavos: 30000,
      futuras_centavos: 0,
      dia_a_dia_centavos: 100000,
      desejos_centavos: 0,
      buraco_anterior_centavos: 0,
      guardado_centavos: 0,
      livre_centavos: 50000,
      folga_centavos: 15000,
      situacao: 'cabe',
    });
  });
});

describe('RN04 compra no cartão', () => {
  test('RN04 compra no cartão em 24/01 pesa no dia a dia de fevereiro', () => {
    // O mes_caixa da compra no cartão já é o mês da fatura (RN08), gravado pelo servidor.
    const d = dados({
      cartoes: [nubank],
      lancamentos: [
        lancamento({ valor_centavos: 20000, data: '2027-01-24', mes_caixa: '2027-02', cartao_id: 1 }),
      ],
    });
    expect(linhaDoDiaADia(d, '2027-01')?.real_centavos).toBe(0);
    expect(umMes(d, '2027-02').dia_a_dia_centavos).toBe(120000);
  });
});

describe('RN10 pagamento da fatura', () => {
  // Fatura do Nubank que vence em 05/02, paga em 05/02. Hoje é 06/02.
  function pagamento(valor: number): LancamentoSobra {
    return lancamento({
      id: 900,
      valor_centavos: valor,
      data: '2027-02-05',
      mes_caixa: '2027-02',
      estado: 'fora_da_conta',
      motivo_fora: 'fatura',
      fatura_cartao_id: 1,
      fatura_mes: '2027-02',
    });
  }

  // R$ 800 em compras registradas nessa fatura, e outras que não são dela.
  const comprasDaFatura = () => [
    lancamento({ valor_centavos: 50000, data: '2027-01-12', mes_caixa: '2027-02', cartao_id: 1 }),
    lancamento({ valor_centavos: 30000, data: '2027-01-20', mes_caixa: '2027-02', cartao_id: 1 }),
    lancamento({ valor_centavos: 7000, data: '2027-01-26', mes_caixa: '2027-03', cartao_id: 1 }),
    lancamento({ valor_centavos: 9000, data: '2027-01-30', mes_caixa: '2027-02', cartao_id: 2 }),
    lancamento({ valor_centavos: 4000, data: '2027-01-20', mes_caixa: '2027-02' }),
  ];

  function fevereiro(lancamentos: LancamentoSobra[], parcial: Partial<DadosSobra> = {}): DadosSobra {
    return dados({ hoje: '2027-02-06', cartoes: [nubank, inter], lancamentos, ...parcial });
  }

  test('RN10 fatura de R$ 950 com R$ 800 registrados conta R$ 150 em fevereiro', () => {
    const pago = pagamento(95000);
    const d = fevereiro([...comprasDaFatura(), pago]);
    expect(parteSemRegistro(pago, d)).toBe(15000);

    const detalhe = detalharMes(d, '2027-02');
    expect(detalhe.linhas).toContainEqual({
      tipo: 'fatura_sem_registro',
      descricao: 'Fatura Nubank sem compras registradas',
      previsto_centavos: 15000,
      real_centavos: 15000,
      estado: 'a_conferir',
      ligado_a: 900,
    });
    // Gasto do dia a dia: 500 + 300 + 90 + 40 das compras + 150 da fatura = R$ 1.080.
    expect(linhaDoDiaADia(d, '2027-02')?.real_centavos).toBe(108000);
    // Faltam 22 de 28 dias: 1.080 + 1.000 × 22 ÷ 28 = 1.080 + 785,71.
    expect(detalhe.dia_a_dia_centavos).toBe(108000 + 78571);
  });

  test('RN10 o total registrado de cada fatura, para achar o cartão do pagamento', () => {
    const d = fevereiro([...comprasDaFatura(), pagamento(95000)]);
    expect(totalDaFatura(1, '2027-02', d)).toBe(80000);
    expect(totalDaFatura(2, '2027-02', d)).toBe(9000);
    expect(totalDaFatura(1, '2027-03', d)).toBe(7000);
  });

  test('RN10 cadastrar o jantar de R$ 150 zera a parte sem registro', () => {
    const pago = pagamento(95000);
    const jantar = lancamento({
      valor_centavos: 15000,
      data: '2027-01-18',
      mes_caixa: '2027-02',
      cartao_id: 1,
    });
    const d = fevereiro([...comprasDaFatura(), jantar, pago]);
    expect(parteSemRegistro(pago, d)).toBe(0);
    expect(detalharMes(d, '2027-02').linhas.some((l) => l.tipo === 'fatura_sem_registro')).toBe(false);
    expect(linhaDoDiaADia(d, '2027-02')?.real_centavos).toBe(108000);
  });

  test('RN10 pagou menos que as compras: a parte sem registro é zero', () => {
    const pago = pagamento(70000);
    const d = fevereiro([...comprasDaFatura(), pago]);
    expect(parteSemRegistro(pago, d)).toBe(0);
    // As compras continuam contando inteiras no mês da fatura.
    expect(linhaDoDiaADia(d, '2027-02')?.real_centavos).toBe(93000);
  });

  test('RN10 parcela prevista do cartão conta como compra registrada na fatura', () => {
    // R$ 700 em compras + a 1ª parcela de R$ 100 de uma TV em 3x no Nubank = R$ 800.
    const tv = compra({
      descricao: 'TV',
      valor_parcela_centavos: 10000,
      primeira_parcela_centavos: 10000,
      primeiro_mes: '2027-02',
    });
    // Parcelas de outro cartão e de carnê sem cartão não são desta fatura.
    const outras = [
      compra({ id: 2, cartao_id: 2, valor_parcela_centavos: 5000, primeira_parcela_centavos: 5000 }),
      compra({ id: 3, cartao_id: null, valor_parcela_centavos: 5000, primeira_parcela_centavos: 5000 }),
    ];
    const compras = [
      lancamento({ valor_centavos: 70000, data: '2027-01-12', mes_caixa: '2027-02', cartao_id: 1 }),
    ];
    const pago = pagamento(95000);
    expect(
      parteSemRegistro(pago, fevereiro([...compras, pago], { compras_parceladas: [tv, ...outras] })),
    ).toBe(15000);

    // Com a parcela já ligada a um lançamento do banco, ela conta uma vez só.
    const parcelaPaga = lancamento({
      valor_centavos: 10000,
      data: '2027-01-10',
      mes_caixa: '2027-02',
      cartao_id: 1,
      compra_parcelada_id: 1,
      numero_parcela: 1,
    });
    expect(
      parteSemRegistro(
        pago,
        fevereiro([...compras, parcelaPaga, pago], { compras_parceladas: [tv, ...outras] }),
      ),
    ).toBe(15000);
  });

  test('RN10 fatura paga em duas vezes: a parte sem registro sai do total pago', () => {
    // R$ 800 registrados; a pessoa paga R$ 600 em 05/02 e R$ 500 em 08/02: R$ 1.100 − R$ 800 = R$ 300.
    const primeiro = pagamento(60000);
    const segundo = lancamento({ ...pagamento(50000), id: 901, data: '2027-02-08' });
    const d = fevereiro([...comprasDaFatura(), primeiro, segundo], { hoje: '2027-02-09' });
    // O primeiro não passa das compras; o segundo leva o que passou.
    expect(parteSemRegistro(primeiro, d)).toBe(0);
    expect(parteSemRegistro(segundo, d)).toBe(30000);
    const semRegistro = detalharMes(d, '2027-02').linhas.filter((l) => l.tipo === 'fatura_sem_registro');
    expect(semRegistro).toEqual([expect.objectContaining({ real_centavos: 30000, ligado_a: 901 })]);
    // A ordem da lista não muda a conta.
    const invertido = fevereiro([segundo, primeiro, ...comprasDaFatura()], { hoje: '2027-02-09' });
    expect(parteSemRegistro(segundo, invertido)).toBe(30000);
  });

  test('RN10 pagamento sem o cartão da fatura fica inteiro a conferir', () => {
    const pago = lancamento({ ...pagamento(95000), fatura_cartao_id: null, fatura_mes: null });
    const d = fevereiro([...comprasDaFatura(), pago]);
    expect(parteSemRegistro(pago, d)).toBe(95000);
    expect(detalharMes(d, '2027-02').linhas).toContainEqual(
      expect.objectContaining({ descricao: 'Fatura sem compras registradas', real_centavos: 95000 }),
    );
  });

  test('RN10 transferência fora da conta não vira parte sem registro', () => {
    const transferencia = lancamento({
      valor_centavos: 50000,
      mes_caixa: '2027-02',
      data: '2027-02-03',
      estado: 'fora_da_conta',
      motivo_fora: 'transferencia',
    });
    const d = fevereiro([transferencia]);
    expect(detalharMes(d, '2027-02').linhas.some((l) => l.tipo === 'fatura_sem_registro')).toBe(false);
    expect(linhaDoDiaADia(d, '2027-02')?.real_centavos).toBe(0);
  });
});

describe('RN03 o "a conferir" ocupa a previsão', () => {
  const luz = () => fixa({ id: 2, nome: 'Luz', valor_centavos: 13000, dia_vencimento: 20 });

  test('RN03 CEMIG de R$ 180 a conferir ocupa a luz de R$ 130: conta 180, não 310', () => {
    const cemig = lancamento({
      valor_centavos: 18000,
      data: '2027-01-08',
      ocupa: { tipo: 'conta_fixa', id: 2 },
    });
    const d = dados({ entradas: [entrada()], contas_fixas: [fixa(), luz()], lancamentos: [cemig] });
    const detalhe = detalharMes(d, '2027-01');
    expect(detalhe.fixas_centavos).toBe(120000 + 18000);
    expect(detalhe.linhas).toContainEqual({
      tipo: 'conta_fixa',
      descricao: 'Luz',
      previsto_centavos: 13000,
      real_centavos: 18000,
      estado: 'a_conferir',
      ligado_a: 2,
    });
    // Sai do dia a dia: não conta duas vezes.
    expect(linhaDoDiaADia(d, '2027-01')?.real_centavos).toBe(0);
    expect(detalhe.livre_centavos).toBe(300000 - 138000 - 100000);
  });

  test('RN03 com a luz já paga, o a conferir conta como gasto avulso', () => {
    const paga = lancamento({ valor_centavos: 14300, data: '2027-01-07', conta_fixa_id: 2 });
    const cemig = lancamento({
      valor_centavos: 18000,
      data: '2027-01-08',
      ocupa: { tipo: 'conta_fixa', id: 2 },
    });
    const d = dados({ contas_fixas: [fixa(), luz()], lancamentos: [paga, cemig] });
    const detalhe = detalharMes(d, '2027-01');
    expect(detalhe.fixas_centavos).toBe(120000 + 14300);
    expect(detalhe.linhas).toContainEqual(
      expect.objectContaining({ descricao: 'Luz', real_centavos: 14300, estado: 'real' }),
    );
    expect(linhaDoDiaADia(d, '2027-01')?.real_centavos).toBe(18000);
  });

  test('RN03 Pix a conferir ocupa o salário atrasado: conta uma vez só', () => {
    // Salário do dia 1 ao 5, hoje é 10/01. O Pix de R$ 3.000 ainda não foi ligado a ele.
    const pix = lancamento({
      sentido: 'entra',
      valor_centavos: 300000,
      data: '2027-01-09',
      ocupa: { tipo: 'entrada', id: 1 },
    });
    const d = dados({ entradas: [entrada()], lancamentos: [pix] });
    const detalhe = detalharMes(d, '2027-01');
    expect(detalhe.entradas_certas_centavos).toBe(300000);
    expect(detalhe.linhas).toContainEqual(
      expect.objectContaining({ tipo: 'entrada', real_centavos: 300000, estado: 'a_conferir' }),
    );
  });

  test('RN03 a conferir que aponta para uma previsão que não existe conta como avulso', () => {
    const cemig = lancamento({
      valor_centavos: 18000,
      data: '2027-01-08',
      ocupa: { tipo: 'conta_fixa', id: 99 },
    });
    const d = dados({ contas_fixas: [fixa()], lancamentos: [cemig] });
    expect(umMes(d, '2027-01').fixas_centavos).toBe(120000);
    expect(linhaDoDiaADia(d, '2027-01')?.real_centavos).toBe(18000);
  });
});

describe('RN08 estorno no cartão', () => {
  // Crédito na fatura do Nubank que vence em 05/02 (o mes_caixa já é o da fatura, gravado pela esteira).
  function estorno(valor: number, parcial: Partial<LancamentoSobra> = {}): LancamentoSobra {
    return lancamento({
      sentido: 'entra',
      valor_centavos: valor,
      data: '2027-01-22',
      mes_caixa: '2027-02',
      cartao_id: 1,
      ...parcial,
    });
  }
  const compraNoCartao = (valor: number) =>
    lancamento({ valor_centavos: valor, data: '2027-01-12', mes_caixa: '2027-02', cartao_id: 1 });
  function pagamento(valor: number): LancamentoSobra {
    return lancamento({
      id: 900,
      valor_centavos: valor,
      data: '2027-02-05',
      mes_caixa: '2027-02',
      estado: 'fora_da_conta',
      motivo_fora: 'fatura',
      fatura_cartao_id: 1,
      fatura_mes: '2027-02',
    });
  }
  // Hoje é 10/03: fevereiro já fechou, e o dia a dia dele é só o que foi gasto.
  const fechado = (lancamentos: LancamentoSobra[]) =>
    dados({ hoje: '2027-03-10', cartoes: [nubank], lancamentos });

  test('RN08 estorno é o crédito interpretado no cartão sem ligação com uma entrada', () => {
    expect(ehEstorno(estorno(10000))).toBe(true);
    expect(ehEstorno(compraNoCartao(10000))).toBe(false);
    expect(ehEstorno(estorno(10000, { cartao_id: null }))).toBe(false);
    expect(ehEstorno(estorno(10000, { entrada_id: 1 }))).toBe(false);
    // O crédito que está no lugar de uma entrada prevista (RN03) conta como ela, não como estorno.
    expect(ehEstorno(estorno(10000, { ocupa: { tipo: 'entrada', id: 1 } }))).toBe(false);
    expect(ehEstorno(estorno(10000, { estado: 'fora_da_conta', motivo_fora: 'transferencia' }))).toBe(false);
  });

  test('RN08 o estorno reduz o gasto do mês da fatura e não conta como entrada', () => {
    // Compras de R$ 800, estorno de R$ 100 e a fatura paga com R$ 700.
    const d = fechado([compraNoCartao(80000), estorno(10000), pagamento(70000)]);
    expect(umMes(d, '2027-02')).toMatchObject({
      entradas_certas_centavos: 0,
      dia_a_dia_centavos: 70000,
      livre_centavos: -70000,
    });
    expect(linhaDoDiaADia(d, '2027-02')?.real_centavos).toBe(70000);
    expect(detalharMes(d, '2027-02').linhas.some((l) => l.tipo === 'fatura_sem_registro')).toBe(false);
  });

  test('RN10 fatura com estorno: a parte sem registro é o pago menos as compras já descontadas', () => {
    // Compras de R$ 800, estorno de R$ 100 e R$ 950 pagos: sai R$ 950, e R$ 250 ficam a conferir.
    const pago = pagamento(95000);
    const d = fechado([compraNoCartao(80000), estorno(10000), pago]);
    expect(totalDaFatura(1, '2027-02', d)).toBe(70000);
    expect(parteSemRegistro(pago, d)).toBe(25000);
    const mes = detalharMes(d, '2027-02');
    expect(mes.livre_centavos).toBe(-95000);
    expect(mes.linhas.find((l) => l.tipo === 'fatura_sem_registro')?.real_centavos).toBe(25000);
  });

  test('RN13 o estorno não aumenta a folga', () => {
    // Salário de R$ 3.000 e um estorno de R$ 1.000 em fevereiro: a folga continua 5% de R$ 3.000.
    const d = dados({ entradas: [entrada()], cartoes: [nubank], lancamentos: [estorno(100000)] });
    expect(umMes(d, '2027-02')).toMatchObject({ entradas_certas_centavos: 300000, folga_centavos: 15000 });
  });

  test('RN08 estorno de uma compra parcelada: a parcela continua, e o estorno desconta no mês dele', () => {
    // TV em 3x de R$ 300 no Nubank; o estorno de R$ 300 chega na fatura de fevereiro.
    const tv = compra({
      descricao: 'TV',
      valor_parcela_centavos: 30000,
      primeira_parcela_centavos: 30000,
    });
    const d = dados({ cartoes: [nubank], compras_parceladas: [tv], lancamentos: [estorno(30000)] });
    expect(calcularMeses(d, '2027-02', '2027-04').map((m) => m.parcelas_centavos)).toEqual([
      30000, 30000, 30000,
    ]);
    // Mês futuro: o gasto anotado (−R$ 300) + o reservado (R$ 1.000).
    expect(umMes(d, '2027-02').dia_a_dia_centavos).toBe(70000);
    expect(umMes(d, '2027-03').dia_a_dia_centavos).toBe(100000);
    expect(totalDaFatura(1, '2027-02', d)).toBe(0);
    expect(totalDaFatura(1, '2027-03', d)).toBe(30000);
  });

  test('RN08 estorno maior que as compras do mês: o gasto fica negativo e comprasDaFatura para em 0', () => {
    // Estorno de R$ 500 de uma compra de outro mês, com só R$ 200 de compras em fevereiro.
    const d = fechado([compraNoCartao(20000), estorno(50000)]);
    expect(linhaDoDiaADia(d, '2027-02')?.real_centavos).toBe(-30000);
    expect(umMes(d, '2027-02')).toMatchObject({ dia_a_dia_centavos: -30000, livre_centavos: 30000 });
    expect(totalDaFatura(1, '2027-02', d)).toBe(0);
  });

  test('um crédito no cartão ligado a uma entrada continua entrada', () => {
    const d = dados({
      entradas: [entrada()],
      cartoes: [nubank],
      lancamentos: [estorno(300000, { entrada_id: 1, mes_caixa: '2027-02', data: '2027-02-03' })],
    });
    const mes = umMes(d, '2027-02');
    expect(mes.entradas_certas_centavos).toBe(300000);
    expect(mes.dia_a_dia_centavos).toBe(100000);
    expect(totalDaFatura(1, '2027-02', d)).toBe(0);
  });
});

// Empréstimo de R$ 1.000 em 4x de R$ 250, de fevereiro a maio (RN11).
function divida(parcial: Partial<DividaSobra> = {}): DividaSobra {
  return {
    id: 3,
    descricao: 'Empréstimo',
    numero_parcelas: 4,
    valor_parcela_centavos: 25000,
    primeira_parcela_centavos: 25000,
    primeiro_mes: '2027-02',
    ...parcial,
  };
}

// A TV de R$ 200 à vista, planejada para fevereiro.
function desejo(parcial: Partial<DesejoSobra> = {}): DesejoSobra {
  return {
    id: 7,
    descricao: 'TV',
    numero_parcelas: 1,
    valor_parcela_centavos: 20000,
    primeira_parcela_centavos: 20000,
    mes: '2027-02',
    ...parcial,
  };
}

describe('RN02, RN04, RN11 e RN14 dívidas e desejos na sobra', () => {
  test('RN02 o exemplo inteiro: 3000 − 1200 − 300 − 1000 − desejo de 200 = 300', () => {
    const d = dados({
      entradas: [entrada()],
      contas_fixas: [fixa()],
      compras_parceladas: [
        compra({
          descricao: 'Geladeira',
          cartao_id: null,
          numero_parcelas: 10,
          valor_parcela_centavos: 30000,
          primeira_parcela_centavos: 30000,
          primeiro_mes: '2027-01',
        }),
      ],
      desejos: [desejo()],
    });
    const fevereiro = detalharMes(d, '2027-02');
    expect(fevereiro).toMatchObject({
      parcelas_centavos: 30000,
      desejos_centavos: 20000,
      livre_centavos: 30000,
    });
    expect(fevereiro.linhas).toContainEqual({
      tipo: 'desejo',
      descricao: 'TV',
      previsto_centavos: 20000,
      real_centavos: null,
      estado: 'previsto',
      ligado_a: 7,
    });
  });

  test('RN11 dívida de R$ 1.000 em 4x pesa R$ 250 por mês e acaba no 4º', () => {
    const d = dados({ dividas: [divida()] });
    expect(calcularMeses(d, '2027-01', '2027-06').map((m) => m.parcelas_centavos)).toEqual([
      0, 25000, 25000, 25000, 25000, 0,
    ]);
    expect(detalharMes(d, '2027-02').linhas).toContainEqual({
      tipo: 'divida',
      descricao: 'Empréstimo (1/4)',
      previsto_centavos: 25000,
      real_centavos: null,
      estado: 'previsto',
      ligado_a: 3,
    });
  });

  test('RN11 a parcela paga conta o real no mês de caixa, e a prevista some', () => {
    // A 2ª parcela (de março) paga adiantada em fevereiro, com R$ 10 a mais.
    const paga = lancamento({
      valor_centavos: 26000,
      data: '2027-02-15',
      mes_caixa: '2027-02',
      divida_id: 3,
      numero_parcela: 2,
    });
    const d = dados({ dividas: [divida()], lancamentos: [paga] });
    expect(calcularMeses(d, '2027-02', '2027-05').map((m) => m.parcelas_centavos)).toEqual([
      51000, 0, 25000, 25000,
    ]);
    const fevereiro = detalharMes(d, '2027-02');
    expect(fevereiro.dia_a_dia_centavos).toBe(100000);
    expect(fevereiro.linhas).toContainEqual({
      tipo: 'divida',
      descricao: 'Empréstimo (2/4)',
      previsto_centavos: 25000,
      real_centavos: 26000,
      estado: 'real',
      ligado_a: 3,
    });
    // Em abril, fevereiro e março já fecharam: só conta a parcela paga.
    const emAbril = { ...d, hoje: '2027-04-10' };
    expect(calcularMeses(emAbril, '2027-02', '2027-04').map((m) => m.parcelas_centavos)).toEqual([
      26000, 0, 25000,
    ]);
  });

  test('RN04 desejo comprado à vista não entra no dia a dia', () => {
    const d = dados({
      lancamentos: [lancamento({ valor_centavos: 45000, desejo_id: 7, data: '2027-01-08' })],
    });
    const janeiro = detalharMes(d, '2027-01');
    expect(janeiro.desejos_centavos).toBe(45000);
    expect(janeiro.dia_a_dia_centavos).toBe(100000);
    expect(linhaDoDiaADia(d, '2027-01')?.real_centavos).toBe(0);
    expect(janeiro.linhas).toContainEqual(
      expect.objectContaining({ tipo: 'desejo', real_centavos: 45000, estado: 'real', ligado_a: 7 }),
    );
  });

  test('RN04 desejo ainda planejado com a compra já lançada conta uma vez só, pelo real', () => {
    // A compra chegou antes de o desejo virar "comprado": o previsto some e fica o real.
    const d = dados({
      desejos: [desejo()],
      lancamentos: [lancamento({ valor_centavos: 19000, data: '2027-01-20', desejo_id: 7 })],
    });
    expect(calcularMeses(d, '2027-01', '2027-02').map((m) => m.desejos_centavos)).toEqual([19000, 0]);
  });

  test('RF23 desejo em 3x pesa nos três meses', () => {
    const d = dados({
      desejos: [
        desejo({ numero_parcelas: 3, valor_parcela_centavos: 10000, primeira_parcela_centavos: 10001 }),
      ],
    });
    expect(calcularMeses(d, '2027-01', '2027-05').map((m) => m.desejos_centavos)).toEqual([
      0, 10001, 10000, 10000, 0,
    ]);
    expect(detalharMes(d, '2027-03').linhas).toContainEqual(
      expect.objectContaining({ tipo: 'desejo', descricao: 'TV (2/3)', previsto_centavos: 10000 }),
    );
  });

  test('RN14 o desejo que deixa o mês negativo passa o buraco adiante', () => {
    // 3000 − 1200 − 1000 = 800 livres; a TV de 2.500 deixa fevereiro em −1.700.
    const d = dados({
      entradas: [entrada()],
      contas_fixas: [fixa()],
      desejos: [desejo({ valor_parcela_centavos: 250000, primeira_parcela_centavos: 250000 })],
    });
    const [fevereiro, marco] = calcularMeses(d, '2027-02', '2027-03');
    expect(fevereiro?.livre_centavos).toBe(-170000);
    expect(marco).toMatchObject({ buraco_anterior_centavos: -170000, livre_centavos: -90000 });
  });

  test('desejo planejado num mês que já passou não pesa em mês nenhum', () => {
    // Decisão 3 da S03: sai da conta (nem as parcelas seguintes), e a tela pede outro mês.
    const d = dados({
      desejos: [
        desejo({
          mes: '2026-12',
          numero_parcelas: 3,
          valor_parcela_centavos: 10000,
          primeira_parcela_centavos: 10000,
        }),
      ],
    });
    expect(calcularMeses(d, '2026-12', '2027-03').map((m) => m.desejos_centavos)).toEqual([0, 0, 0, 0]);
    for (const mes of ['2026-12', '2027-01', '2027-02']) {
      expect(detalharMes(d, mes).linhas.some((l) => l.tipo === 'desejo')).toBe(false);
    }
  });

  test('RN10 desejo comprado no cartão conta nas compras da fatura', () => {
    const d = dados({
      cartoes: [nubank],
      lancamentos: [
        lancamento({
          valor_centavos: 60000,
          data: '2027-01-12',
          mes_caixa: '2027-02',
          cartao_id: 1,
          desejo_id: 7,
        }),
      ],
    });
    expect(totalDaFatura(1, '2027-02', d)).toBe(60000);
    const fevereiro = umMes(d, '2027-02');
    expect(fevereiro.desejos_centavos).toBe(60000);
    expect(fevereiro.dia_a_dia_centavos).toBe(100000);
  });

  test('a soma que passa do inteiro seguro por causa de desejos dá erro, e não número errado', () => {
    // Cada desejo é exato, mas a soma dos dois passa do maior inteiro seguro.
    const grande = 2 ** 52;
    const d = dados({
      entradas: [entrada()],
      desejos: [
        desejo({ valor_parcela_centavos: grande, primeira_parcela_centavos: grande }),
        desejo({ id: 8, valor_parcela_centavos: grande, primeira_parcela_centavos: grande }),
      ],
    });
    expect(() => calcularMeses(d, '2027-02', '2027-02')).toThrow(/maior valor/);
  });
});

describe('RN12 contas futuras', () => {
  // Hoje é 10/01/2027. O IPVA de R$ 900 vence em 15/03.
  const ipva = (parcial: Partial<ContaFuturaSobra> = {}): ContaFuturaSobra => ({
    id: 5,
    descricao: 'IPVA',
    valor_centavos: 90000,
    vencimento: '2027-03-15',
    ...parcial,
  });
  const comIpva = (parcial: Partial<DadosSobra> = {}) =>
    dados({ ...base(), contas_futuras: [ipva()], ...parcial });
  const futuras = (d: DadosSobra, ate = '2027-04') =>
    calcularMeses(d, '2027-01', ate).map((m) => m.futuras_centavos);
  const linha = (d: DadosSobra, mes: string) =>
    detalharMes(d, mes).linhas.find((l) => l.tipo === 'conta_futura');

  test('RN12 IPVA de R$ 900 em março pesa em março desde já', () => {
    expect(futuras(comIpva())).toEqual([0, 0, 90000, 0]);
    expect(umMes(comIpva(), '2027-03').livre_centavos).toBe(umMes(base(), '2027-03').livre_centavos - 90000);
    expect(linha(comIpva(), '2027-03')).toEqual({
      tipo: 'conta_futura',
      descricao: 'IPVA',
      previsto_centavos: 90000,
      real_centavos: null,
      estado: 'previsto',
      ligado_a: 5,
    });
  });

  test('RN12 pago em março por R$ 870 conta R$ 870, e nunca no dia a dia', () => {
    const d = comIpva({
      hoje: '2027-03-20',
      lancamentos: [
        lancamento({ valor_centavos: 87000, data: '2027-03-14', mes_caixa: '2027-03', conta_futura_id: 5 }),
      ],
    });
    const marco = umMes(d, '2027-03');
    expect(marco.futuras_centavos).toBe(87000);
    expect(marco.dia_a_dia_centavos).toBe(100000);
    expect(linha(d, '2027-03')).toMatchObject({
      previsto_centavos: 90000,
      real_centavos: 87000,
      estado: 'real',
    });
  });

  test('RN12 pago adiantado em janeiro conta em janeiro e sai de março', () => {
    const d = comIpva({ lancamentos: [lancamento({ valor_centavos: 87000, conta_futura_id: 5 })] });
    expect(futuras(d)).toEqual([87000, 0, 0, 0]);
  });

  test('RN12 venceu, não foi pago e o mês virou: conta no mês atual como atrasado, uma vez só', () => {
    const d = comIpva({ hoje: '2027-04-02' });
    expect(calcularMeses(d, '2027-03', '2027-05').map((m) => m.futuras_centavos)).toEqual([0, 90000, 0]);
    expect(linha(d, '2027-04')).toMatchObject({ estado: 'atrasado', real_centavos: null });
    // Passou do dia, ainda no mês dele: também atrasado. No dia do vencimento, ainda não.
    expect(linha(comIpva({ hoje: '2027-03-16' }), '2027-03')?.estado).toBe('atrasado');
    expect(linha(comIpva({ hoje: '2027-03-15' }), '2027-03')?.estado).toBe('previsto');
  });

  test('RN12 o pagamento fora da conta não paga: a previsão volta', () => {
    const d = comIpva({
      lancamentos: [
        lancamento({
          valor_centavos: 87000,
          conta_futura_id: 5,
          estado: 'fora_da_conta',
          motivo_fora: 'pessoa',
        }),
      ],
    });
    expect(futuras(d)).toEqual([0, 0, 90000, 0]);
  });

  test('RN03 excluída depois de paga: o pago continua contando, com o nome dela', () => {
    const d = dados({
      lancamentos: [lancamento({ valor_centavos: 87000, conta_futura_id: 5 })],
      excluidos: [{ tipo: 'conta_futura', id: 5, nome: 'IPVA', valor_centavos: 90000 }],
    });
    expect(futuras(d)).toEqual([87000, 0, 0, 0]);
    expect(linha(d, '2027-01')).toMatchObject({ descricao: 'IPVA', estado: 'real', ligado_a: null });
  });
});
