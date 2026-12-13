import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { App } from './App';
import { SESSAO_ABERTA, detalheDoMes, erro, instalarApiFalsa } from './teste/api-falsa';

test('RNF13 sem sessão abre o Entrar e a senha certa mostra o mês', async () => {
  let logado = false;
  const { chamadas } = instalarApiFalsa({
    'GET /api/v1/sessao': () =>
      logado ? SESSAO_ABERTA : { status: 401, corpo: erro('NAO_AUTENTICADO', 'Entre de novo.') },
    'POST /api/v1/sessao': () => {
      logado = true;
      return { status: 204 };
    },
    'GET /api/v1/meses/*': { status: 200, corpo: detalheDoMes() },
  });

  render(<App />);
  fireEvent.change(await screen.findByLabelText('Senha'), { target: { value: 'uma senha comprida' } });
  fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));

  expect(await screen.findByText('R$ 420')).toBeTruthy();
  const post = chamadas.find((c) => c.metodo === 'POST' && c.caminho === '/api/v1/sessao');
  expect(post?.corpo).toEqual({ senha: 'uma senha comprida', aparelho: expect.any(String) });
});

test('RNF13 senha errada mostra a mensagem do servidor', async () => {
  instalarApiFalsa({
    'GET /api/v1/sessao': { status: 401, corpo: erro('NAO_AUTENTICADO', 'Entre de novo.') },
    'POST /api/v1/sessao': { status: 401, corpo: erro('NAO_AUTENTICADO', 'Senha errada.') },
  });

  render(<App />);
  fireEvent.change(await screen.findByLabelText('Senha'), { target: { value: 'errada' } });
  fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));

  expect(await screen.findByText('Senha errada.')).toBeTruthy();
});

test('RNF13 login aceito mas sessão não guardada avisa e libera o botão', async () => {
  instalarApiFalsa({
    'GET /api/v1/sessao': { status: 401, corpo: erro('NAO_AUTENTICADO', 'Entre de novo.') },
    'POST /api/v1/sessao': { status: 204 },
  });

  render(<App />);
  fireEvent.change(await screen.findByLabelText('Senha'), { target: { value: 'uma senha comprida' } });
  fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));

  expect(await screen.findByText(/não guardou a sessão/)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Entrar' })).toHaveProperty('disabled', false);
});

test('senha vazia pede a senha sem chamar o servidor', async () => {
  const { chamadas } = instalarApiFalsa({
    'GET /api/v1/sessao': { status: 401, corpo: erro('NAO_AUTENTICADO', 'Entre de novo.') },
  });

  render(<App />);
  await screen.findByLabelText('Senha');
  fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));

  expect(await screen.findByText('Digite a senha.')).toBeTruthy();
  expect(chamadas.some((c) => c.metodo === 'POST')).toBe(false);
});
