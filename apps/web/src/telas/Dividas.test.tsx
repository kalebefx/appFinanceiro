import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { App } from '../App';
import {
  CARTOES,
  ROTAS_DA_S03,
  SESSAO_ABERTA,
  type Rota,
  divida,
  erro,
  instalarApiFalsa,
} from '../teste/api-falsa';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T12:00:00-03:00') });
});
afterEach(() => {
  vi.useRealTimers();
});

const PARCELAS = divida().parcelas;
/** A geladeira com a 1ª parcela já paga. */
const COM_UMA_PAGA = divida({
  parcelas: PARCELAS.map((p) => (p.numero === 1 ? { ...p, paga: true, lancamento_id: 31 } : p)),
});

function preencher(rotulo: string, valor: string) {
  fireEvent.change(screen.getByLabelText(rotulo), { target: { value: valor } });
}

async function abrirDividas(rotas: Record<string, Rota> = {}) {
  const api = instalarApiFalsa({
    ...ROTAS_DA_S03,
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/cartoes': { status: 200, corpo: CARTOES },
    'GET /api/v1/compras-parceladas': { status: 200, corpo: [] },
    'GET /api/v1/banco': { status: 200, corpo: [] },
    ...rotas,
  });
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Ajustes' }));
  fireEvent.click(await screen.findByRole('button', { name: /^Dívidas/ }));
  await screen.findByRole('heading', { name: 'Dívidas' });
  return api;
}

async function abrirGeladeira(rotas: Record<string, Rota> = {}) {
  const api = await abrirDividas(rotas);
  fireEvent.click(await screen.findByText('Geladeira'));
  return { ...api, folha: within(screen.getByRole('dialog', { name: 'Geladeira' })) };
}

const corpoDe = (chamadas: { metodo: string; corpo: unknown }[], metodo: string) =>
  chamadas.find((c) => c.metodo === metodo)?.corpo;

test('RF18 a lista mostra a quem deve, as parcelas do servidor e até quando vai', async () => {
  await abrirDividas();
  expect(await screen.findByText('Ana · 3x: R$ 33,34 + 2 × R$ 33,33 · até fevereiro de 2027')).toBeTruthy();
});

test('RF18 nova dívida pelo valor total, com os erros no campo', async () => {
  const { chamadas } = await abrirDividas({ 'GET /api/v1/dividas': { status: 200, corpo: [] } });
  expect(await screen.findByText('Nenhuma dívida por aqui.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }));
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
  expect(await screen.findByText('Diga a quem.')).toBeTruthy();
  expect(corpoDe(chamadas, 'POST')).toBeUndefined();

  preencher('A quem você deve', 'Ana');
  preencher('O que é', 'Geladeira');
  preencher('Total (R$)', '100');
  preencher('Parcelas', '3');
  preencher('Mês da 1ª parcela', '2026-12');
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

  expect(await screen.findByText('Geladeira: R$ 33,34 + 2 × R$ 33,33')).toBeTruthy();
  expect(corpoDe(chamadas, 'POST')).toEqual({
    pessoa: 'Ana',
    descricao: 'Geladeira',
    motivo: null,
    numero_parcelas: 3,
    total_centavos: 10000,
    primeiro_mes: '2026-12',
  });
});

test('RF18 editar manda só o que mudou, e mudar as parcelas leva o total junto', async () => {
  const { chamadas, folha } = await abrirGeladeira();
  fireEvent.click(folha.getByRole('button', { name: 'Editar' }));
  expect((folha.getByLabelText('Total (R$)') as HTMLInputElement).value).toBe('100');
  preencher('A quem você deve', 'Ana Paula');
  preencher('Parcelas', '4');
  fireEvent.click(folha.getByRole('button', { name: 'Salvar' }));

  await waitFor(() =>
    expect(corpoDe(chamadas, 'PATCH')).toEqual({
      pessoa: 'Ana Paula',
      numero_parcelas: 4,
      total_centavos: 10000,
    }),
  );
});

test('excluir uma dívida tem Desfazer', async () => {
  const { folha } = await abrirGeladeira();
  fireEvent.click(folha.getByRole('button', { name: 'Excluir' }));
  expect(await screen.findByText('Geladeira: dívida excluída')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Desfazer' })).toBeTruthy();
});

test('RF20 "Paguei esta parcela" começa na primeira em aberto e deixa escolher outra', async () => {
  const { chamadas, folha } = await abrirGeladeira({
    'GET /api/v1/dividas': { status: 200, corpo: [COM_UMA_PAGA] },
  });
  expect(folha.getByText('paga')).toBeTruthy();
  fireEvent.click(folha.getByRole('button', { name: 'Paguei esta parcela' }));
  const parcela = folha.getByLabelText('Parcela') as HTMLSelectElement;
  expect(Array.from(parcela.options).map((o) => o.text)).toEqual([
    '2ª · janeiro de 2027',
    '3ª · fevereiro de 2027',
  ]);
  expect((folha.getByLabelText('Valor (R$)') as HTMLInputElement).value).toBe('33,33');

  preencher('Parcela', '3');
  preencher('Valor (R$)', '35');
  fireEvent.click(folha.getByRole('button', { name: 'Marcar como paga' }));

  expect(await screen.findByText('Geladeira: 3ª parcela paga')).toBeTruthy();
  expect(corpoDe(chamadas, 'POST')).toEqual({
    tipo: 'divida',
    id: 2,
    numero_parcela: 3,
    data: '2026-12-15',
    valor_centavos: 3500,
    forma_pagamento: 'pix',
  });
});

test('RF20 com tudo pago, a dívida aparece quitada e sem "Paguei esta parcela"', async () => {
  const { folha } = await abrirGeladeira({
    'GET /api/v1/dividas': {
      status: 200,
      corpo: [divida({ parcelas: PARCELAS.map((p) => ({ ...p, paga: true, lancamento_id: p.numero })) })],
    },
  });
  expect(folha.getByText('Quitada.')).toBeTruthy();
  expect(folha.queryByRole('button', { name: 'Paguei esta parcela' })).toBeNull();
});

test('a parcela que o servidor recusa mostra o motivo na folha', async () => {
  const { folha } = await abrirGeladeira({
    'POST /api/v1/baixas': { status: 409, corpo: erro('CONFLITO', 'Essa parcela já foi paga.') },
  });
  fireEvent.click(folha.getByRole('button', { name: 'Paguei esta parcela' }));
  fireEvent.click(folha.getByRole('button', { name: 'Marcar como paga' }));
  expect((await folha.findByRole('alert')).textContent).toBe('Essa parcela já foi paga.');
});

test('sem conexão, a folha da dívida não deixa mudar', async () => {
  const { folha } = await abrirGeladeira();
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  act(() => void window.dispatchEvent(new Event('offline')));
  for (const nome of ['Paguei esta parcela', 'Editar', 'Excluir'])
    expect(folha.getByRole('button', { name: nome })).toHaveProperty('disabled', true);
  expect(folha.getByText('Sem conexão. Dá para mudar quando a internet voltar.')).toBeTruthy();
});
