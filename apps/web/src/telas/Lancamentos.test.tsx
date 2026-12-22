import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import { App } from '../App';
import {
  CARTOES,
  CATEGORIAS,
  ROTAS_DA_S03,
  SESSAO_ABERTA,
  type Rota,
  detalheDoMes,
  divida,
  erro,
  instalarApiFalsa,
  lancamento,
} from '../teste/api-falsa';

const DO_BANCO = lancamento({
  id: 11,
  origem: 'banco',
  descricao: 'PIX JOAO',
  categoria_id: null,
  conferido: 0,
  data: '2026-12-12',
});
const NO_CARTAO = lancamento({ id: 12, forma_pagamento: 'cartao', cartao_id: 3, descricao: 'Farmácia' });

async function abrirLancamentos(rotas: Record<string, Rota> = {}) {
  const api = instalarApiFalsa({
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/meses/*': { status: 200, corpo: detalheDoMes() },
    'GET /api/v1/categorias': { status: 200, corpo: CATEGORIAS },
    'GET /api/v1/cartoes': { status: 200, corpo: CARTOES },
    'GET /api/v1/lancamentos*': {
      status: 200,
      corpo: { itens: [DO_BANCO, NO_CARTAO, lancamento()], proximo_cursor: null },
    },
    ...rotas,
  });
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Lançamentos' }));
  await screen.findByText('PIX JOAO');
  return api;
}

test('lista o mês agrupada por dia, com a categoria, a forma e de onde veio', async () => {
  const { chamadas } = await abrirLancamentos();

  expect(chamadas.some((c) => /^\/api\/v1\/lancamentos\?mes=\d{4}-\d{2}$/.test(c.caminho))).toBe(true);
  expect(screen.getByRole('heading', { name: /12 de dezembro/ })).toBeTruthy();
  expect(screen.getByText('Sem categoria · Pix · veio do banco')).toBeTruthy();
  expect(await screen.findByText('Alimentação · Cartão Nubank · anotado à mão')).toBeTruthy();
  expect(screen.getAllByText('R$ 30')).toHaveLength(3);
});

test('RN03 filtro "a conferir" mostra só o que falta conferir, com a contagem', async () => {
  await abrirLancamentos();

  fireEvent.click(screen.getByRole('button', { name: 'A conferir (1)' }));

  expect(screen.getByText('PIX JOAO')).toBeTruthy();
  expect(screen.queryByText('Farmácia')).toBeNull();
  expect(screen.getByText('a conferir')).toBeTruthy();
});

test('trocar a categoria manda o PATCH e mostra o aviso com Desfazer', async () => {
  const { chamadas } = await abrirLancamentos({
    'PATCH /api/v1/lancamentos/11': { status: 200, corpo: { operacao_id: 40, item: {} } },
  });

  fireEvent.click(screen.getByText('PIX JOAO'));
  const folha = screen.getByRole('dialog', { name: 'PIX JOAO' });
  fireEvent.click(within(folha).getByRole('button', { name: 'Escolher categoria' }));
  fireEvent.click(within(folha).getByRole('button', { name: 'Transporte' }));

  expect(await screen.findByText('Categoria: Transporte')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Desfazer' })).toBeTruthy();
  expect(screen.queryByRole('dialog')).toBeNull();
  const patch = chamadas.find((c) => c.metodo === 'PATCH');
  expect(patch?.corpo).toEqual({ categoria_id: 2 });
  expect(patch?.cabecalhos.get('Chave-Comando')).toBeTruthy();
});

test('RN03 Conferir manda o comando e o lançamento já conferido não mostra o botão', async () => {
  const { chamadas } = await abrirLancamentos({
    'POST /api/v1/lancamentos/11/conferir': { status: 200, corpo: { operacao_id: 41 } },
  });

  fireEvent.click(screen.getByText('Mercado'));
  expect(screen.queryByRole('button', { name: 'Conferir' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

  fireEvent.click(screen.getByText('PIX JOAO'));
  fireEvent.click(screen.getByRole('button', { name: 'Conferir' }));

  expect(await screen.findByText('Conferido')).toBeTruthy();
  expect(chamadas.some((c) => c.metodo === 'POST' && c.caminho === '/api/v1/lancamentos/11/conferir')).toBe(
    true,
  );
});

test('Excluir do banco diz "tirado da conta"; o erro do servidor aparece na folha', async () => {
  await abrirLancamentos({
    'DELETE /api/v1/lancamentos/11': {
      status: 409,
      corpo: erro('CONFLITO', 'Esse lançamento já está fora da conta.'),
    },
    'DELETE /api/v1/lancamentos/10': { status: 200, corpo: { operacao_id: 42, item: null } },
  });

  fireEvent.click(screen.getByText('PIX JOAO'));
  fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
  expect(await screen.findByText('Esse lançamento já está fora da conta.')).toBeTruthy();
  expect(screen.getByRole('dialog')).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  fireEvent.click(screen.getByText('Mercado'));
  fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
  expect(await screen.findByText('Lançamento excluído')).toBeTruthy();
});

test('RF20 ligar um lançamento a uma parcela de dívida', async () => {
  const [primeira, ...outras] = divida().parcelas;
  const { chamadas } = await abrirLancamentos({
    'GET /api/v1/dividas': {
      status: 200,
      corpo: [
        divida({ parcelas: [{ ...primeira, paga: true, lancamento_id: 31 }, ...outras] }),
        divida({ id: 3, descricao: 'Sofá', parcelas: [{ ...primeira, paga: true, lancamento_id: 32 }] }),
      ],
    },
    'POST /api/v1/baixas': ROTAS_DA_S03['POST /api/v1/baixas'] as Rota,
  });

  fireEvent.click(screen.getByText('PIX JOAO'));
  const folha = within(screen.getByRole('dialog', { name: 'PIX JOAO' }));
  fireEvent.click(await folha.findByRole('button', { name: 'É parcela de uma dívida' }));
  // A dívida quitada não tem parcela para ligar.
  expect(folha.queryByText(/Sofá/)).toBeNull();
  fireEvent.click(folha.getByRole('button', { name: /^Geladeira/ }));

  expect(await screen.findByText('Ligado à dívida Geladeira: 2ª parcela, janeiro de 2027')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Desfazer' })).toBeTruthy();
  expect(chamadas.find((c) => c.metodo === 'POST')?.corpo).toEqual({
    tipo: 'divida',
    id: 2,
    lancamento_id: 11,
    numero_parcela: 2,
  });
});

test('RF20 o lançamento já ligado, ou sem dívida em aberto, não oferece ligar', async () => {
  const ligado = lancamento({ id: 12, descricao: 'Pago', ligacao_definida_por: 'pessoa' });
  await abrirLancamentos({
    'GET /api/v1/dividas': { status: 200, corpo: [divida()] },
    'GET /api/v1/lancamentos*': {
      status: 200,
      corpo: { itens: [DO_BANCO, ligado], proximo_cursor: null },
    },
  });
  fireEvent.click(screen.getByText('PIX JOAO'));
  expect(await screen.findByRole('button', { name: 'É parcela de uma dívida' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

  fireEvent.click(screen.getByText('Pago'));
  expect(screen.getByRole('button', { name: 'Excluir' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'É parcela de uma dívida' })).toBeNull();
});

test('excluir o gasto que pagou uma dívida ou um desejo relê os dois', async () => {
  const { chamadas } = await abrirLancamentos({
    'GET /api/v1/dividas': { status: 200, corpo: [divida()] },
    'DELETE /api/v1/lancamentos/10': { status: 200, corpo: { operacao_id: 42, item: null } },
  });
  fireEvent.click(screen.getByText('Mercado'));
  const lidas = () => chamadas.filter((c) => c.caminho === '/api/v1/dividas').length;
  await screen.findByRole('button', { name: 'É parcela de uma dívida' });
  const antes = lidas();
  fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
  await screen.findByText('Lançamento excluído');
  await waitFor(() => expect(lidas()).toBe(antes + 1));
});

test('trocar de mês busca a lista do outro mês', async () => {
  const { chamadas } = await abrirLancamentos();

  fireEvent.click(screen.getByRole('button', { name: 'Próximo mês' }));

  await waitFor(() =>
    expect(chamadas.filter((c) => c.caminho.startsWith('/api/v1/lancamentos?'))).toHaveLength(2),
  );
  const [primeira, segunda] = chamadas
    .filter((c) => c.caminho.startsWith('/api/v1/lancamentos?'))
    .map((c) => c.caminho.slice(-7));
  expect(segunda).not.toBe(primeira);
});

test('erro ao ler a lista aparece com "Tentar de novo"', async () => {
  instalarApiFalsa({
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/meses/*': { status: 200, corpo: detalheDoMes() },
    'GET /api/v1/categorias': { status: 200, corpo: CATEGORIAS },
    'GET /api/v1/cartoes': { status: 200, corpo: CARTOES },
    'GET /api/v1/lancamentos*': {
      status: 500,
      corpo: erro('ERRO_INTERNO', 'Algo deu errado do nosso lado.'),
    },
  });
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Lançamentos' }));

  expect(await screen.findByText('Algo deu errado do nosso lado.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
});
