import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import { App } from '../App';
import { SESSAO_ABERTA, type Rota, detalheDoMes, erro, instalarApiFalsa } from '../teste/api-falsa';

const ESTADO_LIMPO = { ultima_busca: null, ultima_revisao: null, ultimo_backup: null, avisos: [] };

const REVISAO = {
  feito: [{ operacao_id: 51, descricao: 'Aluguel R$ 1.200: marquei como pago', quem: 'busca' }],
  perguntas: [
    {
      id: 9,
      tipo: 'categoria',
      texto: 'Pix de R$ 18 para João S.: foi o quê?',
      opcoes: ['Comida', 'Transporte', 'Outro'],
      lancamento_id: 31,
    },
  ],
  ia_pausada: false,
  a_conferir: 2,
};

function abrirChat(rotas: Record<string, Rota>) {
  const api = instalarApiFalsa({
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/meses/*': { status: 200, corpo: detalheDoMes() },
    'GET /api/v1/estado': { status: 200, corpo: ESTADO_LIMPO },
    'GET /api/v1/revisao*': { status: 200, corpo: REVISAO },
    'GET /api/v1/mensagens': { status: 200, corpo: { itens: [], proximo_cursor: null } },
    ...rotas,
  });
  render(<App />);
  return api;
}

test('RF27 o app abre no Chat com a sobra do mês no topo', async () => {
  abrirChat({});
  expect(await screen.findByRole('button', { name: /^sobram R\$ 420$/ })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Chat' }).getAttribute('aria-current')).toBe('page');
});

test('RF27 revisão mostra o feito com Desfazer e a pergunta com botões', async () => {
  const api = abrirChat({
    'POST /api/v1/operacoes/51/desfazer': { status: 200, corpo: { operacao_id: 52 } },
  });

  expect(await screen.findByText('Resumo de hoje')).toBeTruthy();
  expect(screen.getByText('Aluguel R$ 1.200: marquei como pago')).toBeTruthy();
  const grupo = screen.getByRole('group', { name: 'Pix de R$ 18 para João S.: foi o quê?' });
  expect(
    within(grupo)
      .getAllByRole('button')
      .map((b) => b.textContent),
  ).toEqual(['Comida', 'Transporte', 'Outro']);

  fireEvent.click(screen.getByRole('button', { name: 'Desfazer: Aluguel R$ 1.200: marquei como pago' }));
  expect(await screen.findByText('Desfeito')).toBeTruthy();
  const desfazer = api.chamadas.find((c) => c.caminho === '/api/v1/operacoes/51/desfazer');
  expect(desfazer?.cabecalhos.get('Chave-Comando')).toBeTruthy();
});

test('RF28 tocar num botão manda a resposta e tira a pergunta', async () => {
  let respondida = false;
  const api = abrirChat({
    'GET /api/v1/revisao*': () => ({
      status: 200,
      corpo: respondida ? { ...REVISAO, perguntas: [] } : REVISAO,
    }),
    'POST /api/v1/perguntas/9/responder': () => {
      respondida = true;
      return { status: 200, corpo: { operacao_id: 60, item: {} } };
    },
  });

  fireEvent.click(await screen.findByRole('button', { name: 'Comida' }));

  expect(await screen.findByText('Anotado: Comida')).toBeTruthy();
  await waitFor(() => expect(screen.queryByText('Pix de R$ 18 para João S.: foi o quê?')).toBeNull());
  expect(api.chamadas.find((c) => c.caminho === '/api/v1/perguntas/9/responder')?.corpo).toEqual({
    resposta: 'Comida',
  });
  expect(screen.getByRole('button', { name: 'Desfazer' })).toBeTruthy();
});

test('RF28 "Está tudo certo" confere o que falta e diz quantos', async () => {
  const api = abrirChat({
    'POST /api/v1/revisao/tudo-certo': { status: 200, corpo: { operacao_id: 70, item: { conferidos: 3 } } },
  });

  fireEvent.click(await screen.findByRole('button', { name: 'Está tudo certo' }));

  expect(await screen.findByText('3 lançamentos conferidos')).toBeTruthy();
  const chamada = api.chamadas.find((c) => c.caminho === '/api/v1/revisao/tudo-certo');
  expect((chamada?.corpo as { dia: string }).dia).toMatch(/^\d{4}-\d{2}-\d{2}$/);
});

test('"Está tudo certo" sem nada para conferir mostra a mensagem do servidor', async () => {
  abrirChat({
    'POST /api/v1/revisao/tudo-certo': {
      status: 409,
      corpo: erro('CONFLITO', 'Não há nada para conferir hoje.'),
    },
  });

  fireEvent.click(await screen.findByRole('button', { name: 'Está tudo certo' }));

  expect((await screen.findByRole('alert')).textContent).toBe('Não há nada para conferir hoje.');
});

test('sem nada na revisão, diz isso em uma linha', async () => {
  abrirChat({
    'GET /api/v1/revisao*': {
      status: 200,
      corpo: { feito: [], perguntas: [], ia_pausada: false, a_conferir: 0 },
    },
  });
  expect(await screen.findByText('Nada para conferir hoje.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Está tudo certo' })).toBeNull();
});

test('RF27 num dia sem nada novo, com lançamento do banco não conferido, mostra "Está tudo certo"', async () => {
  abrirChat({
    'GET /api/v1/revisao*': {
      status: 200,
      corpo: { feito: [], perguntas: [], ia_pausada: false, a_conferir: 3 },
    },
  });
  expect(await screen.findByText('Nada novo hoje.')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Está tudo certo' })).toBeTruthy();
});

test('RF27 com tudo conferido, "Está tudo certo" não aparece, mesmo com o resumo do dia', async () => {
  abrirChat({ 'GET /api/v1/revisao*': { status: 200, corpo: { ...REVISAO, a_conferir: 0 } } });
  expect(await screen.findByText('Aluguel R$ 1.200: marquei como pago')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Está tudo certo' })).toBeNull();
});

test('IA pausada aparece sem tom de erro', async () => {
  abrirChat({ 'GET /api/v1/revisao*': { status: 200, corpo: { ...REVISAO, ia_pausada: true } } });

  const pausada = await screen.findByText('IA pausada. O que ela não sabe fica para você.');
  expect(pausada.classList.contains('erro')).toBe(false);
  expect(pausada.closest('[role="alert"]')).toBeNull();
  expect(screen.getByText('Aluguel R$ 1.200: marquei como pago')).toBeTruthy();
});

test('RNF11 aviso do banco aparece no topo ao abrir', async () => {
  abrirChat({
    'GET /api/v1/estado': {
      status: 200,
      corpo: {
        ...ESTADO_LIMPO,
        avisos: [{ tipo: 'banco', mensagem: 'Não consegui buscar no Nubank hoje. Tento de novo amanhã.' }],
      },
    },
  });

  const avisos = await screen.findByRole('list', { name: 'Avisos' });
  expect(avisos.textContent).toBe('Não consegui buscar no Nubank hoje. Tento de novo amanhã.');
});

test('erro da revisão aparece com a mensagem', async () => {
  abrirChat({
    'GET /api/v1/revisao*': { status: 500, corpo: erro('ERRO_INTERNO', 'A revisão não carregou.') },
  });
  expect(await screen.findByText('A revisão de hoje não carregou.')).toBeTruthy();
});
