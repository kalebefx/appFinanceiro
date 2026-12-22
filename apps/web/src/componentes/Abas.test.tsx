import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { App } from '../App';
import { SESSAO_ABERTA, detalheDoMes, erro, instalarApiFalsa } from '../teste/api-falsa';

test('as 4 abas do protótipo: abre no Chat e troca de tela pela barra', async () => {
  instalarApiFalsa({
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/estado': {
      status: 200,
      corpo: { ultima_busca: null, ultima_revisao: null, ultimo_backup: null, avisos: [] },
    },
    'GET /api/v1/revisao*': { status: 200, corpo: { feito: [], perguntas: [], ia_pausada: false } },
    'GET /api/v1/configuracao': { status: 200, corpo: { horario_notificacao: '20:00', tema: 'sistema' } },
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
  expect(await screen.findByText('Nada para conferir hoje.')).toBeTruthy();

  const barra = screen.getByRole('navigation', { name: 'Telas' });
  const abas = ['Chat', 'Seu ano', 'Lançamentos', 'Ajustes'];
  expect(Array.from(barra.querySelectorAll('button')).map((b) => b.textContent)).toEqual(abas);
  expect(screen.getByRole('button', { name: 'Chat' }).getAttribute('aria-current')).toBe('page');

  fireEvent.click(screen.getByRole('button', { name: 'Seu ano' }));
  expect(await screen.findByText('cabe')).toBeTruthy();
  expect(screen.queryByText('Nada para conferir hoje.')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Lançamentos' }));
  expect(await screen.findByText(/^Nada lançado em/)).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Ajustes' }));
  expect(await screen.findByText('Não configurado neste servidor')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Ajustes' }).getAttribute('aria-current')).toBe('page');
});

test('RF27 a notificação tocada com o app aberto vai para a revisão sem recarregar', async () => {
  const avisos = new EventTarget();
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: avisos });
  try {
    window.history.replaceState(null, '', '/?aba=mais');
    instalarApiFalsa({
      'GET /api/v1/sessao': SESSAO_ABERTA,
      'GET /api/v1/revisao*': { status: 200, corpo: { feito: [], perguntas: [], ia_pausada: false } },
    });
    render(<App />);
    await screen.findByRole('navigation', { name: 'Telas' });
    expect(screen.queryByText('Nada para conferir hoje.')).toBeNull();

    act(() => {
      avisos.dispatchEvent(new MessageEvent('message', { data: { abrir: 'http://localhost/?aba=revisao' } }));
    });

    expect(await screen.findByText('Nada para conferir hoje.')).toBeTruthy();
  } finally {
    Reflect.deleteProperty(navigator, 'serviceWorker');
  }
});
