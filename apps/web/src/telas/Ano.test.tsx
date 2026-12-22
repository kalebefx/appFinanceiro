import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { App } from '../App';
import {
  CARTOES,
  ROTAS_DA_S03,
  SESSAO_ABERTA,
  type Rota,
  abrirEmSeuAno,
  desejo,
  detalheDoMes,
  erro,
  instalarApiFalsa,
  resumosDoAno,
} from '../teste/api-falsa';

beforeEach(() => {
  // As respostas falsas começam em dezembro de 2026: o relógio também.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T12:00:00-03:00') });
  abrirEmSeuAno();
});
afterEach(() => {
  vi.useRealTimers();
});

const ANO = resumosDoAno({
  '2027-02': { livre_centavos: 8000, situacao: 'apertado' },
  '2027-03': { livre_centavos: -5000, situacao: 'negativo', desejos_centavos: 200000 },
});

async function abrirAno(rotas: Record<string, Rota> = {}) {
  const api = instalarApiFalsa({
    ...ROTAS_DA_S03,
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/cartoes': { status: 200, corpo: CARTOES },
    'GET /api/v1/meses': { status: 200, corpo: ANO },
    'GET /api/v1/meses/*': ({ caminho }) => {
      const mes = caminho.slice(-7);
      const resumo = ANO.find((m) => m.mes === mes);
      return { status: 200, corpo: { ...detalheDoMes(), ...resumo } };
    },
    ...rotas,
  });
  const tela = render(<App />);
  await screen.findByRole('heading', { name: 'Seu ano' });
  return { ...api, ...tela };
}

const barras = async () => within(await screen.findByRole('group', { name: 'Os 12 meses' }));

test('RF21 mostra 12 meses a partir do atual, e tocar num mês abre a conta dele', async () => {
  const { chamadas } = await abrirAno();

  const meses = (await barras()).getAllByRole('button');
  expect(meses).toHaveLength(12);
  expect(meses[0]?.getAttribute('aria-label')).toBe('Dezembro de 2026: livres R$ 420, cabe');
  expect(meses[0]?.getAttribute('aria-pressed')).toBe('true');
  expect(meses[11]?.getAttribute('aria-label')).toMatch(/^Novembro de 2027/);
  expect(await screen.findByText('este mês')).toBeTruthy();

  fireEvent.click(meses[2] as HTMLElement);

  expect(await screen.findByRole('heading', { name: 'Fevereiro de 2027' })).toBeTruthy();
  expect(await screen.findByText('R$ 80')).toBeTruthy();
  expect(screen.queryByText('este mês')).toBeNull();
  expect(meses[2]?.getAttribute('aria-pressed')).toBe('true');
  expect(meses[0]?.getAttribute('aria-pressed')).toBe('false');
  expect(chamadas.some((c) => c.caminho === '/api/v1/meses/2027-02')).toBe(true);
});

test('RF21 o mês negativo diz quanto falta e não usa vermelho na barra', async () => {
  await abrirAno();

  const marco = (await barras()).getByRole('button', { name: /^Março/ });
  expect(marco.getAttribute('aria-label')).toBe('Março de 2027: faltam R$ 50, ajustar, com desejo');
  expect(marco.querySelector('.barra')?.className).toBe('barra falta');
  expect(marco.querySelector('.teto')).toBeNull();
  expect(marco.querySelector('.ponto')).toBeTruthy();
  // Só o apertado é âmbar, e o mês sem desejo não tem ponto.
  const fevereiro = (await barras()).getByRole('button', { name: /^Fevereiro/ });
  expect(fevereiro.querySelector('.barra')?.className).toBe('barra aperta');
  expect(fevereiro.querySelector('.ponto')).toBeNull();
});

test('RF20 RF22 a conta do mês traz as linhas da dívida e do desejo', async () => {
  const base = detalheDoMes();
  const linha = { previsto_centavos: 3333, real_centavos: null, estado: 'previsto' as const, ligado_a: 2 };
  await abrirAno({
    'GET /api/v1/meses/*': {
      status: 200,
      corpo: {
        ...base,
        linhas: [
          ...base.linhas,
          { ...linha, tipo: 'divida', descricao: 'Geladeira (1/3)' },
          { ...linha, tipo: 'desejo', descricao: 'Tênis', previsto_centavos: 30000 },
        ],
      },
    },
  });

  expect(await screen.findByText('Geladeira (1/3)')).toBeTruthy();
  expect(screen.getByText('Parcela do mês')).toBeTruthy();
  expect(screen.getByText('Desejo planejado')).toBeTruthy();
  expect(screen.getByText('− R$ 300')).toBeTruthy();
});

