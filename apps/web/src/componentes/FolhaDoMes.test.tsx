import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { criarCliente } from '../consultas';
import { type Rota, detalheDoMes, erro, instalarApiFalsa, resumosDoAno } from '../teste/api-falsa';
import { FolhaDoMes } from './FolhaDoMes';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T12:00:00-03:00') });
});
afterEach(() => {
  vi.useRealTimers();
});

const ANO = resumosDoAno({
  '2027-01': { livre_centavos: 8000, situacao: 'apertado' },
  '2027-02': {
    livre_centavos: -5000,
    situacao: 'negativo',
    parcelas_centavos: 3333,
    desejos_centavos: 30000,
    buraco_anterior_centavos: -1000,
  },
});
const linha = { real_centavos: null, estado: 'previsto' as const, ligado_a: 2 };
const LINHAS_DE_FEVEREIRO = [
  ...detalheDoMes().linhas,
  { ...linha, tipo: 'divida', descricao: 'Geladeira (3/3)', previsto_centavos: 3333 },
  { ...linha, tipo: 'desejo', descricao: 'Tênis', previsto_centavos: 30000 },
];

function abrir(rotas: Record<string, Rota> = {}) {
  const aoAbrirNoAno = vi.fn();
  const api = instalarApiFalsa({
    'GET /api/v1/meses': { status: 200, corpo: ANO },
    'GET /api/v1/meses/*': ({ caminho }) => {
      const mes = caminho.slice(-7);
      const linhas = mes === '2027-02' ? LINHAS_DE_FEVEREIRO : detalheDoMes().linhas;
      return { status: 200, corpo: { ...ANO.find((m) => m.mes === mes), linhas } };
    },
    ...rotas,
  });
  function Tela() {
    const [aberta, setAberta] = useState(false);
    return (
      <>
        <button type="button" onClick={() => setAberta(true)}>
          De onde vem
        </button>
        {aberta && <FolhaDoMes mes="2026-12" aoFechar={() => setAberta(false)} aoAbrirNoAno={aoAbrirNoAno} />}
      </>
    );
  }
  render(
    <QueryClientProvider client={criarCliente()}>
      <Tela />
    </QueryClientProvider>,
  );
  const botao = screen.getByRole('button', { name: 'De onde vem' });
  botao.focus();
  fireEvent.click(botao);
  return {
    ...api,
    aoAbrirNoAno,
    botao,
    folha: within(screen.getByRole('dialog', { name: 'A conta do mês' })),
  };
}

/** As linhas da conta como a pessoa lê: "Contas fixas" → "− R$ 1.580". */
const conta = (folha: { getAllByRole: (papel: 'listitem') => HTMLElement[] }) =>
  Object.fromEntries(
    folha
      .getAllByRole('listitem')
      .map((li) => [li.querySelector('b')?.textContent, li.querySelector('.n')?.textContent]),
  );

test('RF20 a folha do mês mostra a conta inteira, com os números do servidor', async () => {
  const { folha } = abrir();

  expect((await folha.findByText('R$ 420', { selector: '.etq b' })).parentElement?.className).toBe('etq');
  expect(conta(folha)).toEqual({
    Entra: '+ R$ 3.000',
    'Contas fixas': '− R$ 1.580',
    'Dia a dia': '− R$ 1.000',
    'Parcelas e dívidas': 'R$ 0',
    'Contas futuras': 'R$ 0',
    Livre: 'R$ 420',
  });
  expect(folha.getAllByText('nada neste mês')).toHaveLength(2);
  expect(await folha.findByText('Salário')).toBeTruthy();
});

test('RF21 as setas e os 12 meses trocam o mês ali mesmo', async () => {
  const { folha, aoAbrirNoAno } = abrir();
  const grade = within(folha.getByRole('group', { name: 'Escolher o mês' }));
  expect(grade.getAllByRole('button')).toHaveLength(12);
  expect(grade.getByRole('button', { name: /^Dezembro/ }).getAttribute('aria-pressed')).toBe('true');
  expect(folha.getByRole('button', { name: 'Mês anterior' }).getAttribute('aria-disabled')).toBe('true');

  fireEvent.click(folha.getByRole('button', { name: 'Próximo mês' }));
  expect(folha.getByRole('heading', { name: 'Janeiro de 2027' })).toBeTruthy();
  expect((await folha.findByText('R$ 80', { selector: '.etq b' })).parentElement?.className).toBe('etq warn');

  fireEvent.click(await grade.findByRole('button', { name: 'Fevereiro de 2027, ajustar' }));
  const falta = (await folha.findByText('R$ 50', { selector: '.etq b' })).parentElement;
  expect(falta?.className).toBe('etq bad');
  expect(falta?.textContent).toBe('faltam R$ 50');
  expect(await folha.findByText('Geladeira (3/3)')).toBeTruthy();
  expect(folha.getByText('Tênis')).toBeTruthy();
  expect(conta(folha)).toMatchObject({
    'Parcelas e dívidas': '− R$ 33,33',
    Desejos: '− R$ 300',
    'Faltou no mês anterior': '− R$ 10',
    Falta: 'R$ 50',
  });

  fireEvent.click(folha.getByRole('button', { name: 'Abrir no Seu ano' }));
  expect(aoAbrirNoAno).toHaveBeenCalledWith('2027-02');
});

test('o foco vai para o título ao abrir, fica na seta ao trocar e volta ao botão ao fechar', async () => {
  const { folha, botao } = abrir();
  expect(document.activeElement).toBe(folha.getByRole('heading', { name: 'Dezembro' }));

  const seta = folha.getByRole('button', { name: 'Próximo mês' });
  seta.focus();
  fireEvent.click(seta);
  await folha.findByRole('heading', { name: 'Janeiro de 2027' });
  expect(document.activeElement).toBe(seta);

  fireEvent.click(folha.getByRole('button', { name: 'Fechar' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(document.activeElement).toBe(botao);
});

test('a conta que não chega mostra o erro, com "Tentar de novo"', async () => {
  const falhou = { status: 500, corpo: erro('ERRO_INTERNO', 'A conta falhou. Tente de novo.') };
  let responde = false;
  const { folha } = abrir({
    'GET /api/v1/meses': () => (responde ? { status: 200, corpo: ANO } : falhou),
    'GET /api/v1/meses/*': () => (responde ? { status: 200, corpo: detalheDoMes() } : falhou),
  });
  expect(await folha.findByText('A conta falhou. Tente de novo.')).toBeTruthy();
  responde = true;
  fireEvent.click(folha.getByRole('button', { name: 'Tentar de novo' }));
  expect(await folha.findByText('R$ 420', { selector: '.etq b' })).toBeTruthy();
});

test('sem conexão, o mês que não está guardado diz isso', async () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  act(() => void window.dispatchEvent(new Event('offline')));
  const { folha } = abrir();
  await waitFor(() =>
    expect(folha.getByText('Sem conexão, e este mês ainda não foi aberto neste aparelho.')).toBeTruthy(),
  );
});
