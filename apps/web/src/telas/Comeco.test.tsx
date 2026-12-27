// Seu começo (S06; RF64): nada vem marcado, a pessoa ajusta o valor, e só o que ela marcou vai para o servidor.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import { App } from '../App';
import {
  detalheDoMes,
  erro,
  instalarApiFalsa,
  ROTAS_DA_S03,
  SESSAO_ABERTA,
  type Rota,
} from '../teste/api-falsa';

const CONEXAO = {
  id: 1,
  banco_nome: 'Nubank',
  status_pluggy: 'UPDATED',
  ultima_atualizacao_pluggy_em: null,
  autorizacao_vence_em: null,
  data_inicio: '2026-12-01',
  contas: [],
  ultima_busca: null,
};
const EMPRESA = { nome: 'EMPRESA LTDA', documento: '99888777000166', nome_extrato: null };
const ACADEMIA = { nome: 'ACADEMIA', documento: null, nome_extrato: 'ACADEMIA BOA FORMA' };
const SUGESTOES = {
  salario: { ...EMPRESA, valor_centavos: 300000, dia_inicio: 5, dia_fim: 7 },
  contas_fixas: [{ ...ACADEMIA, tipo: 'saude', valor_centavos: 9000, valor_varia: 0, dia_vencimento: 8 }],
  dia_a_dia_centavos: 120000,
  dia_a_dia_meses: 3,
  guardado_inicial_centavos: -5000,
};

async function abrir(sugestoes: Rota) {
  const api = instalarApiFalsa({
    'GET /api/v1/sessao': SESSAO_ABERTA,
    ...ROTAS_DA_S03,
    'GET /api/v1/meses/*': { status: 200, corpo: detalheDoMes() },
    'GET /api/v1/cartoes': { status: 200, corpo: [] },
    'GET /api/v1/compras-parceladas': { status: 200, corpo: [] },
    'GET /api/v1/banco': { status: 200, corpo: [CONEXAO] },
    'GET /api/v1/banco/conexoes/1/renovar': { status: 200, corpo: { url: 'https://meu.pluggy.ai' } },
    'GET /api/v1/comeco/sugestoes': sugestoes,
    'POST /api/v1/comeco/confirmar': { status: 201, corpo: { operacao_id: 60, confirmados: 2 } },
  });
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Ajustes' }));
  fireEvent.click(await screen.findByRole('button', { name: /Banco|Nubank/ }));
  const botao = await screen.findByRole('button', { name: 'Ver sugestões' });
  // O histórico só é lido quando a pessoa pede.
  expect(api.chamadas.some((c) => c.caminho.includes('comeco'))).toBe(false);
  fireEvent.click(botao);
  return { ...api, folha: within(await screen.findByRole('dialog', { name: 'Seu começo' })) };
}

const confirmou = (chamadas: { caminho: string; corpo: unknown }[]) =>
  chamadas.find((c) => c.caminho === '/api/v1/comeco/confirmar');

test('RF64 confirma só o que foi marcado, com o valor ajustado, e um Desfazer volta tudo', async () => {
  const { chamadas, folha } = await abrir({ status: 200, corpo: SUGESTOES });
  const caixas = await folha.findAllByRole('checkbox');
  expect(caixas).toHaveLength(4);
  for (const c of caixas) expect(c).toHaveProperty('checked', false);
  expect(folha.getByText('EMPRESA LTDA, do dia 5 ao 7')).toBeTruthy();
  expect(folha.getByText('Média dos últimos 3 meses')).toBeTruthy();

  fireEvent.click(folha.getByRole('button', { name: 'Confirmar' }));
  expect(await screen.findByText('Marque ao menos um item')).toBeTruthy();
  expect(confirmou(chamadas)).toBeUndefined();

  fireEvent.click(folha.getByRole('checkbox', { name: /^ACADEMIA/ }));
  fireEvent.click(folha.getByRole('checkbox', { name: /^Dia a dia/ }));
  fireEvent.change(folha.getByLabelText('Valor de Dia a dia (R$)'), { target: { value: '1.100' } });
  fireEvent.click(folha.getByRole('checkbox', { name: /^Guardado: −R\$ 50/ }));
  fireEvent.click(folha.getByRole('button', { name: 'Confirmar' }));
  expect(await screen.findByText('3 itens confirmados')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Desfazer' })).toBeTruthy();
  expect(confirmou(chamadas)?.corpo).toEqual({
    itens: [
      { item: 'conta_fixa', ...SUGESTOES.contas_fixas[0] },
      { item: 'dia_a_dia', valor_centavos: 110000 },
      { item: 'guardado', valor_centavos: -5000 },
    ],
  });
});

test('RF64 sem nada novo para sugerir, a tela diz', async () => {
  const vazio = { ...SUGESTOES, salario: null, contas_fixas: [], dia_a_dia_centavos: null };
  const { folha } = await abrir({ status: 200, corpo: { ...vazio, guardado_inicial_centavos: null } });
  expect(await folha.findByText(/^Nada novo para sugerir/)).toBeTruthy();
});

test('RNF08 com o banco fora, a folha mostra o motivo e "Tentar de novo"', async () => {
  const { chamadas, folha } = await abrir({
    status: 503,
    corpo: erro('BANCO_FORA', 'O Meu Pluggy não respondeu.'),
  });
  expect(await folha.findByText('O Meu Pluggy não respondeu.')).toBeTruthy();
  const lidas = () => chamadas.filter((c) => c.caminho === '/api/v1/comeco/sugestoes').length;
  const antes = lidas();
  fireEvent.click(folha.getByRole('button', { name: 'Tentar de novo' }));
  await waitFor(() => expect(lidas()).toBeGreaterThan(antes));
});
