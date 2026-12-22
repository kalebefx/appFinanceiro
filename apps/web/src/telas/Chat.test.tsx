import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { formatarReais } from '@appfinanceiro/core';
import { expect, test, vi } from 'vitest';
import { App } from '../App';
import type { EventoDoChat } from '../fluxo';
import {
  CATEGORIAS,
  ROTAS_DA_S03,
  SESSAO_ABERTA,
  type Rota,
  desejo,
  detalheDoMes,
  fluxoDoChat,
  instalarApiFalsa,
  lancamento,
  mensagem,
  respostaDoCabe,
} from '../teste/api-falsa';

const FIM: EventoDoChat = { tipo: 'fim', mensagem_id: 2 };
const ESTADO = { ultima_busca: null, ultima_revisao: null, avisos: [] };

async function abrirChat(rotas: Record<string, Rota> = {}) {
  const api = instalarApiFalsa({
    ...ROTAS_DA_S03,
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/meses/*': { status: 200, corpo: detalheDoMes() },
    'GET /api/v1/estado': { status: 200, corpo: ESTADO },
    'GET /api/v1/categorias': { status: 200, corpo: CATEGORIAS },
    'GET /api/v1/revisao*': {
      status: 200,
      corpo: { feito: [], perguntas: [], ia_pausada: false, a_conferir: 0 },
    },
    ...rotas,
  });
  render(<App />);
  await screen.findByRole('button', { name: /^(sobram|faltam) / });
  return api;
}

const campo = () => screen.getByRole('textbox', { name: 'Mensagem' });

function mandar(texto: string) {
  fireEvent.change(campo(), { target: { value: texto } });
  fireEvent.submit(campo());
}

const enviadas = (api: { chamadas: { metodo: string; caminho: string; cabecalhos: Headers }[] }) =>
  api.chamadas.filter((c) => c.metodo === 'POST' && c.caminho === '/api/v1/mensagens');
const chaveDe = (c: { cabecalhos: Headers } | undefined) => c?.cabecalhos.get('Chave-Comando');

test('RF12 o gasto anotado mostra Desfazer e Trocar categoria, e a sobra do topo muda', async () => {
  let livre = 42000;
  const api = await abrirChat({
    'GET /api/v1/meses/*': () => ({ status: 200, corpo: detalheDoMes({ livre_centavos: livre }) }),
    'POST /api/v1/mensagens': () => {
      livre = 39000;
      return fluxoDoChat([
        { tipo: 'operacao', operacao_id: 201, descricao: 'Lançou Mercado, R$ 30', lancamento_id: 10 },
        FIM,
      ]);
    },
    'GET /api/v1/lancamentos/10': { status: 200, corpo: lancamento() },
    'PATCH /api/v1/lancamentos/10': { status: 200, corpo: { operacao_id: 202, item: {} } },
    'POST /api/v1/operacoes/201/desfazer': { status: 200, corpo: { operacao_id: 203 } },
  });

  mandar('Gastei 30 no mercado');

  // A mensagem da pessoa aparece na hora, e o campo fica pronto para a próxima.
  expect(screen.getByText('Gastei 30 no mercado')).toBeTruthy();
  expect(campo()).toHaveProperty('value', '');
  expect(await screen.findByText('Lançou Mercado, R$ 30')).toBeTruthy();
  expect(await screen.findByRole('button', { name: `sobram ${formatarReais(39000)}` })).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Trocar categoria: Lançou Mercado, R$ 30' }));
  const folha = await screen.findByRole('dialog', { name: 'Trocar categoria' });
  fireEvent.click(await within(folha).findByRole('button', { name: 'Transporte' }));
  expect(await screen.findByText('Categoria: Transporte')).toBeTruthy();
  expect(api.chamadas.find((c) => c.metodo === 'PATCH')?.corpo).toEqual({ categoria_id: 2 });

  fireEvent.click(screen.getByRole('button', { name: 'Desfazer: Lançou Mercado, R$ 30' }));
  await waitFor(() =>
    expect(screen.queryByRole('button', { name: 'Desfazer: Lançou Mercado, R$ 30' })).toBeNull(),
  );
  expect(api.chamadas.some((c) => c.caminho === '/api/v1/operacoes/201/desfazer')).toBe(true);
});

const CABE_EM_MARCO: EventoDoChat = {
  tipo: 'cartao',
  cartao: {
    tipo: 'cabe',
    descricao: 'Fone',
    pedido: {
      numero_parcelas: 3,
      valor_parcela_centavos: 3333,
      primeira_parcela_centavos: 3334,
      mes: '2026-12',
    },
    total_centavos: 10000,
    resultado: respostaDoCabe({
      resposta: 'nao_cabe',
      mes_que_aperta: '2027-01',
      primeiro_mes_que_cabe: '2027-03',
      meses: respostaDoCabe().meses.map((m) =>
        m.mes === '2027-01'
          ? { ...m, livre_antes_centavos: 2000, livre_depois_centavos: -1333, situacao: 'negativo' }
          : m,
      ),
    }),
  },
};

test('RF29 o cartão do cabe guarda o desejo no primeiro mês que cabe', async () => {
  const api = await abrirChat({
    // Ao vivo o texto chega em pedaços; o servidor conta a posição do cartão com eles juntos.
    'POST /api/v1/mensagens': fluxoDoChat([
      { tipo: 'texto', texto: 'Vou ' },
      { tipo: 'texto', texto: 'ver.' },
      CABE_EM_MARCO,
      FIM,
    ]),
    'POST /api/v1/desejos': { status: 201, corpo: { operacao_id: 101, item: desejo() } },
  });

  mandar('Cabe um fone de 100 em 3x?');

  const cartao = await screen.findByRole('group', { name: 'Cabe? Fone' });
  expect(cartao.textContent).toContain('Não cabe em dezembro');
  expect(cartao.textContent).toContain('em 3x');
  expect(cartao.textContent).toContain('O primeiro mês em que cabe é março.');
  fireEvent.click(within(cartao).getByRole('button', { name: 'Guardar como desejo em março' }));

  expect(await within(cartao).findByText('Guardado em março')).toBeTruthy();
  expect(api.chamadas.find((c) => c.metodo === 'POST' && c.caminho === '/api/v1/desejos')?.corpo).toEqual({
    descricao: 'Fone',
    mes: '2027-03',
    numero_parcelas: 3,
    total_centavos: 10000,
    cartao: { mensagem_id: 2, posicao: 1 },
  });
  expect(within(cartao).getByRole('button', { name: 'Desfazer: Guardado em março' })).toBeTruthy();

  fireEvent.click(within(cartao).getByRole('button', { name: 'Ver no ano' }));
  expect(screen.getByRole('button', { name: 'Seu ano' }).getAttribute('aria-current')).toBe('page');
});

test('o cartão antigo, sem o total, guarda o desejo pelo valor da parcela', async () => {
  const cartao = { ...(CABE_EM_MARCO as Extract<EventoDoChat, { tipo: 'cartao' }>).cartao };
  if (cartao.tipo === 'cabe') delete cartao.total_centavos;
  const api = await abrirChat({
    'GET /api/v1/mensagens': {
      status: 200,
      corpo: { itens: [mensagem({ eventos: [{ tipo: 'cartao', cartao }] })], proximo_cursor: null },
    },
  });

  fireEvent.click(await screen.findByRole('button', { name: 'Guardar como desejo em março' }));

  await screen.findByText('Guardado em março');
  expect(api.chamadas.find((c) => c.metodo === 'POST' && c.caminho === '/api/v1/desejos')?.corpo).toEqual({
    descricao: 'Fone',
    mes: '2027-03',
    numero_parcelas: 3,
    valor_parcela_centavos: 3333,
    cartao: { mensagem_id: 2, posicao: 0 },
  });
});

test('"Cabe" e "Aperta" saem da tela, com os números do cartão', async () => {
  const cartao = (resultado: Partial<ReturnType<typeof respostaDoCabe>>): EventoDoChat => ({
    tipo: 'cartao',
    cartao: {
      tipo: 'cabe',
      descricao: 'Tênis',
      pedido: { numero_parcelas: 1, valor_parcela_centavos: 10000, mes: '2026-12' },
      total_centavos: 10000,
      resultado: respostaDoCabe(resultado),
    },
  });
  await abrirChat({
    'POST /api/v1/mensagens': fluxoDoChat([
      cartao({}),
      cartao({ resposta: 'apertado', mes_que_aperta: '2026-12' }),
      FIM,
    ]),
  });

  mandar('Cabe um tênis de 100?');

  const [cabe, aperta] = await screen.findAllByRole('group', { name: 'Cabe? Tênis' });
  expect(cabe?.textContent).toContain('Cabe em dezembro');
  expect(cabe?.textContent).toContain(
    `A sobra de dezembro vai de ${formatarReais(42000)} para ${formatarReais(32000)}.`,
  );
  expect(aperta?.textContent).toContain('Aperta em dezembro');
});

const APAGAR: EventoDoChat = {
  tipo: 'pergunta',
  texto: 'Apagar Lanche, R$ 20, de 14/12?',
  opcoes: ['Apagar', 'Manter'],
  apagar_lancamento_id: 10,
};

test('RNF05 Manter não chama nada', async () => {
  const api = await abrirChat({ 'POST /api/v1/mensagens': fluxoDoChat([APAGAR, FIM]) });
  mandar('Apaga o lanche de ontem');

  fireEvent.click(await screen.findByRole('button', { name: 'Manter' }));

  expect(await screen.findByText('Mantido.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Apagar' })).toBeNull();
  expect(api.chamadas.some((c) => c.metodo === 'DELETE')).toBe(false);
  expect(enviadas(api)).toHaveLength(1);
});

test('RNF05 Apagar chama o DELETE do lançamento, com Desfazer', async () => {
  const api = await abrirChat({
    'POST /api/v1/mensagens': fluxoDoChat([APAGAR, FIM]),
    'DELETE /api/v1/lancamentos/10': { status: 200, corpo: { operacao_id: 210, item: {} } },
  });
  mandar('Apaga o lanche de ontem');

  fireEvent.click(await screen.findByRole('button', { name: 'Apagar' }));

  expect(await screen.findByText('Apagado')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Desfazer: Apagado' })).toBeTruthy();
  expect(api.chamadas.filter((c) => c.metodo === 'DELETE').map((c) => c.caminho)).toEqual([
    '/api/v1/lancamentos/10',
  ]);
  expect(enviadas(api)).toHaveLength(1);
});

test('nas outras perguntas, a opção tocada vira a próxima mensagem', async () => {
  let vez = 0;
  const api = await abrirChat({
    'POST /api/v1/mensagens': () =>
      vez++ === 0
        ? fluxoDoChat([{ tipo: 'pergunta', texto: 'Em qual cartão?', opcoes: ['Nubank', 'Inter'] }, FIM])
        : fluxoDoChat([{ tipo: 'texto', texto: 'Certo.' }, FIM]),
  });
  mandar('Comprei um fone no cartão');

  fireEvent.click(await screen.findByRole('button', { name: 'Nubank' }));

  expect(await screen.findByText('Certo.')).toBeTruthy();
  const pedidos = enviadas(api) as unknown as { corpo: unknown; cabecalhos: Headers }[];
  expect(pedidos.map((c) => c.corpo)).toEqual([{ texto: 'Comprei um fone no cartão' }, { texto: 'Nubank' }]);
  expect(chaveDe(pedidos[0])).not.toBe(chaveDe(pedidos[1]));
  // Já respondida, a pergunta antiga não aceita outro toque.
  expect(screen.getByRole('button', { name: 'Inter' })).toHaveProperty('disabled', true);
});

test('RF62 IA pausada mostra o atalho do formulário, e tentar de novo usa uma chave nova', async () => {
  const api = await abrirChat({
    'POST /api/v1/mensagens': fluxoDoChat([
      { tipo: 'ia_pausada', mensagem: 'A IA está em pausa. Você pode anotar pelo formulário.' },
      FIM,
    ]),
  });
  mandar('Gastei 30 no mercado');
  const pausada = await screen.findByText('A IA está em pausa. Você pode anotar pelo formulário.');
  expect(pausada.closest('[role="alert"]')).toBeNull();

  fireEvent.click(await screen.findByRole('button', { name: 'Tentar de novo' }));
  await waitFor(() => expect(enviadas(api)).toHaveLength(2));
  const [primeira, segunda] = enviadas(api);
  expect(chaveDe(segunda)).not.toBe(chaveDe(primeira));

  fireEvent.click((await screen.findAllByRole('button', { name: 'Abrir formulário' }))[0] as HTMLElement);
  expect(await screen.findByRole('dialog', { name: 'Novo' })).toBeTruthy();
});

test('RF62 "Não entendi" também oferece o formulário', async () => {
  await abrirChat({
    'POST /api/v1/mensagens': fluxoDoChat([
      { tipo: 'texto', texto: 'Não entendi. Quer anotar pelo formulário?' },
      FIM,
    ]),
  });
  mandar('blablá');
  expect(await screen.findByRole('button', { name: 'Abrir formulário' })).toBeTruthy();
});

test('o fluxo cai: Tentar de novo usa a mesma chave e não repete o que já apareceu', async () => {
  let vez = 0;
  const api = await abrirChat({
    'POST /api/v1/mensagens': () =>
      vez++ === 0
        ? fluxoDoChat([{ tipo: 'texto', texto: 'Olhei seu mês.' }], 'cai')
        : fluxoDoChat([{ tipo: 'texto', texto: 'Olhei seu mês.' }, FIM]),
  });
  mandar('Como estou?');

  expect(await screen.findByText('A resposta parou no meio. Tente de novo.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));

  await waitFor(() => expect(screen.queryByRole('button', { name: 'Tentar de novo' })).toBeNull());
  await waitFor(() => expect(screen.queryByText('Pensando…')).toBeNull());
  expect(screen.getAllByText('Olhei seu mês.')).toHaveLength(1);
  expect(screen.getAllByText('Como estou?')).toHaveLength(1);
  const [primeira, segunda] = enviadas(api);
  expect(chaveDe(segunda)).toBe(chaveDe(primeira));
});

test('o erro que encerra o fluxo aparece uma vez só', async () => {
  await abrirChat({
    'POST /api/v1/mensagens': fluxoDoChat([
      { tipo: 'erro', mensagem: 'Não consegui guardar a resposta. Tente de novo. (código ab12)' },
    ]),
  });
  mandar('Oi');
  await screen.findByRole('button', { name: 'Tentar de novo' });
  expect(screen.getAllByText(/Não consegui guardar a resposta/)).toHaveLength(1);
});

test('o texto da IA com <b> aparece como texto, e dois textos seguidos se juntam', async () => {
  await abrirChat({
    'POST /api/v1/mensagens': fluxoDoChat([
      { tipo: 'texto', texto: 'Olha <b>isso</b>.' },
      { tipo: 'texto', texto: '\nE mais isto.' },
      FIM,
    ]),
  });
  mandar('Oi');
  const texto = await screen.findByText((_, no) => no?.textContent === 'Olha <b>isso</b>.\nE mais isto.', {
    selector: 'p',
  });
  expect(texto.querySelector('b')).toBeNull();
});

const HISTORICO = [
  mensagem({ id: 4, texto: 'Anotado.', eventos: [{ tipo: 'texto', texto: 'Anotado.' }] }),
  mensagem({
    id: 3,
    papel: 'pessoa',
    texto: 'Gastei 10 no café',
    eventos: [],
    chave: 'chave-3',
    resposta_id: 4,
  }),
];

test('sem conexão, o campo fica desligado e o histórico aparece', async () => {
  await abrirChat({
    'GET /api/v1/mensagens': { status: 200, corpo: { itens: HISTORICO, proximo_cursor: null } },
  });
  await screen.findByText('Anotado.');

  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  act(() => {
    window.dispatchEvent(new Event('offline'));
  });

  expect(campo()).toHaveProperty('disabled', true);
  expect(screen.getByText('Gastei 10 no café')).toBeTruthy();
  expect(screen.getByText('Anotado.')).toBeTruthy();
});

test('RF26 as mensagens mais antigas vêm pelo cursor, na ordem da conversa', async () => {
  const api = await abrirChat({
    'GET /api/v1/mensagens': { status: 200, corpo: { itens: HISTORICO, proximo_cursor: '3' } },
    'GET /api/v1/mensagens?antes=3': {
      status: 200,
      corpo: {
        itens: [
          mensagem({
            id: 2,
            texto: 'Primeira resposta.',
            eventos: [{ tipo: 'texto', texto: 'Primeira resposta.' }],
          }),
        ],
        proximo_cursor: null,
      },
    },
  });

  fireEvent.click(await screen.findByRole('button', { name: 'Ver mensagens mais antigas' }));

  const antiga = await screen.findByText('Primeira resposta.');
  const nova = screen.getByText('Anotado.');
  expect(antiga.compareDocumentPosition(nova) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Ver mensagens mais antigas' })).toBeNull();
  expect(api.chamadas.some((c) => c.caminho === '/api/v1/mensagens?antes=3')).toBe(true);
});

test('a mensagem que ficou sem resposta tenta de novo com a chave dela', async () => {
  const api = await abrirChat({
    'GET /api/v1/mensagens': {
      status: 200,
      corpo: {
        itens: [mensagem({ id: 7, papel: 'pessoa', texto: 'Cabe um tênis?', eventos: [], chave: 'chave-7' })],
        proximo_cursor: null,
      },
    },
  });

  expect(await screen.findByText('Esta mensagem ficou sem resposta.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));

  expect(await screen.findByText('Pronto.')).toBeTruthy();
  expect(chaveDe(enviadas(api)[0])).toBe('chave-7');
  expect(screen.getAllByText('Cabe um tênis?')).toHaveLength(1);
});

test('o topo encolhe ao mandar mensagem, e a falha do banco continua visível', async () => {
  const api = await abrirChat({
    'GET /api/v1/estado': {
      status: 200,
      corpo: {
        ...ESTADO,
        ultima_busca: {
          inicio_em: '2026-12-15T09:00:00Z',
          fim_em: '2026-12-15T09:02:00Z',
          resultado: 'falhou',
          erro: 'x',
        },
      },
    },
    'POST /api/v1/banco/atualizar': { status: 202, corpo: { execucao_id: 1 } },
  });
  const topo = screen.getByRole('banner');
  expect(topo.classList.contains('encolhe')).toBe(false);
  expect(await within(topo).findByText('Banco não atualizou')).toBeTruthy();

  mandar('Oi');

  await waitFor(() => expect(topo.classList.contains('encolhe')).toBe(true));
  expect(topo.classList.contains('banco-falhou')).toBe(true);
  fireEvent.click(within(topo).getByRole('button', { name: 'Tentar de novo' }));
  await waitFor(() => expect(api.chamadas.some((c) => c.caminho === '/api/v1/banco/atualizar')).toBe(true));
});

test('o mês que falta diz "faltam", e os atalhos do topo abrem a conta do mês, e dela o Seu ano', async () => {
  await abrirChat({
    'GET /api/v1/meses/*': {
      status: 200,
      corpo: detalheDoMes({ livre_centavos: -8000, situacao: 'negativo' }),
    },
  });
  expect(screen.getByRole('button', { name: `faltam ${formatarReais(8000)}` })).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Outro mês ›' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'De onde vem ›' }));
  const folha = await screen.findByRole('dialog', { name: 'A conta do mês' });
  // A conversa continua atrás da folha: a pessoa não sai do Chat para ver a conta.
  const seuAno = screen.getByRole('button', { name: 'Seu ano', hidden: true });
  expect(seuAno.getAttribute('aria-current')).toBeNull();

  fireEvent.click(within(folha).getByRole('button', { name: 'Abrir no Seu ano' }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'A conta do mês' })).toBeNull());
  expect(screen.getByRole('button', { name: 'Seu ano' }).getAttribute('aria-current')).toBe('page');
});

test('os cartões de meses, lançamentos e somas mostram os números do servidor', async () => {
  await abrirChat({
    'POST /api/v1/mensagens': fluxoDoChat([
      {
        tipo: 'cartao',
        cartao: {
          tipo: 'meses',
          meses: [detalheDoMes(), detalheDoMes({ mes: '2027-01', livre_centavos: -500 })],
        },
      },
      {
        tipo: 'cartao',
        cartao: { tipo: 'lancamentos', itens: [lancamento() as never], ha_mais: true },
      },
      {
        tipo: 'cartao',
        cartao: { tipo: 'somas', agrupar: 'mes', grupos: [{ rotulo: '2026-11', total_centavos: 12345 }] },
      },
      FIM,
    ]),
  });
  mandar('Como fica?');

  const meses = await screen.findByRole('group', { name: 'Sobra dos meses' });
  expect(meses.textContent).toContain(`sobram ${formatarReais(42000)}`);
  expect(meses.textContent).toContain(`faltam ${formatarReais(500)}`);
  const lista = screen.getByRole('group', { name: 'Lançamentos encontrados' });
  expect(lista.textContent).toContain('Mercado');
  expect(lista.textContent).toContain('Há mais');
  const somas = screen.getByRole('group', { name: 'Gastos por mês' });
  expect(somas.textContent).toContain('Novembro');
  expect(somas.textContent).toContain(formatarReais(12345));
});

test('a resposta que o servidor termina sozinho aparece, sem mandar de novo', async () => {
  // A pessoa saiu da tela no meio: a mensagem está no histórico, ainda sem resposta.
  const pergunta = mensagem({
    id: 8,
    criado_em: new Date().toISOString(),
    papel: 'pessoa',
    texto: 'Cabe um tênis?',
    eventos: [],
    chave: 'chave-8',
  });
  let vez = 0;
  const api = await abrirChat({
    'GET /api/v1/mensagens': () => ({
      status: 200,
      corpo: {
        itens: vez++ === 0 ? [pergunta] : [mensagem({ id: 9 }), { ...pergunta, resposta_id: 9 }],
        proximo_cursor: null,
      },
    }),
  });

  expect(await screen.findByText('Pensando…')).toBeTruthy();
  expect(await screen.findByText('Pronto.', {}, { timeout: 5000 })).toBeTruthy();
  expect(screen.queryByText('Pensando…')).toBeNull();
  expect(enviadas(api)).toHaveLength(0);
}, 10_000);

const comHistorico = (eventos: EventoDoChat[]) => ({
  'GET /api/v1/mensagens': { status: 200, corpo: { itens: [mensagem({ eventos })], proximo_cursor: null } },
});
const barra = () => screen.getByRole('navigation', { name: 'Telas' });
async function sairEVoltar() {
  fireEvent.click(within(barra()).getByRole('button', { name: 'Ajustes' }));
  await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Mensagem' })).toBeNull());
  fireEvent.click(within(barra()).getByRole('button', { name: 'Chat' }));
}

test('RF22 o cartão que já virou desejo continua guardado ao voltar, com Desfazer', async () => {
  await abrirChat(
    comHistorico([
      {
        ...(CABE_EM_MARCO as Extract<EventoDoChat, { tipo: 'cartao' }>),
        guardado: { operacao_id: 101, mes: '2027-03' },
      },
    ]),
  );

  expect(await screen.findByRole('button', { name: 'Desfazer: Guardado em março' })).toBeTruthy();
  expect(screen.queryByRole('button', { name: /^Guardar como desejo/ })).toBeNull();
});

test('RN28 o que já foi desfeito ou apagado não oferece de novo', async () => {
  await abrirChat(
    comHistorico([
      {
        tipo: 'operacao',
        operacao_id: 201,
        descricao: 'Lançou Mercado, R$ 30',
        lancamento_id: 10,
        desfeita: true,
      },
      { ...(APAGAR as Extract<EventoDoChat, { tipo: 'pergunta' }>), apagado: true },
    ]),
  );

  expect(await screen.findByText('Desfeito')).toBeTruthy();
  expect(screen.getByText('Apagado.')).toBeTruthy();
  for (const nome of [/^Desfazer/, /^Trocar categoria/, 'Apagar', 'Manter']) {
    expect(screen.queryByRole('button', { name: nome })).toBeNull();
  }
});

test('o que foi digitado e não mandado continua no campo ao trocar de aba', async () => {
  await abrirChat();
  fireEvent.change(campo(), { target: { value: 'Gastei 30 no' } });
  await sairEVoltar();
  expect(campo()).toHaveProperty('value', 'Gastei 30 no');

  fireEvent.submit(campo());
  await sairEVoltar();
  expect(campo()).toHaveProperty('value', '');
});

test('RN28 a mensagem que falhou continua ao trocar de aba, e tentar de novo usa a mesma chave', async () => {
  let vez = 0;
  const api = await abrirChat({
    'POST /api/v1/mensagens': () =>
      ++vez === 1
        ? {
            status: 500,
            corpo: { erro: { codigo: 'ERRO_INTERNO', mensagem: 'Algo deu errado do nosso lado.' } },
          }
        : fluxoDoChat([{ tipo: 'texto', texto: 'Anotado agora.' }, FIM]),
  });
  mandar('Gastei 30 no mercado');
  await screen.findByRole('button', { name: 'Tentar de novo' });
  await sairEVoltar();

  expect(screen.getByText('Gastei 30 no mercado')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
  expect(await screen.findByText('Anotado agora.')).toBeTruthy();
  const [primeira, segunda] = enviadas(api);
  expect(chaveDe(segunda)).toBe(chaveDe(primeira));
  expect(sessionStorage.length).toBe(0);
});

test('sem salário nem conta, o topo chama para cadastrar em vez de dizer que sobram R$ 0', async () => {
  const mes = detalheDoMes({ livre_centavos: 0 });
  instalarApiFalsa({
    ...ROTAS_DA_S03,
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/meses/*': {
      status: 200,
      corpo: { ...mes, linhas: mes.linhas.filter((l) => l.tipo === 'dia_a_dia') },
    },
  });
  render(<App />);

  fireEvent.click(await screen.findByRole('button', { name: 'Cadastrar' }));
  expect(await screen.findByRole('dialog', { name: 'Novo' })).toBeTruthy();
  expect(screen.queryByText(/^sobram/)).toBeNull();
});

test('a conversa abre na última mensagem; com algo na revisão, a primeira vez abre nela', async () => {
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(2000);
  const topoDaConversa = () => document.querySelector('.msgs')?.scrollTop;
  await abrirChat({
    ...comHistorico([{ tipo: 'texto', texto: 'A última.' }]),
    'GET /api/v1/revisao*': {
      status: 200,
      corpo: {
        feito: [],
        perguntas: [{ id: 1, tipo: 'aviso', texto: 'Foi gasto?', opcoes: ['Ok'], lancamento_id: null }],
        ia_pausada: false,
        a_conferir: 0,
      },
    },
  });
  await screen.findByText('Foi gasto?');
  await screen.findByText('A última.');
  expect(topoDaConversa()).toBe(0);
  expect(screen.getByRole('button', { name: 'Ir para o fim da conversa' })).toBeTruthy();

  await sairEVoltar();
  await waitFor(() => expect(topoDaConversa()).toBe(2000));
});
