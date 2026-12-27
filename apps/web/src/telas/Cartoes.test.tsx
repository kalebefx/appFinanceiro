import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { expect, test } from 'vitest';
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

const COMPRA = {
  id: 5,
  descricao: 'Fone',
  cartao_id: 3,
  categoria_id: null,
  numero_parcelas: 3,
  primeiro_mes: '2027-01',
  parcelas: [
    { numero: 1, mes: '2027-01', valor_centavos: 3334 },
    { numero: 2, mes: '2027-02', valor_centavos: 3333 },
    { numero: 3, mes: '2027-03', valor_centavos: 3333 },
  ],
};

function preencher(rotulo: string, valor: string) {
  fireEvent.change(screen.getByLabelText(rotulo), { target: { value: valor } });
}

async function abrirEmMais(item: 'Cartões' | 'Parcelados', rotas: Record<string, Rota> = {}) {
  const api = instalarApiFalsa({
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/meses/*': { status: 200, corpo: detalheDoMes() },
    'GET /api/v1/categorias': { status: 200, corpo: CATEGORIAS },
    'GET /api/v1/cartoes': { status: 200, corpo: CARTOES },
    'GET /api/v1/compras-parceladas': { status: 200, corpo: [COMPRA] },
    'GET /api/v1/banco': { status: 200, corpo: [] },
    ...rotas,
  });
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Ajustes' }));
  fireEvent.click(await screen.findByRole('button', { name: new RegExp(`^${item}`) }));
  return api;
}

test('RF16 cadastra um cartão só com apelido e dias, nunca o número', async () => {
  const { chamadas } = await abrirEmMais('Cartões', {
    'POST /api/v1/cartoes': { status: 201, corpo: { operacao_id: 20, item: { id: 4 } } },
  });
  expect(await screen.findByText('Fecha dia 20 · vence dia 28')).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Adicionar' }));
  const folha = screen.getByRole('dialog', { name: 'Novo cartão' });
  expect(within(folha).queryByLabelText(/número/i)).toBeNull();
  preencher('Apelido', 'Inter');
  preencher('Fecha dia', '40');
  preencher('Vence dia', '10');
  fireEvent.click(within(folha).getByRole('button', { name: 'Salvar' }));
  expect(await screen.findByText('Um dia de 1 a 31.')).toBeTruthy();

  preencher('Fecha dia', '3');
  fireEvent.click(within(folha).getByRole('button', { name: 'Salvar' }));

  expect(await screen.findByText('Inter salvo')).toBeTruthy();
  expect(chamadas.find((c) => c.metodo === 'POST')?.corpo).toEqual({
    apelido: 'Inter',
    dia_fechamento: 3,
    dia_vencimento: 10,
    limite_centavos: null,
  });
});

const BANCO = [
  {
    id: 1,
    banco_nome: 'Nubank',
    contas: [
      { id: 7, tipo: 'conta', nome: 'Conta corrente' },
      { id: 8, tipo: 'cartao', nome: 'Ultravioleta' },
      { id: 9, tipo: 'cartao', nome: 'Gold' },
    ],
  },
];
const opcoes = () =>
  [...(screen.getByLabelText('Qual é no banco') as HTMLSelectElement).options].map((o) => o.text);

test('RN08 o cartão novo diz qual é no banco, entre os que ainda estão livres', async () => {
  const { chamadas } = await abrirEmMais('Cartões', {
    'GET /api/v1/banco': { status: 200, corpo: BANCO },
    'GET /api/v1/cartoes': { status: 200, corpo: [{ ...CARTOES[0], conta_banco_id: 9 }] },
    'POST /api/v1/cartoes': { status: 201, corpo: { operacao_id: 20, item: { id: 4 } } },
  });
  fireEvent.click(await screen.findByRole('button', { name: 'Adicionar' }));
  await screen.findByLabelText('Qual é no banco');
  // Nem a conta corrente, nem o cartão que já é do Nubank.
  expect(opcoes()).toEqual(['Nenhum destes', 'Nubank · Ultravioleta']);
  preencher('Apelido', 'Roxinho');
  preencher('Fecha dia', '3');
  preencher('Vence dia', '10');
  preencher('Qual é no banco', '8');
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
  expect(await screen.findByText('Roxinho salvo')).toBeTruthy();
  expect(chamadas.find((c) => c.metodo === 'POST')?.corpo).toMatchObject({ conta_banco_id: 8 });
});

test('RN08 editar mostra a ligação de agora e deixa tirar', async () => {
  const { chamadas } = await abrirEmMais('Cartões', {
    'GET /api/v1/banco': { status: 200, corpo: BANCO },
    'GET /api/v1/cartoes': { status: 200, corpo: [{ ...CARTOES[0], conta_banco_id: 9 }] },
    'PATCH /api/v1/cartoes/3': { status: 200, corpo: { operacao_id: 21, item: { id: 3 } } },
  });
  fireEvent.click(await screen.findByText('Nubank'));
  fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
  expect(((await screen.findByLabelText('Qual é no banco')) as HTMLSelectElement).value).toBe('9');
  preencher('Qual é no banco', '');
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
  expect(await screen.findByText('Nubank salvo')).toBeTruthy();
  expect(chamadas.find((c) => c.metodo === 'PATCH')?.corpo).toMatchObject({ conta_banco_id: null });
});

test('banco fora do ar: o cartão salva sem mexer na ligação', async () => {
  const { chamadas } = await abrirEmMais('Cartões', {
    'GET /api/v1/banco': { status: 503, corpo: erro('BANCO_FORA', 'O banco não respondeu.') },
    'GET /api/v1/cartoes': { status: 200, corpo: [{ ...CARTOES[0], conta_banco_id: 9 }] },
    'PATCH /api/v1/cartoes/3': { status: 200, corpo: { operacao_id: 21, item: { id: 3 } } },
  });
  fireEvent.click(await screen.findByText('Nubank'));
  fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
  expect(screen.queryByLabelText('Qual é no banco')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
  expect(await screen.findByText('Nubank salvo')).toBeTruthy();
  expect(chamadas.find((c) => c.metodo === 'PATCH')?.corpo).not.toHaveProperty('conta_banco_id');
});

test('editar e excluir um cartão, com o erro do servidor no campo', async () => {
  const { chamadas } = await abrirEmMais('Cartões', {
    'PATCH /api/v1/cartoes/3': {
      status: 400,
      corpo: erro('VALIDACAO', 'Algum dado não está certo. Confira os campos.', {
        dia_vencimento: 'use um dia de 1 a 31',
      }),
    },
    'DELETE /api/v1/cartoes/3': { status: 200, corpo: { operacao_id: 21, item: null } },
  });

  fireEvent.click(await screen.findByText('Nubank'));
  fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
  expect((screen.getByLabelText('Apelido') as HTMLInputElement).value).toBe('Nubank');
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
  expect(await screen.findByText('use um dia de 1 a 31')).toBeTruthy();
  expect(chamadas.find((c) => c.metodo === 'PATCH')?.corpo).toMatchObject({ dia_fechamento: 20 });

  fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  fireEvent.click(screen.getByText('Nubank'));
  fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
  expect(await screen.findByText('Nubank excluído')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Desfazer' })).toBeTruthy();
});

test('RN09 parcelados mostram as parcelas que o servidor mandou, mês a mês', async () => {
  await abrirEmMais('Parcelados');

  expect(await screen.findByText('3x: R$ 33,34 + 2 × R$ 33,33 · Nubank · até março de 2027')).toBeTruthy();
  fireEvent.click(screen.getByText('Fone'));
  expect(screen.getByText('1ª · janeiro de 2027')).toBeTruthy();
  expect(screen.getByText('R$ 33,34')).toBeTruthy();
});

test('RF14 nova compra parcelada sem cartão vai pelo mês da 1ª parcela', async () => {
  const { chamadas } = await abrirEmMais('Parcelados', {
    'POST /api/v1/compras-parceladas': {
      status: 201,
      corpo: { operacao_id: 22, item: { ...COMPRA, id: 6, descricao: 'Curso', cartao_id: null } },
    },
  });

  fireEvent.click(await screen.findByRole('button', { name: 'Adicionar' }));
  preencher('O que foi', 'Curso');
  fireEvent.click(screen.getByRole('button', { name: 'Valor da parcela' }));
  preencher('Cada parcela (R$)', '120');
  preencher('Parcelas', '6');
  preencher('Mês da 1ª parcela', '2027-01');
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

  expect(await screen.findByText('Curso: R$ 33,34 + 2 × R$ 33,33')).toBeTruthy();
  expect(chamadas.find((c) => c.metodo === 'POST')?.corpo).toEqual({
    descricao: 'Curso',
    numero_parcelas: 6,
    valor_parcela_centavos: 12000,
    primeiro_mes: '2027-01',
  });
});
