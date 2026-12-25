import type { DetalheMes, LinhaMes } from '@appfinanceiro/core';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { App } from '../App';
import type { ContaFixa, Entrada } from '../leituras';
import {
  CARTOES,
  ROTAS_DA_S03,
  SESSAO_ABERTA,
  type Chamada,
  type Rota,
  abrirEmSeuAno,
  detalheDoMes,
  erro,
  instalarApiFalsa,
} from '../teste/api-falsa';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T12:00:00-03:00') });
  abrirEmSeuAno();
});
afterEach(() => {
  vi.useRealTimers();
});

const SALARIO: Entrada = {
  id: 1,
  nome: 'Salário',
  tipo: 'salario',
  valor_centavos: 300000,
  certeza: 'certa',
  recorrente: 1,
  dia_inicio: 1,
  dia_fim: 5,
  mes: null,
  excecoes: [],
};
const ALUGUEL: ContaFixa = {
  id: 1,
  nome: 'Aluguel',
  tipo: 'moradia',
  valor_centavos: 158000,
  valor_varia: 0,
  dia_vencimento: 10,
  nome_extrato: 'PIX IMOBILIARIA SOL',
  status: [{ status: 'ativa', desde_mes: '2026-11' }],
};

/** O mês com o salário na situação dada (o Aluguel vem previsto). */
function mesCom(salario: Partial<LinhaMes>): DetalheMes {
  const mes = detalheDoMes();
  return { ...mes, linhas: mes.linhas.map((l) => (l.tipo === 'entrada' ? { ...l, ...salario } : l)) };
}
const A_RECEBER = mesCom({ estado: 'atrasado', real_centavos: null });

async function abrir(rotas: Record<string, Rota> = {}) {
  const api = instalarApiFalsa({
    ...ROTAS_DA_S03,
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/cartoes': { status: 200, corpo: CARTOES },
    'GET /api/v1/meses/*': { status: 200, corpo: A_RECEBER },
    'GET /api/v1/entradas': { status: 200, corpo: [SALARIO] },
    'GET /api/v1/contas-fixas': { status: 200, corpo: [ALUGUEL] },
    ...rotas,
  });
  render(<App />);
  await screen.findByText('R$ 420');
  return api;
}

