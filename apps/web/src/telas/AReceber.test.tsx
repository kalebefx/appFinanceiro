import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { App } from '../App';
import {
  aReceber,
  CARTOES,
  detalheDoMes,
  instalarApiFalsa,
  lancamento,
  ROTAS_DA_S03,
  SESSAO_ABERTA,
  type Rota,
} from '../teste/api-falsa';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T12:00:00-03:00') });
});
afterEach(() => {
  vi.useRealTimers();
});

const CARNE = {
  id: 5,
  descricao: 'Sofá',
  cartao_id: null,
  categoria_id: null,
  numero_parcelas: 2,
  primeiro_mes: '2026-12',
  parcelas: [
    { numero: 1, mes: '2026-12', valor_centavos: 30000, paga: true, lancamento_id: 40 },
    { numero: 2, mes: '2027-01', valor_centavos: 30000, paga: false, lancamento_id: null },
  ],
};

function montar(rotas: Record<string, Rota> = {}) {
  const api = instalarApiFalsa({
    ...ROTAS_DA_S03,
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/cartoes': { status: 200, corpo: CARTOES },
    'GET /api/v1/compras-parceladas': { status: 200, corpo: [CARNE] },
    'GET /api/v1/banco': { status: 200, corpo: [] },
    'GET /api/v1/valores-a-receber': { status: 200, corpo: [aReceber()] },
    'POST /api/v1/valores-a-receber': { status: 201, corpo: { operacao_id: 120, item: aReceber() } },
    'PATCH /api/v1/valores-a-receber/6': { status: 200, corpo: { operacao_id: 121, item: aReceber() } },
    'POST /api/v1/baixas': { status: 201, corpo: { operacao_id: 122, item: lancamento({ id: 50 }) } },
    ...rotas,
  });
  render(<App />);
  return api;
}

