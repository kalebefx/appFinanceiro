import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { App } from '../App';
import { SESSAO_ABERTA, type Rota, detalheDoMes, erro, instalarApiFalsa } from '../teste/api-falsa';

async function abrirMais(rotas: Record<string, Rota>) {
  const api = instalarApiFalsa({
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/meses/*': { status: 200, corpo: detalheDoMes() },
    'GET /api/v1/banco': { status: 200, corpo: [] },
    'GET /api/v1/cartoes': { status: 200, corpo: [] },
    'GET /api/v1/compras-parceladas': { status: 200, corpo: [] },
    'GET /api/v1/configuracao': { status: 200, corpo: { horario_notificacao: '20:00', tema: 'sistema' } },
    ...rotas,
  });
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Ajustes' }));
  return api;
}

test('RF27 o horário da revisão muda pelo PATCH /configuracao, com Desfazer', async () => {
  const api = await abrirMais({
    'PATCH /api/v1/configuracao': { status: 200, corpo: { operacao_id: 80, item: {} } },
  });

  const horario = (await screen.findByLabelText('Horário')) as HTMLInputElement;
  await screen.findByDisplayValue('20:00');
  fireEvent.change(horario, { target: { value: '07:30' } });
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

  expect(await screen.findByText('A revisão avisa às 07:30')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Desfazer' })).toBeTruthy();
  const chamada = api.chamadas.find((c) => c.metodo === 'PATCH');
  expect(chamada?.corpo).toEqual({ horario_notificacao: '07:30' });
  expect(chamada?.cabecalhos.get('Chave-Comando')).toBeTruthy();
});

test('horário recusado pelo servidor mostra a mensagem', async () => {
  await abrirMais({
    'PATCH /api/v1/configuracao': { status: 400, corpo: erro('VALIDACAO', 'Horário fora do formato HH:MM.') },
  });

  await screen.findByDisplayValue('20:00');
  fireEvent.change(screen.getByLabelText('Horário'), { target: { value: '07:30' } });
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

  expect(await screen.findByText('Horário fora do formato HH:MM.')).toBeTruthy();
});

test('navegador sem notificação diz isso em vez de mostrar o botão', async () => {
  await abrirMais({});
  expect(await screen.findByText(/Este navegador não recebe notificações/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Ligar as notificações' })).toBeNull();
});
