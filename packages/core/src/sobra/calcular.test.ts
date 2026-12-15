import { describe, expect, test } from 'vitest';
import { calcularMeses, detalharMes } from './calcular';
import type { ContaFixaSobra, DadosSobra, EntradaSobra, LancamentoSobra } from './tipos';

// Dados de partida: hoje é 10/01/2027, R$ 1.000 de dia a dia e a folga padrão (5%, mínimo R$ 50).
function dados(parcial: Partial<DadosSobra> = {}): DadosSobra {
  return {
    hoje: '2027-01-10',
    entradas: [],
    contas_fixas: [],
    excecoes: [],
    lancamentos: [],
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
