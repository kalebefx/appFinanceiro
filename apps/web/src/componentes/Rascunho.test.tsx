// Fechar o app no meio de um formulário não perde o que foi digitado, e nada fica no aparelho depois de sair (RNF13).
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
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

const FORMULARIOS = 'appfinanceiro-formularios';
const UM_DIA_MS = 24 * 60 * 60 * 1000;
const SEM_SESSAO: Rota = { status: 401, corpo: erro('NAO_AUTENTICADO', 'Entre para continuar.') };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T12:00:00-03:00') });
});
afterEach(() => {
  vi.useRealTimers();
});

const guardado = () => localStorage.getItem(FORMULARIOS);
const tocar = async (nome: string | RegExp) =>
  fireEvent.click(await screen.findByRole('button', { name: nome }));
const campo = (rotulo: string) => screen.getByLabelText<HTMLInputElement | HTMLSelectElement>(rotulo);
const preencher = (rotulo: string, valor: string) =>
  fireEvent.change(campo(rotulo), { target: { value: valor } });
const folhaFechou = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

function abrirApp(rotas: Record<string, Rota> = {}) {
  const api = instalarApiFalsa({
    ...ROTAS_DA_S03,
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/meses/*': { status: 200, corpo: detalheDoMes() },
    'GET /api/v1/categorias': { status: 200, corpo: CATEGORIAS },
    'GET /api/v1/cartoes': { status: 200, corpo: CARTOES },
    'GET /api/v1/compras-parceladas': { status: 200, corpo: [] },
    'GET /api/v1/banco': { status: 200, corpo: [] },
    'GET /api/v1/lancamentos': { status: 200, corpo: { itens: [lancamento()], proximo_cursor: null } },
    ...rotas,
  });
  render(<App />);
  return api;
}

/** Fechar o app de verdade não desmonta a tela: o que estava no aparelho naquela hora é o que fica. */
function fecharOApp() {
  const antes = Object.fromEntries(
    Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '').map((k) => [
      k,
      localStorage.getItem(k) ?? '',
    ]),
  );
  cleanup();
  localStorage.clear();
  for (const [k, v] of Object.entries(antes)) localStorage.setItem(k, v);
  window.history.replaceState(null, '', '/');
}

async function abrirGasto() {
  await tocar('Seu ano');
  await tocar('Novo');
  await tocar('Gasto');
  await screen.findByRole('option', { name: 'Transporte' });
}

async function abrirDividas() {
  await tocar('Ajustes');
  await tocar(/^Dívidas/);
}

async function editarGeladeira() {
  await abrirDividas();
  fireEvent.click(await screen.findByText('Geladeira'));
  await tocar('Editar');
}

test('o gasto no cartão e parcelado volta inteiro depois de fechar o app', async () => {
  abrirApp();
  await abrirGasto();
  preencher('O que foi', 'Fone');
  preencher('Valor (R$)', '100');
  preencher('Categoria', '2');
  preencher('Forma de pagamento', 'cartao');
  await screen.findByRole('option', { name: 'Nubank' });
  preencher('Cartão', '3');
  fireEvent.click(screen.getByLabelText('Parcelado'));
  preencher('Número de parcelas', '3');
  fecharOApp();

  abrirApp();
  await abrirGasto();
  await screen.findByRole('option', { name: 'Nubank' });
  expect(campo('O que foi').value).toBe('Fone');
  expect(campo('Valor total (R$)').value).toBe('100');
  expect(campo('Categoria').value).toBe('2');
  expect(campo('Forma de pagamento').value).toBe('cartao');
  expect(campo('Cartão').value).toBe('3');
  expect(campo('Número de parcelas').value).toBe('3');
});

test('só abrir o formulário não guarda nada, e apagar o que digitou também não', async () => {
  abrirApp();
  await abrirGasto();
  expect(guardado()).toBeNull();
  preencher('O que foi', 'Fone');
  expect(guardado()).toContain('Fone');
  preencher('O que foi', '');
  expect(guardado()).toBeNull();
});

test('fechar a folha de propósito joga o rascunho fora', async () => {
  abrirApp();
  await abrirGasto();
  preencher('O que foi', 'Fone');
  fireEvent.keyDown(window, { key: 'Escape' });
  await folhaFechou();
  expect(guardado()).toBeNull();
  await abrirGasto();
  expect(campo('O que foi').value).toBe('');
});

test('salvar joga o rascunho fora', async () => {
  abrirApp({ 'POST /api/v1/lancamentos': { status: 201, corpo: { operacao_id: 7, item: { id: 50 } } } });
  await abrirGasto();
  preencher('O que foi', 'Mercado');
  preencher('Valor (R$)', '40');
  await tocar('Anotar');
  await screen.findByText('Gasto anotado');
  await folhaFechou();
  expect(guardado()).toBeNull();
});

test('o rascunho vence em 24 horas, e sai do aparelho só de abrir o app', async () => {
  abrirApp();
  await abrirGasto();
  preencher('O que foi', 'Fone');
  fecharOApp();

  vi.setSystemTime(Date.now() + UM_DIA_MS - 1000);
  abrirApp();
  await screen.findByRole('button', { name: 'Seu ano' });
  expect(guardado()).toContain('Fone');
  // Reabrir a folha sem digitar não renova as 24 horas.
  await abrirGasto();
  expect(campo('O que foi').value).toBe('Fone');
  fecharOApp();

  vi.setSystemTime(Date.now() + 1000);
  abrirApp();
  await screen.findByRole('button', { name: 'Seu ano' });
  expect(guardado()).toBeNull();
});

test('o gasto digitado ontem volta com a data de ontem, e não com a de hoje', async () => {
  abrirApp();
  await abrirGasto();
  preencher('O que foi', 'Fone');
  fecharOApp();

  vi.setSystemTime(Date.now() + 18 * 60 * 60 * 1000);
  abrirApp();
  await abrirGasto();
  expect(campo('O que foi').value).toBe('Fone');
  expect(campo('Data').value).toBe('2026-12-15');
});

test('o desejo volta com o preço, as parcelas e o mês', async () => {
  abrirApp();
  await tocar('Seu ano');
  await tocar('Adicionar desejo');
  preencher('O que você quer', 'Tênis');
  preencher('Preço (R$)', '300');
  preencher('Parcelas', '2');
  preencher('Mês', '2027-02');
  fecharOApp();

  abrirApp();
  await tocar('Seu ano');
  await tocar('Adicionar desejo');
  expect(['O que você quer', 'Preço (R$)', 'Parcelas', 'Mês'].map((r) => campo(r).value)).toEqual([
    'Tênis',
    '300',
    '2',
    '2027-02',
  ]);
});

test('RN11 a dívida nova volta com o valor da parcela, e não como total', async () => {
  abrirApp();
  await abrirDividas();
  await tocar('Adicionar');
  preencher('A quem você deve', 'Ana');
  await tocar('Valor da parcela');
  preencher('Cada parcela (R$)', '50');
  fecharOApp();

  abrirApp();
  await abrirDividas();
  await tocar('Adicionar');
  expect(campo('A quem você deve').value).toBe('Ana');
  expect(campo('Cada parcela (R$)').value).toBe('50');
});

test('em edição, o rascunho volta para o mesmo registro com os mesmos dados', async () => {
  abrirApp();
  await editarGeladeira();
  preencher('O que é', 'Geladeira nova');
  fecharOApp();

  abrirApp();
  await editarGeladeira();
  expect(campo('O que é').value).toBe('Geladeira nova');
  expect(campo('A quem você deve').value).toBe('Ana');
});

test('em edição, o cadastro que mudou no servidor vence o rascunho', async () => {
  abrirApp();
  await editarGeladeira();
  preencher('O que é', 'Geladeira nova');
  fecharOApp();
  localStorage.removeItem('appfinanceiro-consultas');

  abrirApp({ 'GET /api/v1/dividas': { status: 200, corpo: [divida({ pessoa: 'Bia' })] } });
  await editarGeladeira();
  expect(campo('O que é').value).toBe('Geladeira');
  expect(campo('A quem você deve').value).toBe('Bia');
  expect(guardado()).toBeNull();
});

test('em edição, o dado novo que chega com a folha já aberta também vence o rascunho', async () => {
  abrirApp();
  await editarGeladeira();
  preencher('O que é', 'Geladeira nova');
  fecharOApp();

  let pessoa = 'Ana';
  abrirApp({ 'GET /api/v1/dividas': () => ({ status: 200, corpo: [divida({ pessoa })] }) });
  await editarGeladeira();
  expect(campo('O que é').value).toBe('Geladeira nova');
  pessoa = 'Bia';
  fireEvent(window, new Event('visibilitychange'));
  fireEvent(document, new Event('visibilitychange'));
  await waitFor(() => expect(campo('A quem você deve').value).toBe('Bia'));
  expect(campo('O que é').value).toBe('Geladeira');
  expect(guardado()).toBeNull();
});

test.each([
  ['Sair', 'DELETE /api/v1/sessao'],
  ['Sair de todos os aparelhos', 'DELETE /api/v1/sessoes'],
])('RNF13 "%s" tira o rascunho do aparelho', async (botao, rota) => {
  abrirApp();
  await abrirGasto();
  preencher('O que foi', 'Fone');
  fecharOApp();

  let aberta = true;
  abrirApp({
    'GET /api/v1/sessao': () => (aberta ? SESSAO_ABERTA : SEM_SESSAO) as { status: number },
    [rota]: () => {
      aberta = false;
      return { status: 204 };
    },
  });
  await tocar('Ajustes');
  expect(guardado()).toContain('Fone');
  await tocar(botao);
  if (botao !== 'Sair') {
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Sair de todos' }));
  }
  await screen.findByRole('link', { name: 'Entrar com Google' });
  expect(guardado()).toBeNull();
});

test('RNF13 sessão fechada de outro aparelho tira o rascunho daqui ao abrir o app', async () => {
  abrirApp();
  await abrirGasto();
  preencher('O que foi', 'Fone');
  fecharOApp();

  abrirApp({ 'GET /api/v1/sessao': SEM_SESSAO });
  await screen.findByRole('link', { name: 'Entrar com Google' });
  await waitFor(() => expect(guardado()).toBeNull());
});

test.each([
  ['estragado', '{"gasto":'],
  ['de outro formato', '{"gasto":{"em":1,"versao":"","valores":{"descricao":3}},"entrada":null}'],
])('o guardado %s é ignorado', async (_qual, texto) => {
  localStorage.setItem(FORMULARIOS, texto);
  abrirApp();
  await abrirGasto();
  expect(campo('O que foi').value).toBe('');
  preencher('O que foi', 'Fone');
  expect(guardado()).toContain('Fone');
});

test('com o armazenamento falhando, o formulário salva normalmente', async () => {
  const real = localStorage;
  const falha = () => {
    throw new DOMException('cheio', 'QuotaExceededError');
  };
  vi.stubGlobal(
    'localStorage',
    new Proxy(real, {
      get: (alvo, nome) => {
        const valor: unknown = Reflect.get(alvo, nome, alvo);
        if (typeof valor !== 'function') return valor;
        return (chave: string, ...resto: string[]) =>
          chave === FORMULARIOS
            ? falha()
            : (valor as (...a: string[]) => unknown).call(alvo, chave, ...resto);
      },
    }),
  );
  const { chamadas } = abrirApp({
    'POST /api/v1/lancamentos': { status: 201, corpo: { operacao_id: 7, item: { id: 50 } } },
  });
  await abrirGasto();
  preencher('O que foi', 'Mercado');
  preencher('Valor (R$)', '40');
  await tocar('Anotar');
  expect(await screen.findByText('Gasto anotado')).toBeTruthy();
  expect(chamadas.find((c) => c.metodo === 'POST')?.corpo).toMatchObject({ descricao: 'Mercado' });
});