async function abrirLinha(nome: 'Salário' | 'Aluguel') {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${nome}`) }));
  const folha = within(await screen.findByRole('dialog', { name: nome }));
  await folha.findByRole('button', { name: 'Editar' });
  return folha;
}

const preencher = (rotulo: string, valor: string) =>
  fireEvent.change(screen.getByLabelText(rotulo), { target: { value: valor } });

const mudanca = (chamadas: Chamada[]) => chamadas.find((c) => c.metodo !== 'GET');

test('só a entrada e a conta fixa são botões; o dia a dia continua texto', async () => {
  await abrir();
  expect(screen.getByRole('button', { name: /^Salário/ })).toBeTruthy();
  expect(screen.getByRole('button', { name: /^Aluguel/ })).toBeTruthy();
  expect(screen.queryByRole('button', { name: /^Dia a dia/ })).toBeNull();
});

test('RF01 corrige o valor do salário pela linha: manda só o que mudou e mostra Desfazer', async () => {
  const { chamadas } = await abrir({
    'PATCH /api/v1/entradas/1': { status: 200, corpo: { operacao_id: 20, item: SALARIO } },
  });
  const linha = screen.getByRole('button', { name: /^Salário/ });
  linha.focus();
  const folha = await abrirLinha('Salário');
  expect(folha.getByText('R$ 3.000 · cai do dia 1 ao 5')).toBeTruthy();
  fireEvent.click(folha.getByRole('button', { name: 'Editar' }));

  // Os campos do Novo, já preenchidos.
  expect(screen.getByLabelText('Nome')).toHaveProperty('value', 'Salário');
  expect(screen.getByLabelText('Valor (R$)')).toHaveProperty('value', '3.000');
  expect(screen.getByLabelText('Cai do dia')).toHaveProperty('value', '1');
  expect(screen.getByLabelText('Até o dia')).toHaveProperty('value', '5');
  expect(folha.queryByRole('heading', { name: 'Nova entrada' })).toBeNull();
  preencher('Valor (R$)', '2.800');
  fireEvent.click(folha.getByRole('button', { name: 'Salvar' }));

  expect(await screen.findByText('Entrada salva')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Desfazer' })).toBeTruthy();
  const patch = mudanca(chamadas);
  expect(patch?.metodo).toBe('PATCH');
  expect(patch?.corpo).toEqual({ valor_centavos: 280000 });
  expect(patch?.cabecalhos.get('Chave-Comando')).toBeTruthy();
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(document.activeElement).toBe(linha);
});

test('salvar sem mudar nada só fecha: nenhum comando, nenhum Desfazer', async () => {
  const { chamadas } = await abrir();
  const folha = await abrirLinha('Aluguel');
  fireEvent.click(folha.getByRole('button', { name: 'Editar' }));
  fireEvent.click(folha.getByRole('button', { name: 'Salvar' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(mudanca(chamadas)).toBeUndefined();
  expect(screen.queryByRole('button', { name: 'Desfazer' })).toBeNull();
});

test('RF07 corrige a conta fixa, e apagar o nome no extrato vai como vazio', async () => {
  const { chamadas } = await abrir({
    'PATCH /api/v1/contas-fixas/1': { status: 200, corpo: { operacao_id: 21, item: ALUGUEL } },
  });
  const folha = await abrirLinha('Aluguel');
  fireEvent.click(folha.getByRole('button', { name: 'Editar' }));
  preencher('Vence dia', '12');
  preencher('Nome no extrato (opcional)', '');
  fireEvent.click(folha.getByRole('button', { name: 'Salvar' }));
  expect(await screen.findByText('Conta fixa salva')).toBeTruthy();
  expect(mudanca(chamadas)?.corpo).toEqual({ dia_vencimento: 12, nome_extrato: null });
});

test('RF01 a entrada de um mês só pode ficar sem os dias', async () => {
  const freela: Entrada = {
    ...SALARIO,
    nome: 'Salário',
    tipo: 'freela',
    recorrente: 0,
    dia_inicio: null,
    dia_fim: null,
    mes: '2026-12',
  };
  const { chamadas } = await abrir({
    'GET /api/v1/entradas': { status: 200, corpo: [freela] },
    'PATCH /api/v1/entradas/1': { status: 200, corpo: { operacao_id: 20, item: freela } },
  });
  const folha = await abrirLinha('Salário');
  expect(folha.getByText('R$ 3.000 · só em dezembro de 2026')).toBeTruthy();
  fireEvent.click(folha.getByRole('button', { name: 'Editar' }));
  preencher('Valor (R$)', '500');
  fireEvent.click(folha.getByRole('button', { name: 'Salvar' }));
  expect(await screen.findByText('Entrada salva')).toBeTruthy();
  expect(mudanca(chamadas)?.corpo).toEqual({ valor_centavos: 50000 });
});

test('RF03 "Recebi" dá baixa no mês da folha, com o valor e a data que a pessoa conferiu', async () => {
  const { chamadas } = await abrir({
    'POST /api/v1/baixas': { status: 201, corpo: { operacao_id: 22, item: {} } },
  });
  const folha = await abrirLinha('Salário');
  expect(folha.getByText(/ainda não caiu/)).toBeTruthy();
  fireEvent.click(folha.getByRole('button', { name: 'Recebi' }));

  expect(screen.getByLabelText('Valor (R$)')).toHaveProperty('value', '3.000');
  expect(screen.getByLabelText('Data')).toHaveProperty('value', '2026-12-15');
  expect(screen.queryByLabelText('Forma de pagamento')).toBeNull();
  preencher('Valor (R$)', '2.950,50');
  preencher('Data', '2026-12-04');
  fireEvent.click(folha.getByRole('button', { name: 'Marcar como recebida' }));

  expect(await screen.findByText('Salário: marcada como recebida')).toBeTruthy();
  expect(mudanca(chamadas)?.corpo).toEqual({
    tipo: 'entrada',
    id: 1,
    mes: '2026-12',
    valor_centavos: 295050,
    data: '2026-12-04',
  });
});

test('RF07 "Paguei" pergunta a forma, e no cartão pede qual', async () => {
  const { chamadas } = await abrir({
    'POST /api/v1/baixas': { status: 201, corpo: { operacao_id: 23, item: {} } },
  });
  const folha = await abrirLinha('Aluguel');
  fireEvent.click(folha.getByRole('button', { name: 'Paguei' }));
  preencher('Forma de pagamento', 'cartao');
  fireEvent.click(folha.getByRole('button', { name: 'Marcar como paga' }));
  expect(await folha.findByText('Escolha o cartão.')).toBeTruthy();
  await folha.findByRole('option', { name: 'Nubank' });
  preencher('Cartão', '3');
  fireEvent.click(folha.getByRole('button', { name: 'Marcar como paga' }));

  expect(await screen.findByText('Aluguel: marcada como paga')).toBeTruthy();
  expect(mudanca(chamadas)?.corpo).toEqual({
    tipo: 'conta_fixa',
    id: 1,
    mes: '2026-12',
    valor_centavos: 158000,
    data: '2026-12-15',
    forma_pagamento: 'cartao',
    cartao_id: 3,
  });
});

test('o erro do servidor na baixa aparece na folha, e ela continua aberta', async () => {
  await abrir({
    'POST /api/v1/baixas': {
      status: 409,
      corpo: erro('CONFLITO', 'Salário já tem baixa em 12/2026. Desfaça a outra antes.'),
    },
  });
  const folha = await abrirLinha('Salário');
  fireEvent.click(folha.getByRole('button', { name: 'Recebi' }));
  fireEvent.click(folha.getByRole('button', { name: 'Marcar como recebida' }));
  expect(await folha.findByText('Salário já tem baixa em 12/2026. Desfaça a outra antes.')).toBeTruthy();
});

test('o que já aconteceu, ou espera a conferência, não oferece "Recebi" nem "Não vai vir"', async () => {
  let mes = mesCom({ estado: 'real', real_centavos: 280000 });
  await abrir({ 'GET /api/v1/meses/*': () => ({ status: 200, corpo: mes }) });
  let folha = await abrirLinha('Salário');
  expect(folha.getByText(/recebida, R\$ 2\.800\. Para corrigir, vá em Lançamentos\./)).toBeTruthy();
  expect(folha.queryByRole('button', { name: 'Recebi' })).toBeNull();
  expect(folha.queryByRole('button', { name: 'Não vai vir neste mês' })).toBeNull();
  fireEvent.click(folha.getByRole('button', { name: 'Fechar' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

  // RN03: um lançamento do banco já ocupa a linha. Dar baixa aqui contaria duas vezes.
  mes = mesCom({ estado: 'a_conferir', real_centavos: 300000 });
  folha = await abrirLinha('Salário');
  expect(await folha.findByText(/chegou um lançamento parecido/)).toBeTruthy();
  expect(folha.queryByRole('button', { name: 'Recebi' })).toBeNull();
});

test('RF06 "Não vai vir neste mês" marca o mês escolhido, com Desfazer', async () => {
  const { chamadas } = await abrir({
    'POST /api/v1/entradas/1/excecoes': { status: 201, corpo: { operacao_id: 24, item: {} } },
  });
  fireEvent.click(await screen.findByRole('button', { name: /^Fevereiro de 2027/ }));
  await screen.findByRole('heading', { name: 'Fevereiro de 2027' });
  const folha = await abrirLinha('Salário');
  // A baixa adiantada (RN06) diz em que mês conta.
  fireEvent.click(folha.getByRole('button', { name: 'Recebi' }));
  expect(folha.getByText('Conta em fevereiro de 2027, mesmo com a data em outro mês.')).toBeTruthy();
  fireEvent.click(folha.getByRole('button', { name: 'Voltar' }));
  fireEvent.click(folha.getByRole('button', { name: 'Não vai vir neste mês' }));
  expect(await screen.findByText('Salário: não vem em fevereiro de 2027')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Desfazer' })).toBeTruthy();
  expect(mudanca(chamadas)?.corpo).toEqual({ mes: '2027-02', tipo: 'nao_vai_vir' });
});

test('RF06 a entrada atrasada ganha outra data, com Desfazer', async () => {
  const { chamadas } = await abrir({
    'POST /api/v1/entradas/1/excecoes': { status: 201, corpo: { operacao_id: 27, item: {} } },
  });
  const folha = await abrirLinha('Salário');
  fireEvent.click(folha.getByRole('button', { name: 'Vem em outra data' }));
  fireEvent.click(folha.getByRole('button', { name: 'Salvar a data' }));
  expect(await folha.findByText('Escolha a data.')).toBeTruthy();
  fireEvent.change(folha.getByLabelText(/^Quando vem/), { target: { value: '2026-12-28' } });
  fireEvent.click(folha.getByRole('button', { name: 'Salvar a data' }));

  expect(await screen.findByText('Salário: vem em 28 de dezembro')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Desfazer' })).toBeTruthy();
  expect(mudanca(chamadas)?.corpo).toEqual({ mes: '2026-12', tipo: 'data_nova', data_nova: '2026-12-28' });
});

test('Excluir confirma na própria folha antes de mandar, e o foco não cai no botão', async () => {
  const { chamadas } = await abrir({
    'DELETE /api/v1/entradas/1': { status: 200, corpo: { operacao_id: 25, item: null } },
  });
  const folha = await abrirLinha('Salário');
  fireEvent.click(folha.getByRole('button', { name: 'Excluir' }));
  expect(folha.getByRole('heading', { name: 'Excluir Salário?' })).toBeTruthy();
  expect(document.activeElement?.textContent).toBe(
    'Sai da conta de todos os meses. O que já foi recebido continua em Lançamentos.',
  );
  expect(mudanca(chamadas)).toBeUndefined();
  fireEvent.click(folha.getByRole('button', { name: 'Não excluir' }));
  fireEvent.click(folha.getByRole('button', { name: 'Excluir' }));
  fireEvent.click(folha.getByRole('button', { name: 'Excluir' }));

  expect(await screen.findByText('Salário: entrada excluída')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Desfazer' })).toBeTruthy();
  expect(mudanca(chamadas)?.caminho).toBe('/api/v1/entradas/1');
});

test('sem a lista das entradas, a folha explica o erro e deixa tentar de novo', async () => {
  let falha = true;
  await abrir({
    'GET /api/v1/entradas': () =>
      falha
        ? { status: 500, corpo: erro('ERRO_INTERNO', 'Algo deu errado do nosso lado.') }
        : { status: 200, corpo: [SALARIO] },
  });
  fireEvent.click(screen.getByRole('button', { name: /^Salário/ }));
  const folha = within(await screen.findByRole('dialog', { name: 'Salário' }));
  expect(await folha.findByText('Algo deu errado do nosso lado.')).toBeTruthy();
  falha = false;
  fireEvent.click(folha.getByRole('button', { name: 'Tentar de novo' }));
  expect(await folha.findByRole('button', { name: 'Editar' })).toBeTruthy();
});

test('a entrada que saiu da lista (outro aparelho) fecha a folha, sem deixar casa no histórico', async () => {
  window.history.pushState({ casa: 'antes da folha' }, '');
  await abrir({ 'GET /api/v1/entradas': { status: 200, corpo: [] } });
  fireEvent.click(screen.getByRole('button', { name: /^Salário/ }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  await waitFor(() => expect(window.history.state).toEqual({ casa: 'antes da folha' }));
});

// ---------- em Ajustes ----------

async function abrirAjustes(rotas: Record<string, Rota> = {}) {
  window.history.replaceState(null, '', '/?aba=mais');
  const api = instalarApiFalsa({
    ...ROTAS_DA_S03,
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/meses/*': { status: 200, corpo: A_RECEBER },
    'GET /api/v1/entradas': { status: 200, corpo: [SALARIO] },
    'GET /api/v1/contas-fixas': { status: 200, corpo: [ALUGUEL] },
    ...rotas,
  });
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: /^Entradas e contas/ }));
  await screen.findByRole('heading', { name: 'Entradas e contas' });
  return api;
}

test('RF06 a entrada que não vem neste mês não tem linha no ano, mas se acha em Ajustes, e a marca sai', async () => {
  const { chamadas } = await abrirAjustes({
    'GET /api/v1/meses/*': { status: 200, corpo: detalheDoMes({ linhas: [] }) },
    'GET /api/v1/entradas': {
      status: 200,
      corpo: [{ ...SALARIO, excecoes: [{ id: 7, mes: '2026-12', tipo: 'nao_vai_vir', data_nova: null }] }],
    },
    'DELETE /api/v1/entradas/1/excecoes/7': { status: 200, corpo: { operacao_id: 26, item: null } },
  });
  const linha = await screen.findByRole('button', { name: /^Salário/ });
  expect(linha.textContent).toContain('não vem em dezembro');
  fireEvent.click(linha);

  const folha = within(await screen.findByRole('dialog', { name: 'Salário' }));
  expect(await folha.findByText(/não vem\. Está fora da conta do mês\./)).toBeTruthy();
  expect(folha.queryByRole('button', { name: 'Recebi' })).toBeNull();
  fireEvent.click(folha.getByRole('button', { name: 'Vai vir neste mês' }));
  expect(await screen.findByText('Salário: vem em dezembro')).toBeTruthy();
  expect(mudanca(chamadas)?.caminho).toBe('/api/v1/entradas/1/excecoes/7');
});

test('RF07 a conta fixa abre a mesma folha em Ajustes, com o mês de hoje', async () => {
  await abrirAjustes();
  fireEvent.click(await screen.findByRole('button', { name: /^Aluguel/ }));
  const folha = within(await screen.findByRole('dialog', { name: 'Aluguel' }));
  expect(folha.getByText('R$ 1.580 · vence dia 10')).toBeTruthy();
  expect(await folha.findByRole('button', { name: 'Paguei' })).toBeTruthy();
});

test('Adicionar em Ajustes oferece a entrada e a conta fixa, e a lista se atualiza', async () => {
  let contas = [ALUGUEL];
  await abrirAjustes({
    'GET /api/v1/contas-fixas': () => ({ status: 200, corpo: contas }),
    'POST /api/v1/contas-fixas': () => {
      contas = [ALUGUEL, { ...ALUGUEL, id: 2, nome: 'Internet' }];
      return { status: 201, corpo: { operacao_id: 27, item: contas[1] } };
    },
  });
  fireEvent.click(await screen.findByRole('button', { name: 'Adicionar' }));
  const folha = within(await screen.findByRole('dialog', { name: 'Novo' }));
  expect(folha.queryByRole('button', { name: 'Gasto' })).toBeNull();
  fireEvent.click(folha.getByRole('button', { name: 'Conta fixa' }));
  preencher('Nome', 'Internet');
  preencher('Valor (R$)', '110');
  preencher('Vence dia', '15');
  fireEvent.click(folha.getByRole('button', { name: 'Salvar' }));
  expect(await screen.findByText('Conta fixa salva')).toBeTruthy();
  expect(await screen.findByRole('button', { name: /^Internet/ })).toBeTruthy();
});

test('sem nada cadastrado, a lista diz isso', async () => {
  await abrirAjustes({
    'GET /api/v1/entradas': { status: 200, corpo: [] },
    'GET /api/v1/contas-fixas': { status: 200, corpo: [] },
  });
  expect(await screen.findByText('Nenhuma entrada ou conta ainda.')).toBeTruthy();
});

test('RN24 pausar vale do mês aberto em diante; a pausada, em Ajustes, pode voltar', async () => {
  let conta = ALUGUEL;
  const { chamadas } = await abrir({
    'GET /api/v1/contas-fixas': () => ({ status: 200, corpo: [conta] }),
    'POST /api/v1/contas-fixas/1/pausar': () => {
      conta = { ...ALUGUEL, status: [...ALUGUEL.status, { status: 'pausada', desde_mes: '2026-12' }] };
      return { status: 200, corpo: { operacao_id: 40, item: conta } };
    },
    'POST /api/v1/contas-fixas/1/reativar': { status: 200, corpo: { operacao_id: 41, item: ALUGUEL } },
    'GET /api/v1/compras-parceladas': { status: 200, corpo: [] },
    'GET /api/v1/banco': { status: 200, corpo: [] },
  });
  const folha = await abrirLinha('Aluguel');
  fireEvent.click(folha.getByRole('button', { name: 'Pausar' }));
  expect(await screen.findByText('Aluguel: pausada a partir de dezembro')).toBeTruthy();
  expect(mudanca(chamadas)?.corpo).toEqual({ desde_mes: '2026-12' });

  fireEvent.click(screen.getByRole('button', { name: 'Ajustes' }));
  fireEvent.click(await screen.findByRole('button', { name: /^Entradas e contas/ }));
  fireEvent.click(await screen.findByRole('button', { name: /Aluguel.*pausada/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Reativar' }));
  expect(await screen.findByText('Aluguel: ativa a partir de dezembro')).toBeTruthy();
});