test('RF22 a lista mostra cabe, apertado e não cabe, com o motivo do servidor', async () => {
  await abrirAno({
    'GET /api/v1/desejos': {
      status: 200,
      corpo: [
        desejo(),
        desejo({
          id: 2,
          descricao: 'Cadeira',
          mes: '2027-04',
          numero_parcelas: 3,
          valor_parcela_centavos: 30000,
          primeira_parcela_centavos: 30000,
          cabe: { resposta: 'apertado', mes_que_aperta: '2027-05', motivo: 'fica apertado em maio de 2027' },
        }),
        desejo({
          id: 3,
          descricao: 'Moto',
          mes: '2027-06',
          cabe: { resposta: 'nao_cabe', mes_que_aperta: '2027-06', motivo: 'Junho de 2027 não aguenta' },
        }),
        desejo({ id: 4, descricao: 'Fone', situacao: 'comprado', cabe: null }),
      ],
    },
  });

  const lista = within(await screen.findByRole('region', { name: 'Desejos' }));
  const item = async (nome: string) =>
    within((await lista.findByText(nome)).closest('button') as HTMLElement);
  expect((await item('TV')).getByText('cabe').className).toBe('selo');
  expect((await item('TV')).getByText('R$ 2.000 à vista').parentElement?.textContent).toBe(
    'Março de 2027 · R$ 2.000 à vista',
  );
  expect((await item('Cadeira')).getByText('apertado').className).toBe('selo warn');
  expect((await item('Cadeira')).getByText('3 × R$ 300')).toBeTruthy();
  expect((await item('Cadeira')).getByText('fica apertado em maio de 2027')).toBeTruthy();
  expect((await item('Moto')).getByText('não cabe').className).toBe('selo bad');
  expect(lista.queryByText('Fone')).toBeNull();
});

test('desejo de um mês que passou aparece pedindo outro mês', async () => {
  await abrirAno({
    'GET /api/v1/desejos': {
      status: 200,
      corpo: [desejo({ mes: '2026-11', mes_passou: true, cabe: null })],
    },
  });

  expect(await screen.findByText('o mês passou')).toBeTruthy();
  fireEvent.click(screen.getByText('TV'));

  const folha = within(await screen.findByRole('dialog', { name: 'TV' }));
  expect(folha.getByRole('heading', { name: 'Mudar TV de mês' })).toBeTruthy();
  expect(await folha.findByText('Janeiro de 2027')).toBeTruthy();
});

test('sem conexão, Novo desejo fica desligado', async () => {
  await abrirAno();
  const adicionar = await screen.findByRole('button', { name: 'Adicionar desejo' });
  expect(adicionar).toHaveProperty('disabled', false);

  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  act(() => void window.dispatchEvent(new Event('offline')));

  expect(adicionar).toHaveProperty('disabled', true);
  expect(screen.getByText('Sem conexão. Mostrando os últimos dados.')).toBeTruthy();
  fireEvent.click(await screen.findByText('TV'));
  const folha = within(await screen.findByRole('dialog', { name: 'TV' }));
  for (const nome of ['Comprei', 'Mudar de mês', 'Desistir'])
    expect(folha.getByRole('button', { name: nome })).toHaveProperty('disabled', true);
  expect(folha.getByText('Sem conexão. Dá para mudar quando a internet voltar.')).toBeTruthy();
});

const MES_ZERADO = {
  entradas_certas_centavos: 0,
  fixas_centavos: 0,
  dia_a_dia_centavos: 0,
  desejos_centavos: 0,
  livre_centavos: 0,
  situacao: 'apertado',
};

test('sem nada cadastrado, o ano não desenha 12 meses zerados: só pede o cadastro', async () => {
  await abrirAno({
    'GET /api/v1/meses': { status: 200, corpo: ANO.map((m) => ({ ...m, ...MES_ZERADO })) },
    'GET /api/v1/meses/*': { status: 200, corpo: detalheDoMes({ linhas: [] }) },
  });
  expect(
    await screen.findByText('Cadastre o salário e as contas fixas para ver a sobra do mês.'),
  ).toBeTruthy();
  await waitFor(() => expect(screen.queryByText('Carregando o ano…')).toBeNull());
  expect(screen.queryByRole('group', { name: 'Os 12 meses' })).toBeNull();
});

test('RF21 conta que fecha em zero nos 12 meses continua no gráfico: zero de sobra não é falta de cadastro', async () => {
  await abrirAno({
    'GET /api/v1/meses': {
      status: 200,
      corpo: ANO.map((m) => ({ ...m, desejos_centavos: 0, livre_centavos: 0, situacao: 'apertado' })),
    },
  });
  const meses = (await barras()).getAllByRole('button');
  expect(meses).toHaveLength(12);
  expect(meses[0]?.getAttribute('aria-label')).toBe('Dezembro de 2026: livres R$ 0, apertado');
});

test('quando os 12 meses não chegam, o erro aparece e o mês continua na tela', async () => {
  let falha = true;
  await abrirAno({
    'GET /api/v1/meses': () =>
      falha
        ? { status: 500, corpo: erro('ERRO_INTERNO', 'A conta do ano falhou. Tente de novo.') }
        : { status: 200, corpo: ANO },
  });

  expect(await screen.findByText('A conta do ano falhou. Tente de novo.')).toBeTruthy();
  expect(await screen.findByText('R$ 420')).toBeTruthy();
  falha = false;
  fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
  await waitFor(async () => expect((await barras()).getAllByRole('button')).toHaveLength(12));
});
