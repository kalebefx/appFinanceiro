import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { App } from './App';
import { SESSAO_ABERTA, detalheDoMes, erro, instalarApiFalsa } from './teste/api-falsa';

const SEM_SESSAO = { status: 401, corpo: erro('NAO_AUTENTICADO', 'Entre de novo.') };

test('RNF13 sem sessão abre o Entrar, e o botão do Google é um link comum para o servidor', async () => {
  const { chamadas } = instalarApiFalsa({ 'GET /api/v1/sessao': SEM_SESSAO });

  render(<App />);

  const entrar = await screen.findByRole('link', { name: 'Entrar com Google' });
  expect(entrar.getAttribute('href')).toBe('/api/v1/sessao/google');
  expect(screen.queryByLabelText('Senha')).toBeNull();
  expect(screen.queryByRole('alert')).toBeNull();
  // Só a pergunta "tem sessão?": quem fala com o Google é a página, nunca um fetch.
  expect(chamadas.map((c) => c.caminho)).toEqual(['/api/v1/sessao']);
});

test.each([
  ['recusado', /não é a do dono deste servidor/],
  ['cancelado', /A entrada foi cancelada/],
  ['falhou', /Não deu para confirmar com o Google/],
  ['desligado', /ainda não está ligada neste servidor/],
  ['outra-coisa', /Não deu para confirmar com o Google/],
])('RNF13 a volta do Google com "%s" vira mensagem, e o parâmetro sai da URL', async (motivo, mensagem) => {
  window.history.replaceState(null, '', `/?entrar=${motivo}&aba=mais`);
  instalarApiFalsa({ 'GET /api/v1/sessao': SEM_SESSAO });

  render(<App />);

  expect((await screen.findByRole('alert')).textContent).toMatch(mensagem);
  expect(window.location.search).toBe('?aba=mais');
  expect(screen.getByRole('link', { name: 'Entrar com Google' })).toBeTruthy();
});

test('sem conexão, o Entrar avisa e o botão fica desligado', async () => {
  instalarApiFalsa({ 'GET /api/v1/sessao': SEM_SESSAO });
  render(<App />);
  await screen.findByRole('link', { name: 'Entrar com Google' });

  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  act(() => {
    window.dispatchEvent(new Event('offline'));
  });

  expect(screen.getByText('Sem conexão. Entre quando a internet voltar.')).toBeTruthy();
  expect(screen.queryByRole('link', { name: 'Entrar com Google' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Entrar com Google' })).toHaveProperty('disabled', true);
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
