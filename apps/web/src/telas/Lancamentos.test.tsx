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

async function abrirEditar(nome: string) {
  fireEvent.click(screen.getByText(nome));
  const folha = within(screen.getByRole('dialog', { name: nome }));
  fireEvent.click(folha.getByRole('button', { name: 'Editar' }));
  return folha;
}
const preencher = (rotulo: string, valor: string) =>
  fireEvent.change(screen.getByLabelText(rotulo), { target: { value: valor } });

test('RF10 editar o lançamento manda só o que mudou e mostra Desfazer', async () => {
  const { chamadas } = await abrirLancamentos({
    'PATCH /api/v1/lancamentos/10': { status: 200, corpo: { operacao_id: 43, item: lancamento() } },
  });
  const folha = await abrirEditar('Mercado');
  expect(screen.getByLabelText('O que foi')).toHaveProperty('value', 'Mercado');
  expect(screen.getByLabelText('Valor (R$)')).toHaveProperty('value', '30');
  expect(screen.getByLabelText('Data')).toHaveProperty('value', '2026-12-10');
  expect(screen.getByLabelText('Forma de pagamento')).toHaveProperty('value', 'pix');
  preencher('Valor (R$)', '35,90');
  preencher('O que foi', 'Feira');
  fireEvent.click(folha.getByRole('button', { name: 'Salvar' }));

  expect(await screen.findByText('Lançamento corrigido')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Desfazer' })).toBeTruthy();
  expect(chamadas.find((c) => c.metodo === 'PATCH')?.corpo).toEqual({
    valor_centavos: 3590,
    descricao: 'Feira',
  });
});

test('RF11 trocar a forma para cartão pede qual, e o aviso diz o mês em que passou a contar', async () => {
  const { chamadas } = await abrirLancamentos({
    'PATCH /api/v1/lancamentos/10': {
      status: 200,
      corpo: { operacao_id: 44, item: lancamento({ cartao_id: 3, mes_caixa: '2027-01' }) },
    },
  });
  const folha = await abrirEditar('Mercado');
  preencher('Forma de pagamento', 'cartao');
  fireEvent.click(folha.getByRole('button', { name: 'Salvar' }));
  expect(await folha.findByText('Escolha o cartão.')).toBeTruthy();
  preencher('Cartão', '3');
  fireEvent.click(folha.getByRole('button', { name: 'Salvar' }));

  expect(await screen.findByText('Lançamento corrigido. Agora conta em janeiro de 2027')).toBeTruthy();
  expect(chamadas.find((c) => c.metodo === 'PATCH')?.corpo).toEqual({
    forma_pagamento: 'cartao',
    cartao_id: 3,
  });
});

test('o gasto no cartão abre com o cartão dele escolhido; mudar só o nome não mexe no cartão', async () => {
  const { chamadas } = await abrirLancamentos({
    // O cartão foi excluído depois: ele não vem mais na lista.
    'GET /api/v1/cartoes': { status: 200, corpo: [] },
    'PATCH /api/v1/lancamentos/12': { status: 200, corpo: { operacao_id: 45, item: NO_CARTAO } },
  });
  const folha = await abrirEditar('Farmácia');
  expect(screen.getByLabelText('Cartão')).toHaveProperty('value', '3');
  preencher('O que foi', 'Remédio');
  fireEvent.click(folha.getByRole('button', { name: 'Salvar' }));
  await screen.findByText('Lançamento corrigido');
  expect(chamadas.find((c) => c.metodo === 'PATCH')?.corpo).toEqual({ descricao: 'Remédio' });
});

test('o que veio do banco: a tela deixa tentar, e a recusa do servidor aparece no campo', async () => {
  await abrirLancamentos({
    'PATCH /api/v1/lancamentos/11': {
      status: 400,
      corpo: erro('VALIDACAO', 'Algum dado não está certo. Confira os campos.', {
        valor_centavos: 'o valor do banco não muda',
      }),
    },
  });
  const folha = await abrirEditar('PIX JOAO');
  preencher('Valor (R$)', '31');
  fireEvent.click(folha.getByRole('button', { name: 'Salvar' }));
  expect(await folha.findByText('o valor do banco não muda')).toBeTruthy();
  expect(folha.getAllByRole('alert')).toHaveLength(1);
});

test('a entrada não tem forma de pagamento para editar, e "Voltar" volta para a folha', async () => {
  const pix = lancamento({ id: 13, descricao: 'Pix da Ana', sentido: 'entra', forma_pagamento: null });
  await abrirLancamentos({
    'GET /api/v1/lancamentos*': { status: 200, corpo: { itens: [DO_BANCO, pix], proximo_cursor: null } },
  });
  const folha = await abrirEditar('Pix da Ana');
  expect(screen.queryByLabelText('Forma de pagamento')).toBeNull();
  fireEvent.click(folha.getByRole('button', { name: 'Voltar' }));
  expect(folha.getByRole('button', { name: 'Excluir' })).toBeTruthy();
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
