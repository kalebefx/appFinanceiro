import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, test } from 'vitest';
import { App } from '../App';
import {
  CATEGORIAS,
  SESSAO_ABERTA,
  type Rota,
  detalheDoMes,
  erro,
  instalarApiFalsa,
} from '../teste/api-falsa';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function preencher(rotulo: string, valor: string) {
  fireEvent.change(screen.getByLabelText(rotulo), { target: { value: valor } });
}

async function abrirMes(rotas: Record<string, Rota>) {
  const api = instalarApiFalsa({
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/meses/*': { status: 200, corpo: detalheDoMes() },
    'GET /api/v1/categorias': { status: 200, corpo: CATEGORIAS },
    ...rotas,
  });
  render(<App />);
  await screen.findByText('R$ 420');
  fireEvent.click(screen.getByRole('button', { name: 'Novo' }));
  return api;
}

test('salvar gasto manda Chave-Comando e mostra Desfazer', async () => {
  // O "servidor" recalcula a sobra: o gasto de R$ 40 tira R$ 40 do livre, e o Desfazer devolve.
  let livre = 42000;
  const { chamadas } = await abrirMes({
    'GET /api/v1/meses/*': () => ({ status: 200, corpo: detalheDoMes({ livre_centavos: livre }) }),
    'POST /api/v1/lancamentos': () => {
      livre = 38000;
      return { status: 201, corpo: { operacao_id: 7, item: { id: 50 } } };
    },
    'POST /api/v1/operacoes/7/desfazer': () => {
      livre = 42000;
      return { status: 200, corpo: { operacao_id: 8 } };
    },
  });

  fireEvent.click(screen.getByRole('button', { name: 'Gasto' }));
  await screen.findByRole('option', { name: 'Alimentação' });
  preencher('O que foi', 'Mercado');
  preencher('Valor (R$)', '40');
  preencher('Categoria', '1');
  preencher('Forma de pagamento', 'pix');
  fireEvent.click(screen.getByRole('button', { name: 'Anotar' }));

  expect(await screen.findByText('Gasto anotado')).toBeTruthy();
  expect(await screen.findByText('R$ 380')).toBeTruthy();
  const post = chamadas.find((c) => c.metodo === 'POST' && c.caminho === '/api/v1/lancamentos');
  expect(post?.cabecalhos.get('Chave-Comando')).toMatch(UUID);
  expect(post?.corpo).toEqual({
    sentido: 'sai',
    valor_centavos: 4000,
    data: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    descricao: 'Mercado',
    categoria_id: 1,
    forma_pagamento: 'pix',
  });

  fireEvent.click(screen.getByRole('button', { name: 'Desfazer' }));

  expect(await screen.findByText('Desfeito')).toBeTruthy();
  expect(await screen.findByText('R$ 420')).toBeTruthy();
  const desfazer = chamadas.find((c) => c.caminho === '/api/v1/operacoes/7/desfazer');
  expect(desfazer?.cabecalhos.get('Chave-Comando')).toMatch(UUID);
  expect(desfazer?.cabecalhos.get('Chave-Comando')).not.toBe(post?.cabecalhos.get('Chave-Comando'));
});

test('valor fora do formato avisa no campo sem chamar o servidor', async () => {
  const { chamadas } = await abrirMes({});

  fireEvent.click(screen.getByRole('button', { name: 'Gasto' }));
  await screen.findByRole('option', { name: 'Alimentação' });
  preencher('O que foi', 'Mercado');
  preencher('Valor (R$)', '40 reais');
  fireEvent.click(screen.getByRole('button', { name: 'Anotar' }));

  expect(await screen.findByText('Use o formato 19,90.')).toBeTruthy();
  expect(chamadas.some((c) => c.metodo === 'POST')).toBe(false);
});

test('erro de validação do servidor aparece no campo', async () => {
  await abrirMes({
    'POST /api/v1/lancamentos': {
      status: 400,
      corpo: erro('VALIDACAO', 'Confira o que está marcado.', { descricao: 'Diga o que foi.' }),
    },
  });

  fireEvent.click(screen.getByRole('button', { name: 'Gasto' }));
  await screen.findByRole('option', { name: 'Alimentação' });
  preencher('O que foi', 'Mercado');
  preencher('Valor (R$)', '40');
  fireEvent.click(screen.getByRole('button', { name: 'Anotar' }));

  expect(await screen.findByText('Diga o que foi.')).toBeTruthy();
  expect(screen.getByText('Confira o que está marcado.')).toBeTruthy();
});

test('RF01 cadastra salário certo com janela do dia 1 ao 5', async () => {
  const { chamadas } = await abrirMes({
    'POST /api/v1/entradas': { status: 201, corpo: { operacao_id: 3, item: { id: 1 } } },
  });

  fireEvent.click(screen.getByRole('button', { name: 'Entrada' }));
  preencher('Nome', 'Salário');
  preencher('Valor (R$)', '3.000');
  preencher('Cai do dia', '1');
  preencher('Até o dia', '5');
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

  expect(await screen.findByText('Entrada salva')).toBeTruthy();
  const post = chamadas.find((c) => c.metodo === 'POST' && c.caminho === '/api/v1/entradas');
  expect(post?.corpo).toEqual({
    nome: 'Salário',
    tipo: 'salario',
    valor_centavos: 300000,
    certeza: 'certa',
    recorrente: 1,
    dia_inicio: 1,
    dia_fim: 5,
  });
});

test('RF07 cadastra conta fixa com vencimento', async () => {
  const { chamadas } = await abrirMes({
    'POST /api/v1/contas-fixas': { status: 201, corpo: { operacao_id: 4, item: { id: 2 } } },
  });

  fireEvent.click(screen.getByRole('button', { name: 'Conta fixa' }));
  preencher('Nome', 'Internet');
  preencher('Tipo', 'internet_telefone');
  preencher('Valor (R$)', '110');
  preencher('Vence dia', '15');
  fireEvent.click(screen.getByLabelText(/O valor varia/));
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

  await waitFor(() => expect(chamadas.some((c) => c.caminho === '/api/v1/contas-fixas')).toBe(true));
  const post = chamadas.find((c) => c.metodo === 'POST' && c.caminho === '/api/v1/contas-fixas');
  expect(post?.corpo).toEqual({
    nome: 'Internet',
    tipo: 'internet_telefone',
    valor_centavos: 11000,
    valor_varia: 1,
    dia_vencimento: 15,
  });
  expect(await screen.findByText('Conta fixa salva')).toBeTruthy();
});

test('sem categoria de gasto diz isso em vez de travar', async () => {
  await abrirMes({ 'GET /api/v1/categorias': { status: 200, corpo: [] } });

  fireEvent.click(screen.getByRole('button', { name: 'Gasto' }));

  expect(await screen.findByText('Nenhuma categoria de gasto cadastrada.')).toBeTruthy();
});

test('o "voltar" do Android ou do navegador fecha a folha Novo e fica no app', async () => {
  await abrirMes({});
  expect(screen.getByRole('dialog', { name: 'Novo' })).toBeTruthy();

  window.history.back();

  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Novo' })).toBeNull());
  expect(screen.getByText('R$ 420')).toBeTruthy();
});

test('fechar a folha pela tela também tira a folha do histórico', async () => {
  instalarApiFalsa({
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/meses/*': { status: 200, corpo: detalheDoMes() },
  });
  // Uma casa conhecida no histórico, para ver que fechar volta exatamente para ela.
  window.history.pushState({ casa: 'antes do Novo' }, '');
  render(<App />);
  await screen.findByText('R$ 420');

  fireEvent.click(screen.getByRole('button', { name: 'Novo' }));
  expect((window.history.state as { novo?: boolean } | null)?.novo).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));

  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Novo' })).toBeNull());
  await waitFor(() => expect(window.history.state).toEqual({ casa: 'antes do Novo' }));
});