async function abrirEmAjustes(nome: string, titulo: string, rotas?: Record<string, Rota>) {
  const api = montar(rotas);
  fireEvent.click(await screen.findByRole('button', { name: 'Ajustes' }));
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^${nome}`) }));
  await screen.findByRole('heading', { name: titulo });
  return api;
}

const preencher = (rotulo: string, valor: string) =>
  fireEvent.change(screen.getByLabelText(rotulo), { target: { value: valor } });
const corpoDe = (chamadas: { metodo: string; corpo: unknown }[], metodo: string) =>
  chamadas.find((c) => c.metodo === metodo)?.corpo;

test('RF52 cadastrar quem te deve, com o CPF só em números e o "conta como certo"', async () => {
  const { chamadas } = await abrirEmAjustes('A receber', 'A receber');
  fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }));
  preencher('Quem te deve', 'João');
  preencher('O que é', 'Som');
  preencher('Total (R$)', '600');
  preencher('Parcelas', '3');
  preencher('CPF ou CNPJ de quem deve (opcional)', '123');
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
  expect(await screen.findByText('Use os 11 números do CPF ou os 14 do CNPJ.')).toBeTruthy();
  preencher('CPF ou CNPJ de quem deve (opcional)', '987.654.321-00');
  fireEvent.click(screen.getByLabelText(/^Conta como certo/));
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
  expect(await screen.findByText('Som: 3 × R$ 200')).toBeTruthy();
  expect(corpoDe(chamadas, 'POST')).toEqual({
    pessoa: 'João',
    descricao: 'Som',
    motivo: null,
    documento: '98765432100',
    conta_como_certo: 1,
    numero_parcelas: 3,
    primeiro_mes: '2026-12',
    total_centavos: 60000,
  });
});

test('RN07 sem marcar, o valor novo não conta como certo', async () => {
  const { chamadas } = await abrirEmAjustes('A receber', 'A receber');
  fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }));
  preencher('Quem te deve', 'João');
  preencher('O que é', 'Som');
  preencher('Total (R$)', '600');
  preencher('Parcelas', '3');
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
  await screen.findByText('Som: 3 × R$ 200');
  expect(corpoDe(chamadas, 'POST')).toMatchObject({ conta_como_certo: 0, documento: null });
});

test('RN07 a folha mostra o que falta, e "Recebi" começa por esse valor', async () => {
  const { chamadas } = await abrirEmAjustes('A receber', 'A receber');
  fireEvent.click(await screen.findByText('Som'));
  const folha = within(screen.getByRole('dialog', { name: 'Som' }));
  expect(folha.getByText('faltam R$ 50')).toBeTruthy();
  fireEvent.click(folha.getByRole('button', { name: 'Recebi' }));
  expect((folha.getByLabelText('Valor (R$)') as HTMLInputElement).value).toBe('50');
  expect(folha.queryByLabelText('Forma de pagamento')).toBeNull();
  fireEvent.click(folha.getByRole('button', { name: 'Marcar como recebida' }));
  expect(await screen.findByText('Som: 1ª parcela recebida')).toBeTruthy();
  expect(corpoDe(chamadas, 'POST')).toEqual({
    tipo: 'valor_a_receber',
    id: 6,
    numero_parcela: 1,
    data: '2026-12-15',
    valor_centavos: 5000,
  });
});

test('RN07 editar manda só o que mudou: tirar o "conta como certo"', async () => {
  const { chamadas } = await abrirEmAjustes('A receber', 'A receber', {
    'GET /api/v1/valores-a-receber': { status: 200, corpo: [aReceber({ conta_como_certo: 1 })] },
  });
  fireEvent.click(await screen.findByText('Som'));
  fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
  fireEvent.click(screen.getByLabelText(/^Conta como certo/));
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
  expect(await screen.findByText('Som: salvo')).toBeTruthy();
  expect(corpoDe(chamadas, 'PATCH')).toEqual({ conta_como_certo: 0 });
});

test('RN09 o carnê marca a parcela que falta', async () => {
  const { chamadas } = await abrirEmAjustes('Parcelados', 'Parcelados');
  fireEvent.click(await screen.findByText('Sofá'));
  fireEvent.click(screen.getByRole('button', { name: 'Paguei esta parcela' }));
  fireEvent.click(screen.getByRole('button', { name: 'Marcar como paga' }));
  expect(await screen.findByText('Sofá: 2ª parcela paga')).toBeTruthy();
  expect(corpoDe(chamadas, 'POST')).toMatchObject({
    tipo: 'compra_parcelada',
    id: 5,
    numero_parcela: 2,
    valor_centavos: 30000,
    forma_pagamento: 'pix',
  });
});

test('RF53 e RN09 em Lançamentos, o Pix que entrou se liga a quem deve, e o gasto, ao carnê', async () => {
  const { chamadas } = montar({
    'GET /api/v1/meses/*': { status: 200, corpo: detalheDoMes() },
    'GET /api/v1/categorias': { status: 200, corpo: [] },
    'GET /api/v1/lancamentos*': {
      status: 200,
      corpo: {
        itens: [
          lancamento({ id: 21, descricao: 'PIX DO JOAO', sentido: 'entra', forma_pagamento: null }),
          lancamento({ id: 22, descricao: 'LOJA DO SOFA' }),
        ],
        proximo_cursor: null,
      },
    },
  });
  fireEvent.click(await screen.findByRole('button', { name: 'Lançamentos' }));
  for (const [lanc, botao, item, aviso] of [
    ['PIX DO JOAO', 'É de quem me deve', /^Som/, 'Ligado a Som: 1ª parcela, dezembro de 2026'],
    ['LOJA DO SOFA', 'É parcela de um carnê', /^Sofá/, 'Ligado ao carnê Sofá: 2ª parcela, janeiro de 2027'],
  ] as const) {
    fireEvent.click(await screen.findByText(lanc));
    fireEvent.click(await screen.findByRole('button', { name: botao }));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: item })));
    expect(await screen.findByText(aviso)).toBeTruthy();
  }
  expect(chamadas.filter((c) => c.metodo === 'POST').map((c) => c.corpo)).toEqual([
    { tipo: 'valor_a_receber', id: 6, lancamento_id: 21, numero_parcela: 1 },
    { tipo: 'compra_parcelada', id: 5, lancamento_id: 22, numero_parcela: 2 },
  ]);
});
