import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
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

test('a tela que falha ao desenhar mostra o erro e deixa tentar de novo, em vez de ficar em branco', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  // Um número fora do inteiro seguro faz o formatarReais lançar: antes, a tela inteira sumia.
  let detalhe = detalheDoMes({ livre_centavos: 2 ** 53 + 8 });
  instalarApiFalsa({
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/meses/*': () => ({ status: 200, corpo: detalhe }),
  });

  render(<App />);

  expect((await screen.findByRole('alert')).textContent).toContain('Algo deu errado ao mostrar esta tela.');
  detalhe = detalheDoMes();
  fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
  expect(await screen.findByText('R$ 420')).toBeTruthy();
});

test('sem internet, "Tentar de novo" não joga fora o mês guardado', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  let detalhe = detalheDoMes({ livre_centavos: 2 ** 53 + 8 });
  instalarApiFalsa({
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/meses/*': () => ({ status: 200, corpo: detalhe }),
  });
  render(<App />);
  expect((await screen.findByRole('alert')).textContent).toContain('Algo deu errado ao mostrar esta tela.');
  await waitFor(() => expect(localStorage.getItem('appfinanceiro-consultas')).toContain('"mes"'), {
    timeout: 3000,
  });

  // Sem internet: tenta desenhar de novo com o guardado, que continua lá.
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  act(() => {
    window.dispatchEvent(new Event('offline'));
  });
  fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
  expect((await screen.findByRole('alert')).textContent).toContain('Algo deu errado ao mostrar esta tela.');
  expect(localStorage.getItem('appfinanceiro-consultas')).toContain('"mes"');

  // A internet voltou e o servidor manda o mês certo: o novo toma o lugar do guardado.
  online.mockReturnValue(true);
  act(() => {
    window.dispatchEvent(new Event('online'));
  });
  detalhe = detalheDoMes();
  fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
  expect(await screen.findByText('R$ 420')).toBeTruthy();
});
