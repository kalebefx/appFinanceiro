import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import { App } from '../App';
import { SESSAO_ABERTA, type Rota, detalheDoMes, erro, instalarApiFalsa } from '../teste/api-falsa';

const AJUSTES = {
  desde_mes: '2026-12',
  dia_a_dia_centavos: 100000,
  folga_pct_centesimos: 500,
  folga_minima_centavos: 5000,
  sugestao_dia_a_dia_centavos: null as number | null,
};
const NUNCA_MUDOU = { ...AJUSTES, desde_mes: null, dia_a_dia_centavos: null };

async function abrir(ajustes: object = AJUSTES, rotas: Record<string, Rota> = {}) {
  window.history.replaceState(null, '', '/?aba=mais');
  const api = instalarApiFalsa({
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/meses/*': { status: 200, corpo: detalheDoMes() },
    'GET /api/v1/ajustes': { status: 200, corpo: ajustes },
    'PUT /api/v1/ajustes': { status: 200, corpo: { operacao_id: 30, item: ajustes } },
    ...rotas,
  });
  render(<App />);
  const linha = await screen.findByRole('button', { name: /^Dia a dia e folga/ });
  await waitFor(() => expect(linha).toHaveProperty('disabled', false));
  return { ...api, linha };
}

async function abrirFolha(linha: HTMLElement) {
  fireEvent.click(linha);
  return within(await screen.findByRole('dialog', { name: 'Dia a dia e folga' }));
}

const preencher = (rotulo: string, valor: string) =>
  fireEvent.change(screen.getByLabelText(rotulo), { target: { value: valor } });

test('RF63 mostra o dia a dia e a folga, e muda só o que a pessoa mexeu', async () => {
  const { chamadas, linha } = await abrir();
  expect(linha.textContent).toContain('R$ 1.000 por mês · folga de R$ 50');
  const folha = await abrirFolha(linha);
  expect(screen.getByLabelText('Dia a dia, por mês (R$)')).toHaveProperty('value', '1.000');
  expect(folha.getByText(/Ela é 5% do que entra, e nunca menos que este valor/)).toBeTruthy();
  expect(folha.queryByRole('button', { name: /sugestão/ })).toBeNull();
  preencher('Dia a dia, por mês (R$)', '1.200');
  fireEvent.click(folha.getByRole('button', { name: 'Salvar' }));

  expect(await screen.findByText('Dia a dia e folga salvos')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Desfazer' })).toBeTruthy();
  const put = chamadas.find((c) => c.metodo === 'PUT');
  expect(put?.corpo).toEqual({ dia_a_dia_centavos: 120000 });
  expect(put?.cabecalhos.get('Chave-Comando')).toBeTruthy();
});

test('RN13 zero vale nos dois: sem dia a dia reservado e sem folga mínima', async () => {
  const { chamadas, linha } = await abrir();
  const folha = await abrirFolha(linha);
  preencher('Dia a dia, por mês (R$)', '0');
  preencher('Folga mínima (R$)', '0');
  fireEvent.click(folha.getByRole('button', { name: 'Salvar' }));
  await screen.findByText('Dia a dia e folga salvos');
  expect(chamadas.find((c) => c.metodo === 'PUT')?.corpo).toEqual({
    dia_a_dia_centavos: 0,
    folga_minima_centavos: 0,
  });
});

test('RF63 com sugestão do servidor, um toque preenche o campo', async () => {
  const { chamadas, linha } = await abrir({ ...NUNCA_MUDOU, sugestao_dia_a_dia_centavos: 87050 });
  expect(linha.textContent).toContain('Dia a dia ainda sem valor');
  const folha = await abrirFolha(linha);
  fireEvent.click(folha.getByRole('button', { name: 'Usar a sugestão: R$ 870,50' }));
  expect(screen.getByLabelText('Dia a dia, por mês (R$)')).toHaveProperty('value', '870,50');
  fireEvent.click(folha.getByRole('button', { name: 'Salvar' }));
  await screen.findByText('Dia a dia e folga salvos');
  expect(chamadas.find((c) => c.metodo === 'PUT')?.corpo).toEqual({ dia_a_dia_centavos: 87050 });
});

test('valor em branco ou fora do formato avisa no campo, sem chamar o servidor', async () => {
  const { chamadas, linha } = await abrir(NUNCA_MUDOU);
  const folha = await abrirFolha(linha);
  preencher('Folga mínima (R$)', 'cem');
  fireEvent.click(folha.getByRole('button', { name: 'Salvar' }));
  expect(await folha.findByText('Digite o valor. Pode ser 0.')).toBeTruthy();
  expect(folha.getByText('Use o formato 19,90.')).toBeTruthy();
  expect(chamadas.some((c) => c.metodo === 'PUT')).toBe(false);
});

test('erro ao ler os ajustes aparece na linha, e o toque tenta de novo', async () => {
  let falha = true;
  const { linha } = await abrir(AJUSTES, {
    'GET /api/v1/ajustes': () =>
      falha
        ? { status: 500, corpo: erro('ERRO_INTERNO', 'Algo deu errado do nosso lado.') }
        : { status: 200, corpo: AJUSTES },
  });
  expect(linha.textContent).toContain('Algo deu errado do nosso lado.');
  falha = false;
  fireEvent.click(linha);
  await waitFor(() => expect(linha.textContent).toContain('R$ 1.000 por mês'));
});
