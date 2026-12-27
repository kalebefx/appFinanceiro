// Contas futuras na tela (S04, card 4.4; RF15, RN12): cadastrar pelo Novo, e abrir, pagar, editar e excluir pela linha.
import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { App } from '../App';
import {
  CARTOES,
  CATEGORIAS,
  ROTAS_DA_S03,
  SESSAO_ABERTA,
  abrirEmSeuAno,
  contaFutura,
  detalheDoMes,
  erro,
  instalarApiFalsa,
  lancamento,
  type Rota,
} from '../teste/api-falsa';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T12:00:00-03:00') });
  abrirEmSeuAno();
});
afterEach(() => {
  vi.useRealTimers();
});

const LINHA = {
  tipo: 'conta_futura' as const,
  descricao: 'IPVA',
  previsto_centavos: 90000,
  real_centavos: null,
  estado: 'previsto' as const,
  ligado_a: 4,
};
const MES = detalheDoMes();

function abrir(rotas: Record<string, Rota> = {}) {
  const api = instalarApiFalsa({
    ...ROTAS_DA_S03,
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/cartoes': { status: 200, corpo: CARTOES },
    'GET /api/v1/categorias': { status: 200, corpo: CATEGORIAS },
    'GET /api/v1/entradas': { status: 200, corpo: [] },
    'GET /api/v1/contas-fixas': { status: 200, corpo: [] },
    'GET /api/v1/contas-futuras': { status: 200, corpo: [contaFutura()] },
    'GET /api/v1/meses/2026-12': {
      status: 200,
      corpo: { ...MES, futuras_centavos: 90000, linhas: [...MES.linhas, LINHA] },
    },
    'GET /api/v1/lancamentos*': { status: 200, corpo: { itens: [lancamento()], proximo_cursor: null } },
    ...rotas,
  });
  render(<App />);
  return api;
}

const mudanca = (chamadas: { metodo: string; caminho: string; corpo: unknown }[]) =>
  chamadas
    .filter((c) => c.metodo !== 'GET')
    .map(({ metodo, caminho, corpo }) => ({ metodo, caminho, corpo }));

const preencher = (rotulo: string, valor: string) =>
  fireEvent.change(screen.getByLabelText(rotulo), { target: { value: valor } });

async function abrirIpva(rotas: Record<string, Rota> = {}) {
  const api = abrir(rotas);
  fireEvent.click(await screen.findByRole('button', { name: /^IPVA/ }));
  const folha = within(await screen.findByRole('dialog', { name: 'IPVA' }));
  await folha.findByText('R$ 900 · vence em 15 de março de 2027');
  return { ...api, folha };
}

test('RF15 cadastra a conta futura pelo Novo, com os erros no campo', async () => {
  const { chamadas } = abrir({
    'POST /api/v1/contas-futuras': { status: 201, corpo: { operacao_id: 1, item: contaFutura() } },
  });
  fireEvent.click(await screen.findByRole('button', { name: 'Novo' }));
  fireEvent.click(screen.getByRole('button', { name: 'Conta futura' }));
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
  expect(await screen.findByText('Diga o que é.')).toBeTruthy();
  expect(screen.getByText('Escolha a data.')).toBeTruthy();
  expect(mudanca(chamadas)).toEqual([]);

  preencher('O que é', 'IPVA');
  preencher('Valor (R$)', '900');
  preencher('Vence em', '2027-03-15');
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
  expect(await screen.findByText('Conta futura salva')).toBeTruthy();
  expect(mudanca(chamadas)).toEqual([
    {
      metodo: 'POST',
      caminho: '/api/v1/contas-futuras',
      corpo: { descricao: 'IPVA', valor_centavos: 90000, vencimento: '2027-03-15', categoria_id: null },
    },
  ]);
});

test('RN12 "Paguei" manda o valor e a data, sem o mês: conta quando o dinheiro saiu', async () => {
  const { chamadas, folha } = await abrirIpva({
    'POST /api/v1/baixas': { status: 201, corpo: { operacao_id: 2, item: lancamento() } },
  });
  fireEvent.click(folha.getByRole('button', { name: 'Paguei' }));
  preencher('Valor (R$)', '870');
  fireEvent.click(folha.getByRole('button', { name: 'Marcar como paga' }));
  expect(await screen.findByText('IPVA: marcada como paga')).toBeTruthy();
  expect(mudanca(chamadas)[0]?.corpo).toEqual({
    tipo: 'conta_futura',
    id: 4,
    valor_centavos: 87000,
    data: '2026-12-15',
    forma_pagamento: 'pix',
  });
});

test('editar manda só o que mudou; excluir tem Desfazer', async () => {
  const { chamadas, folha } = await abrirIpva({
    'PATCH /api/v1/contas-futuras/4': { status: 200, corpo: { operacao_id: 3, item: contaFutura() } },
    'DELETE /api/v1/contas-futuras/4': { status: 200, corpo: { operacao_id: 4, item: null } },
  });
  fireEvent.click(folha.getByRole('button', { name: 'Editar' }));
  preencher('Vence em', '2027-04-10');
  fireEvent.click(folha.getByRole('button', { name: 'Salvar' }));
  expect(await screen.findByText('Conta futura salva')).toBeTruthy();

  fireEvent.click(await screen.findByRole('button', { name: /^IPVA/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Excluir' }));
  expect(await screen.findByText('IPVA: conta futura excluída')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Desfazer' })).toBeTruthy();
  expect(mudanca(chamadas)).toEqual([
    { metodo: 'PATCH', caminho: '/api/v1/contas-futuras/4', corpo: { vencimento: '2027-04-10' } },
    { metodo: 'DELETE', caminho: '/api/v1/contas-futuras/4', corpo: undefined },
  ]);
});

test('o erro do servidor aparece na folha, e a já paga não oferece "Paguei"', async () => {
  const { folha } = await abrirIpva({
    'DELETE /api/v1/contas-futuras/4': { status: 500, corpo: erro('ERRO_INTERNO', 'Algo deu errado aqui.') },
  });
  fireEvent.click(folha.getByRole('button', { name: 'Excluir' }));
  expect((await folha.findByRole('alert')).textContent).toContain('Algo deu errado aqui.');
});

test('a conta futura já paga abre sem "Paguei"', async () => {
  abrir({
    'GET /api/v1/contas-futuras': {
      status: 200,
      corpo: [contaFutura({ paga: true, lancamento_id: 10 })],
    },
  });
  fireEvent.click(await screen.findByRole('button', { name: /^IPVA/ }));
  expect(await screen.findByText('R$ 900 · paga')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Paguei' })).toBeNull();
});

test('RN12 em Lançamentos, liga o gasto que já existe à conta futura', async () => {
  const { chamadas } = abrir({
    'POST /api/v1/baixas': { status: 200, corpo: { operacao_id: 5, item: lancamento() } },
  });
  fireEvent.click(await screen.findByRole('button', { name: 'Lançamentos' }));
  fireEvent.click(await screen.findByRole('button', { name: /^Mercado/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'É uma conta futura' }));
  fireEvent.click(await screen.findByRole('button', { name: /IPVA/ }));
  expect(await screen.findByText('Ligado à conta futura IPVA')).toBeTruthy();
  expect(mudanca(chamadas)[0]?.corpo).toEqual({ tipo: 'conta_futura', id: 4, lancamento_id: 10 });
});
