import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { App } from '../App';
import { SESSAO_ABERTA, type Rota, detalheDoMes, erro, instalarApiFalsa } from '../teste/api-falsa';

const CONEXAO = {
  id: 1,
  banco_nome: 'Nubank',
  status_pluggy: 'LOGIN_ERROR',
  ultima_atualizacao_pluggy_em: '2026-12-15T09:02:00Z',
  autorizacao_vence_em: '2027-01-17T12:00:00Z',
  data_inicio: '2026-12-01',
  contas: [{ id: 7, tipo: 'conta', nome: 'Conta corrente', saldo_centavos: 125050, saldo_em: null }],
  ultima_busca: null,
};

async function abrirBanco(rotas: Record<string, Rota>) {
  const api = instalarApiFalsa({
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/meses/*': { status: 200, corpo: detalheDoMes() },
    'GET /api/v1/cartoes': { status: 200, corpo: [] },
    'GET /api/v1/compras-parceladas': { status: 200, corpo: [] },
    'GET /api/v1/banco/conexoes/1/renovar': { status: 200, corpo: { url: 'https://meu.pluggy.ai' } },
    ...rotas,
  });
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Ajustes' }));
  fireEvent.click(await screen.findByRole('button', { name: /Banco|Nubank/ }));
  return api;
}

test('RNF08 sem a Pluggy configurada, a tela diz isso e lembra que à mão continua', async () => {
  await abrirBanco({
    'GET /api/v1/banco': {
      status: 503,
      corpo: erro('BANCO_FORA', 'O banco não está configurado neste servidor.'),
    },
  });

  expect(await screen.findByText('O banco não está configurado neste servidor.')).toBeTruthy();
  expect(screen.getByText('Lançar à mão continua funcionando.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Ligar um banco' })).toBeNull();
});

test('o erro da última busca aparece uma vez só, mesmo com a conexão na tela', async () => {
  const falhou = {
    inicio_em: '2026-12-15T09:00:00Z',
    fim_em: null,
    resultado: 'falhou',
    erro: 'Pluggy fora',
  };
  await abrirBanco({
    'GET /api/v1/banco': { status: 200, corpo: [{ ...CONEXAO, ultima_busca: falhou }] },
    'GET /api/v1/estado': {
      status: 200,
      corpo: { ultima_busca: falhou, ultima_revisao: null, ultimo_backup: null, avisos: [] },
    },
  });

  expect(await screen.findByText('A última busca falhou: Pluggy fora')).toBeTruthy();
  expect(screen.getAllByText('A última busca falhou: Pluggy fora')).toHaveLength(1);
});

test('RF44 RF59 a conexão mostra a última atualização, o status, o saldo e o Renovar', async () => {
  await abrirBanco({ 'GET /api/v1/banco': { status: 200, corpo: [CONEXAO] } });

  expect(await screen.findByText('precisa entrar de novo')).toBeTruthy();
  expect(screen.getByText('15/12, 06:02')).toBeTruthy();
  expect(screen.getByText('01/12/2026')).toBeTruthy();
  expect(screen.getByText('R$ 1.250,50')).toBeTruthy();
  expect(screen.getByText(/A autorização vence dia 17\/01\/2027/)).toBeTruthy();
  const renovar = await screen.findByRole('link', { name: 'Renovar a autorização' });
  expect(renovar.getAttribute('href')).toBe('https://meu.pluggy.ai');
});

test('RF45 ligar um banco manda o id do item e a data, e o erro da Pluggy aparece', async () => {
  let tentativa = 0;
  const { chamadas } = await abrirBanco({
    'GET /api/v1/banco': { status: 200, corpo: [] },
    'POST /api/v1/banco/conexoes': () =>
      ++tentativa === 1
        ? {
            status: 404,
            corpo: erro('NAO_ENCONTRADO', 'Não achei esse banco no Meu Pluggy. Confira o id copiado.'),
          }
        : { status: 201, corpo: { operacao_id: 30, item: CONEXAO } },
  });

  fireEvent.click((await screen.findAllByRole('button', { name: 'Ligar um banco' }))[0]!);
  fireEvent.click(screen.getByRole('button', { name: 'Ligar' }));
  expect(await screen.findByText('Cole o id do banco copiado do Meu Pluggy.')).toBeTruthy();

  fireEvent.change(screen.getByLabelText('Id do banco no Meu Pluggy'), { target: { value: 'abc-123' } });
  fireEvent.change(screen.getByLabelText('Trazer lançamentos desde'), { target: { value: '2026-12-01' } });
  fireEvent.click(screen.getByRole('button', { name: 'Ligar' }));
  expect(await screen.findByText('Não achei esse banco no Meu Pluggy. Confira o id copiado.')).toBeTruthy();

  fireEvent.change(screen.getByLabelText('Id do banco no Meu Pluggy'), { target: { value: 'abc-124' } });
  fireEvent.click(screen.getByRole('button', { name: 'Ligar' }));
  expect(await screen.findByText('Nubank ligado')).toBeTruthy();
  expect(chamadas.filter((c) => c.metodo === 'POST').map((c) => c.corpo)).toEqual([
    { item_id_pluggy: 'abc-123', data_inicio: '2026-12-01' },
    { item_id_pluggy: 'abc-124', data_inicio: '2026-12-01' },
  ]);
});

const BUSCA_RODANDO = {
  ultima_busca: { inicio_em: '2026-12-16T09:00:00Z', fim_em: null, resultado: 'rodando', erro: null },
  ultima_revisao: null,
  ultimo_backup: null,
  avisos: [],
};

test('RF44 Atualizar agora pede a busca e avisa', async () => {
  const api = await abrirBanco({
    'GET /api/v1/banco': { status: 200, corpo: [CONEXAO] },
    'GET /api/v1/estado': {
      status: 200,
      corpo: {
        ...BUSCA_RODANDO,
        ultima_busca: { ...BUSCA_RODANDO.ultima_busca, resultado: 'ok', fim_em: '2026-12-16T09:01:00Z' },
      },
    },
    'POST /api/v1/banco/atualizar': { status: 202, corpo: { execucao_id: 4 } },
  });

  fireEvent.click(await screen.findByRole('button', { name: 'Atualizar agora' }));

  expect(await screen.findByText('Buscando no banco')).toBeTruthy();
  expect(api.chamadas.some((c) => c.metodo === 'POST' && c.caminho === '/api/v1/banco/atualizar')).toBe(true);
});

test('Atualizar agora com busca rodando mostra a mensagem do CONFLITO', async () => {
  await abrirBanco({
    'GET /api/v1/banco': { status: 200, corpo: [CONEXAO] },
    'GET /api/v1/estado': {
      status: 200,
      corpo: {
        ...BUSCA_RODANDO,
        ultima_busca: { ...BUSCA_RODANDO.ultima_busca, resultado: 'ok', fim_em: '2026-12-16T09:01:00Z' },
      },
    },
    'POST /api/v1/banco/atualizar': {
      status: 409,
      corpo: erro('CONFLITO', 'Já estou buscando no banco. Espere terminar.'),
    },
  });

  fireEvent.click(await screen.findByRole('button', { name: 'Atualizar agora' }));

  expect(await screen.findByText('Já estou buscando no banco. Espere terminar.')).toBeTruthy();
});

test('com a busca rodando, o botão espera e diz que está buscando', async () => {
  await abrirBanco({
    'GET /api/v1/banco': { status: 200, corpo: [CONEXAO] },
    'GET /api/v1/estado': { status: 200, corpo: BUSCA_RODANDO },
  });

  const botao = await screen.findByRole('button', { name: 'Buscando…' });
  expect((botao as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByText('buscando agora')).toBeTruthy();
});
