import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import { App } from '../App';
import { SESSAO_ABERTA, type Rota, detalheDoMes, erro, instalarApiFalsa } from '../teste/api-falsa';

const SEM_SESSAO = { status: 401, corpo: erro('NAO_AUTENTICADO', 'Entre de novo.') };

/** Abre em Ajustes, com uma sessão que `sair` fecha. */
async function abrirAjustes(rotas: (sair: () => void) => Record<string, Rota>) {
  let aberta = true;
  window.history.replaceState(null, '', '/?aba=mais');
  const api = instalarApiFalsa({
    'GET /api/v1/sessao': () => (aberta ? SESSAO_ABERTA : SEM_SESSAO),
    'GET /api/v1/meses/*': { status: 200, corpo: detalheDoMes() },
    'GET /api/v1/banco': { status: 200, corpo: [] },
    'GET /api/v1/cartoes': { status: 200, corpo: [] },
    'GET /api/v1/compras-parceladas': { status: 200, corpo: [] },
    'GET /api/v1/configuracao': { status: 200, corpo: { horario_notificacao: '20:00', tema: 'sistema' } },
    ...rotas(() => (aberta = false)),
  });
  render(<App />);
  await screen.findByRole('heading', { name: 'Conta' });
  return api;
}

test('RNF13 "Sair" fecha esta sessão, volta ao Entrar e apaga o que estava guardado no aparelho', async () => {
  const api = await abrirAjustes((sair) => ({
    'DELETE /api/v1/sessao': () => {
      sair();
      return { status: 204 };
    },
  }));
  await waitFor(() => expect(localStorage.getItem('appfinanceiro-consultas')).toContain('"configuracao"'), {
    timeout: 3000,
  });

  fireEvent.click(screen.getByRole('button', { name: 'Sair' }));

  expect(await screen.findByRole('link', { name: 'Entrar com Google' })).toBeTruthy();
  expect(api.chamadas.filter((c) => c.metodo === 'DELETE').map((c) => c.caminho)).toEqual(['/api/v1/sessao']);
  // Na hora, sem esperar: quem sai e fecha a aba não deixa os dados.
  expect(localStorage.getItem('appfinanceiro-consultas') ?? '').not.toContain('"configuracao"');
});

test('RNF13 sessão fechada de outro aparelho apaga daqui o que estava guardado', async () => {
  let sairDeLonge = () => {};
  await abrirAjustes((sair) => {
    sairDeLonge = sair;
    return { 'GET /api/v1/dividas': SEM_SESSAO };
  });
  await waitFor(() => expect(localStorage.getItem('appfinanceiro-consultas')).toContain('"configuracao"'), {
    timeout: 3000,
  });

  sairDeLonge();
  // Voltar para o app relê as consultas: a sessão responde que acabou.
  fireEvent(window, new Event('visibilitychange'));
  fireEvent(document, new Event('visibilitychange'));

  expect(await screen.findByRole('link', { name: 'Entrar com Google' })).toBeTruthy();
  expect(localStorage.getItem('appfinanceiro-consultas') ?? '').not.toContain('"configuracao"');
});

test('RNF13 "Sair de todos os aparelhos" pede confirmação antes de fechar as sessões', async () => {
  const api = await abrirAjustes((sair) => ({
    'DELETE /api/v1/sessoes': () => {
      sair();
      return { status: 204 };
    },
  }));

  fireEvent.click(screen.getByRole('button', { name: 'Sair de todos os aparelhos' }));
  const folha = await screen.findByRole('dialog', { name: 'Sair de todos os aparelhos' });
  fireEvent.click(within(folha).getByRole('button', { name: 'Ficar' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(api.chamadas.some((c) => c.metodo === 'DELETE')).toBe(false);

  fireEvent.click(screen.getByRole('button', { name: 'Sair de todos os aparelhos' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Sair de todos' }));

  expect(await screen.findByRole('link', { name: 'Entrar com Google' })).toBeTruthy();
  expect(api.chamadas.filter((c) => c.metodo === 'DELETE').map((c) => c.caminho)).toEqual([
    '/api/v1/sessoes',
  ]);
});

test('sair que dá errado explica e deixa a pessoa onde está', async () => {
  await abrirAjustes(() => ({
    'DELETE /api/v1/sessao': { status: 500, corpo: erro('ERRO_INTERNO', 'Algo deu errado do nosso lado.') },
  }));

  fireEvent.click(screen.getByRole('button', { name: 'Sair' }));

  expect((await screen.findByRole('alert')).textContent).toBe('Algo deu errado do nosso lado.');
  expect(screen.getByRole('button', { name: 'Sair' })).toHaveProperty('disabled', false);
});
