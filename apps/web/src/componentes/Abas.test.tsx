import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { App } from '../App';
import { SESSAO_ABERTA, detalheDoMes, erro, instalarApiFalsa } from '../teste/api-falsa';

test('as 4 abas do protótipo: abre em Seu ano e troca de tela pela barra', async () => {
  instalarApiFalsa({
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/meses/*': { status: 200, corpo: detalheDoMes() },
    'GET /api/v1/lancamentos*': { status: 200, corpo: { itens: [], proximo_cursor: null } },
    'GET /api/v1/categorias': { status: 200, corpo: [] },
    'GET /api/v1/cartoes': { status: 200, corpo: [] },
    'GET /api/v1/compras-parceladas': { status: 200, corpo: [] },
    'GET /api/v1/banco': {
      status: 503,
      corpo: erro('BANCO_FORA', 'O banco não está configurado neste servidor.'),
    },
  });
  render(<App />);
  await screen.findByText('R$ 420');

  const barra = screen.getByRole('navigation', { name: 'Telas' });
  const abas = ['Chat', 'Seu ano', 'Lançamentos', 'Mais'];
  expect(Array.from(barra.querySelectorAll('button')).map((b) => b.textContent)).toEqual(abas);
  expect(screen.getByRole('button', { name: 'Seu ano' }).getAttribute('aria-current')).toBe('page');

  fireEvent.click(screen.getByRole('button', { name: 'Chat' }));
  expect(screen.getByText('A revisão do dia aparece aqui quando o banco estiver ligado.')).toBeTruthy();
  expect(screen.queryByText('R$ 420')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Lançamentos' }));
  expect(await screen.findByText(/^Nada lançado em/)).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Mais' }));
  expect(await screen.findByText('Não configurado neste servidor')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Mais' }).getAttribute('aria-current')).toBe('page');
});
