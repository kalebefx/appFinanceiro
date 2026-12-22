import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test } from 'vitest';
import { App } from '../App';
import {
  CARTOES,
  CATEGORIAS,
  SESSAO_ABERTA,
  type Rota,
  detalheDoMes,
  erro,
  instalarApiFalsa,
} from '../teste/api-falsa';
import { abrirEmSeuAno } from '../teste/api-falsa';

beforeEach(abrirEmSeuAno);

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
  expect((window.history.state as { camadas?: string[] } | null)?.camadas).toHaveLength(1);
  fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));

  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Novo' })).toBeNull());
  await waitFor(() => expect(window.history.state).toEqual({ casa: 'antes do Novo' }));
});

test('o "voltar" do celular num formulário volta ao menu do Novo, sem apagar o que foi digitado', async () => {
  await abrirMes({});
  fireEvent.click(screen.getByRole('button', { name: 'Gasto' }));
  await screen.findByRole('option', { name: 'Alimentação' });
  preencher('O que foi', 'Mercado');
  preencher('Valor (R$)', '40');
  preencher('Forma de pagamento', 'debito');

  window.history.back();

  // De volta ao menu, com a folha ainda aberta.
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Gasto' })));
  expect(screen.getByRole('dialog', { name: 'Novo' })).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Gasto' }));
  expect(screen.getByLabelText('O que foi')).toHaveProperty('value', 'Mercado');
  expect(screen.getByLabelText('Valor (R$)')).toHaveProperty('value', '40');
  expect(screen.getByLabelText('Forma de pagamento')).toHaveProperty('value', 'debito');
  await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('O que foi')));
});

test('o formulário escondido não recebe foco nem entra no que o leitor de tela lê', async () => {
  await abrirMes({});
  fireEvent.click(screen.getByRole('button', { name: 'Gasto' }));
  fireEvent.click(screen.getByRole('button', { name: 'Voltar' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Entrada' }));

  expect(await screen.findByRole('heading', { name: 'Nova entrada' })).toBeTruthy();
  expect(screen.queryByRole('heading', { name: 'Novo gasto' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Salvar' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Anotar' })).toBeNull();
  expect(document.activeElement?.closest('fieldset')?.hidden).toBe(false);
});

test('salvar com o formulário aberto tira as duas casas do histórico: o próximo "voltar" não fica sem efeito', async () => {
  instalarApiFalsa({
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/meses/*': { status: 200, corpo: detalheDoMes() },
    'POST /api/v1/entradas': { status: 201, corpo: { operacao_id: 3, item: { id: 1 } } },
  });
  window.history.pushState({ casa: 'antes do Novo' }, '');
  render(<App />);
  await screen.findByText('R$ 420');
  fireEvent.click(screen.getByRole('button', { name: 'Novo' }));
  fireEvent.click(screen.getByRole('button', { name: 'Entrada' }));
  expect((window.history.state as { camadas?: string[] } | null)?.camadas).toHaveLength(2);
  preencher('Nome', 'Salário');
  preencher('Valor (R$)', '3.000');
  preencher('Cai do dia', '1');
  preencher('Até o dia', '5');
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

  expect(await screen.findByText('Entrada salva')).toBeTruthy();
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Novo' })).toBeNull());
  await waitFor(() => expect(window.history.state).toEqual({ casa: 'antes do Novo' }));
});

test('Esc com o formulário aberto fecha a folha inteira', async () => {
  await abrirMes({});
  fireEvent.click(screen.getByRole('button', { name: 'Conta fixa' }));
  fireEvent.keyDown(window, { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Novo' })).toBeNull());
});

test('RF16 gasto no cartão pede o cartão e manda o cartao_id', async () => {
  const { chamadas } = await abrirMes({
    'GET /api/v1/cartoes': { status: 200, corpo: CARTOES },
    'POST /api/v1/lancamentos': { status: 201, corpo: { operacao_id: 9, item: { id: 51 } } },
  });

  fireEvent.click(screen.getByRole('button', { name: 'Gasto' }));
  await screen.findByRole('option', { name: 'Alimentação' });
  expect(screen.queryByLabelText('Cartão')).toBeNull();
  preencher('O que foi', 'Farmácia');
  preencher('Valor (R$)', '30');
  preencher('Forma de pagamento', 'cartao');
  await screen.findByRole('option', { name: 'Nubank' });
  fireEvent.click(screen.getByRole('button', { name: 'Anotar' }));

  expect(await screen.findByText('Escolha o cartão.')).toBeTruthy();
  expect(chamadas.some((c) => c.metodo === 'POST')).toBe(false);

  preencher('Cartão', '3');
  fireEvent.click(screen.getByRole('button', { name: 'Anotar' }));

  expect(await screen.findByText('Gasto anotado')).toBeTruthy();
  const post = chamadas.find((c) => c.metodo === 'POST');
  expect(post?.corpo).toMatchObject({ forma_pagamento: 'cartao', cartao_id: 3, valor_centavos: 3000 });
  expect(screen.queryByText('Cartão de crédito entra na próxima versão.')).toBeNull();
});

test('RN09 parcelado no cartão mostra as parcelas que o servidor mandou, sem conta na tela', async () => {
  const { chamadas } = await abrirMes({
    'GET /api/v1/cartoes': { status: 200, corpo: CARTOES },
    'POST /api/v1/compras-parceladas': {
      status: 201,
      corpo: {
        operacao_id: 12,
        item: {
          id: 5,
          parcelas: [
            { numero: 1, mes: '2027-01', valor_centavos: 3334 },
            { numero: 2, mes: '2027-02', valor_centavos: 3333 },
            { numero: 3, mes: '2027-03', valor_centavos: 3333 },
          ],
        },
      },
    },
  });

  fireEvent.click(screen.getByRole('button', { name: 'Gasto' }));
  await screen.findByRole('option', { name: 'Alimentação' });
  preencher('O que foi', 'Fone');
  preencher('Forma de pagamento', 'cartao');
  await screen.findByRole('option', { name: 'Nubank' });
  preencher('Cartão', '3');
  fireEvent.click(screen.getByLabelText('Parcelado'));
  preencher('Valor total (R$)', '100');
  preencher('Data da compra', '2026-12-25');
  preencher('Número de parcelas', '1');
  fireEvent.click(screen.getByRole('button', { name: 'Anotar' }));
  expect(await screen.findByText('Use de 2 a 72 parcelas.')).toBeTruthy();

  preencher('Número de parcelas', '3');
  fireEvent.click(screen.getByRole('button', { name: 'Anotar' }));

  expect(await screen.findByText('Parcelado anotado: R$ 33,34 + 2 × R$ 33,33')).toBeTruthy();
  const post = chamadas.find((c) => c.metodo === 'POST');
  expect(post?.caminho).toBe('/api/v1/compras-parceladas');
  expect(post?.corpo).toEqual({
    descricao: 'Fone',
    numero_parcelas: 3,
    total_centavos: 10000,
    categoria_id: 1,
    cartao_id: 3,
    data_compra: '2026-12-25',
  });
});
