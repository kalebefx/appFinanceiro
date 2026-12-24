import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { App } from '../App';
import { ROTAS_DA_S03, SESSAO_ABERTA, detalheDoMes, erro, instalarApiFalsa } from '../teste/api-falsa';
import { abrirEmSeuAno } from '../teste/api-falsa';

beforeEach(abrirEmSeuAno);

const PEDIDO = 'Cadastre o salário e as contas fixas para ver a sobra do mês.';

function ficarSemConexao() {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  act(() => {
    window.dispatchEvent(new Event('offline'));
  });
}

function tudoGuardado(): string {
  return Array.from({ length: localStorage.length }, (_, i) =>
    localStorage.getItem(localStorage.key(i) ?? ''),
  ).join();
}

test('mostra o livre formatado e a situação do mês', async () => {
  instalarApiFalsa({
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/meses/*': { status: 200, corpo: detalheDoMes({ livre_centavos: 42000, situacao: 'cabe' }) },
  });

  render(<App />);

  expect(await screen.findByText('R$ 420')).toBeTruthy();
  expect(screen.getByText('cabe')).toBeTruthy();
  expect(screen.getByText('Salário')).toBeTruthy();
  expect(screen.getByText('Aluguel')).toBeTruthy();
});

test('mês apertado usa a cor âmbar', async () => {
  instalarApiFalsa({
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/meses/*': {
      status: 200,
      corpo: detalheDoMes({ livre_centavos: 8000, situacao: 'apertado' }),
    },
  });

  render(<App />);

  const selo = await screen.findByText('apertado');
  expect(selo.classList.contains('warn')).toBe(true);
});

test('mês negativo mostra quanto falta e o tracinho vermelho na fita', async () => {
  instalarApiFalsa({
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/meses/*': {
      status: 200,
      corpo: detalheDoMes({ livre_centavos: -5000, situacao: 'negativo' }),
    },
  });

  const { container } = render(<App />);

  expect(await screen.findByText('faltam neste mês')).toBeTruthy();
  expect(container.querySelectorAll('.fita .teto')).toHaveLength(1);
});

test('erro da API aparece com a mensagem', async () => {
  instalarApiFalsa({
    ...ROTAS_DA_S03,
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/meses/*': {
      status: 502,
      corpo: erro('BANCO_FORA', 'O banco de dados não abriu. Tente de novo em alguns minutos.'),
    },
  });

  render(<App />);

  expect(
    await screen.findByText('O banco de dados não abriu. Tente de novo em alguns minutos.'),
  ).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
});

test('sem cadastro mostra o que fazer primeiro', async () => {
  const soDiaADia = detalheDoMes().linhas.filter((l) => l.tipo === 'dia_a_dia');
  instalarApiFalsa({
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/meses/*': { status: 200, corpo: detalheDoMes({ linhas: soDiaADia }) },
  });

  render(<App />);

  expect(await screen.findByText(PEDIDO)).toBeTruthy();
});

test('só com gasto, sem salário: mostra a conta do mês e ainda pede o cadastro', async () => {
  const soGasto = detalheDoMes().linhas.filter((l) => l.tipo === 'dia_a_dia');
  instalarApiFalsa({
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/meses/*': {
      status: 200,
      corpo: detalheDoMes({
        entradas_certas_centavos: 0,
        fixas_centavos: 0,
        dia_a_dia_centavos: 20000,
        livre_centavos: -20000,
        situacao: 'negativo',
        linhas: soGasto,
      }),
    },
  });

  render(<App />);

  expect(await screen.findByText(PEDIDO)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Cadastrar' })).toBeTruthy();
  expect(screen.getByText('faltam neste mês')).toBeTruthy();
  expect(screen.getByText('R$ 200 gastos até agora')).toBeTruthy();
});

test('RF06 o único salário marcado para não vir neste mês não vira "cadastre o salário"', async () => {
  const semNada = {
    entradas_certas_centavos: 0,
    fixas_centavos: 0,
    dia_a_dia_centavos: 0,
    livre_centavos: 0,
    situacao: 'apertado' as const,
  };
  instalarApiFalsa({
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/meses/*': { status: 200, corpo: detalheDoMes({ ...semNada, linhas: [] }) },
    'GET /api/v1/entradas': { status: 200, corpo: [{ id: 1, nome: 'Salário' }] },
  });

  render(<App />);

  expect(await screen.findByText('livres depois das contas')).toBeTruthy();
  await waitFor(() => expect(screen.queryByText(PEDIDO)).toBeNull());
});

test('"Ver a conta do mês" tem uma seta, para se ver que abre', async () => {
  instalarApiFalsa({
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/meses/*': { status: 200, corpo: detalheDoMes() },
  });
  render(<App />);
  const resumo = (await screen.findByText(/^Ver a conta de/)).closest('summary');
  expect(resumo?.querySelector('svg')).toBeTruthy();
});

test('sem conexão mostra o aviso e desliga o salvar', async () => {
  instalarApiFalsa({
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/meses/*': { status: 200, corpo: detalheDoMes() },
    'GET /api/v1/categorias': { status: 200, corpo: [] },
  });
  render(<App />);
  await screen.findByText('R$ 420');

  ficarSemConexao();

  expect(await screen.findByText('Sem conexão. Mostrando os últimos dados.')).toBeTruthy();
  expect(screen.getByText('R$ 420')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Novo' }));
  fireEvent.click(screen.getByRole('button', { name: 'Gasto' }));
  expect(screen.getByRole('button', { name: 'Anotar' })).toHaveProperty('disabled', true);
});

test('RNF01 abre sem conexão com a última leitura guardada', async () => {
  instalarApiFalsa({
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/meses/*': { status: 200, corpo: detalheDoMes() },
  });
  const primeira = render(<App />);
  await screen.findByText('R$ 420');
  await waitFor(() => expect(tudoGuardado()).toContain('42000'), { timeout: 3000 });
  primeira.unmount();

  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    }),
  );
  ficarSemConexao();
  render(<App />);

  expect(await screen.findByText('R$ 420')).toBeTruthy();
  expect(screen.getByText('Sem conexão. Mostrando os últimos dados.')).toBeTruthy();
});

test('conta fixa que já venceu sem pagamento ganha o selo "venceu", sem o âmbar do mês apertado', async () => {
  const mes = detalheDoMes();
  instalarApiFalsa({
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/meses/*': {
      status: 200,
      corpo: {
        ...mes,
        linhas: mes.linhas.map((l) => (l.tipo === 'conta_fixa' ? { ...l, estado: 'atrasado' as const } : l)),
      },
    },
  });
  render(<App />);

  expect(await screen.findByText('Já venceu, ainda não paga')).toBeTruthy();
  expect(screen.getByText('venceu').className).toBe('selo voce');
});

test('RN03 linha "a_conferir" aparece como "a conferir", nunca como "a pagar"', async () => {
  const base = detalheDoMes();
  instalarApiFalsa({
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/meses/*': {
      status: 200,
      corpo: {
        ...base,
        linhas: base.linhas.map((l) => (l.tipo === 'conta_fixa' ? { ...l, estado: 'a_conferir' } : l)),
      },
    },
  });

  render(<App />);

  const selo = await screen.findByText('a conferir');
  expect(selo.classList.contains('voce')).toBe(true);
  expect(screen.queryByText('a pagar')).toBeNull();
});

test('RN09 a parcela do mês e a fatura sem registro aparecem com o texto delas', async () => {
  const base = detalheDoMes();
  instalarApiFalsa({
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/meses/*': {
      status: 200,
      corpo: {
        ...base,
        linhas: [
          ...base.linhas,
          {
            tipo: 'parcela',
            descricao: 'Fone (1/3)',
            previsto_centavos: 3334,
            real_centavos: null,
            estado: 'previsto',
            ligado_a: 5,
          },
          {
            tipo: 'fatura_sem_registro',
            descricao: 'Fatura do Nubank',
            previsto_centavos: 5000,
            real_centavos: 5000,
            estado: 'a_conferir',
            ligado_a: 9,
          },
        ],
      },
    },
  });

  render(<App />);

  expect(await screen.findByText('Parcela do mês')).toBeTruthy();
  expect(screen.getByText('Pagamento da fatura sem compra registrada')).toBeTruthy();
  expect(screen.getByText('− R$ 33,34')).toBeTruthy();
});

const linhaDoDiaADia = async () => (await screen.findByText(/até agora$/)).closest('.item')?.textContent;

const comDiaADia = (conta: number, gasto: number) => {
  const mes = detalheDoMes({ dia_a_dia_centavos: conta });
  const linhas = mes.linhas.map((l) => (l.tipo === 'dia_a_dia' ? { ...l, real_centavos: gasto } : l));
  instalarApiFalsa({
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/meses/*': { status: 200, corpo: { ...mes, linhas } },
  });
};

test('RN04 a linha do dia a dia mostra o que pesa na conta do mês, não o reservado', async () => {
  comDiaADia(169032, 140000);
  render(<App />);
  expect(await linhaDoDiaADia()).toBe('Dia a diaR$ 1.400 gastos até agora− R$ 1.690,32');
});

test('estorno maior que o gasto aparece somando', async () => {
  comDiaADia(-10000, -10000);
  render(<App />);
  expect(await linhaDoDiaADia()).toBe('Dia a diaR$ 100 de volta até agora+ R$ 100');
});

test('RN03 a conta fixa excluída com o mês já pago aparece com o nome e o real, sem folha para abrir', async () => {
  const mes = detalheDoMes();
  const academia = {
    tipo: 'conta_fixa' as const,
    descricao: 'Academia',
    previsto_centavos: 9900,
    real_centavos: 9500,
    estado: 'real' as const,
    ligado_a: null,
  };
  instalarApiFalsa({
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/meses/*': { status: 200, corpo: { ...mes, linhas: [...mes.linhas, academia] } },
  });
  render(<App />);
  expect((await screen.findByText('Academia')).closest('.item')?.textContent).toBe('AcademiaPaga− R$ 95');
  expect(screen.queryByRole('button', { name: /Academia/ })).toBeNull();
  expect(screen.getByRole('button', { name: /Aluguel/ })).toBeTruthy();
});
