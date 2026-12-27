// O Guardado na tela (S05, cards 5.4 e 5.5; RF47, RN16–RN18): em Ajustes, no "cabe?", no desejo e no mês negativo.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import { App } from '../App';
import {
  desejo,
  detalheDoMes,
  erro,
  fluxoDoChat,
  guardadoFalso,
  instalarApiFalsa,
  ONDE_CABE,
  respostaDoCabe,
  resumosDoAno,
  ROTAS_DA_S03,
  SESSAO_ABERTA,
  type Rota,
} from '../teste/api-falsa';

const MIL = guardadoFalso({ valor_centavos: 100000, inicial_centavos: 100000, mes_inicio: '2026-12' });
const USANDO = respostaDoCabe({
  resposta: 'cabe_com_guardado',
  mes_que_aperta: '2026-12',
  primeiro_mes_que_cabe: '2027-02',
  guardado_necessario_centavos: 20000,
  reservas_necessarias: [{ mes: '2026-12', valor_centavos: 20000 }],
  meses: respostaDoCabe().meses.map((m) =>
    m.mes === '2026-12' ? { ...m, livre_depois_centavos: -20000, situacao: 'negativo' } : m,
  ),
});

const COBRIR_ANTES = {
  resposta: 'nao_cabe' as const,
  guardado_necessario_centavos: null,
  reservas_necessarias: [],
  cobrir_antes: '2026-11',
};

function abrir(aba: string, rotas: Record<string, Rota>) {
  window.history.replaceState(null, '', `/?aba=${aba}`);
  const api = instalarApiFalsa({
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/meses/*': { status: 200, corpo: detalheDoMes() },
    ...ROTAS_DA_S03,
    ...rotas,
  });
  render(<App />);
  return api;
}

const mudanca = (chamadas: { metodo: string; caminho: string; corpo: unknown }[]) =>
  chamadas.find((c) => c.metodo !== 'GET' && !c.caminho.endsWith('/cabe'));

test('RN17 Ajustes: um toque usa o saldo do banco, e o Guardado aceita negativo', async () => {
  const { chamadas } = abrir('mais', {
    'GET /api/v1/guardado': {
      status: 200,
      corpo: guardadoFalso({ sugestao_inicial_centavos: 87050 }),
    },
    'PUT /api/v1/guardado-inicial': { status: 200, corpo: { operacao_id: 50 } },
  });
  const linha = await screen.findByRole('button', { name: /^Guardado/ });
  await waitFor(() => expect(linha.textContent).toContain('Diga quanto você tem'));
  fireEvent.click(linha);
  const folha = within(await screen.findByRole('dialog', { name: 'Guardado' }));
  fireEvent.click(folha.getByRole('button', { name: /^Usar o saldo do banco: R\$ 870,50/ }));
  expect(folha.getByLabelText('Quanto você tinha (R$)')).toHaveProperty('value', '870,50');
  fireEvent.change(folha.getByLabelText('Quanto você tinha (R$)'), { target: { value: '-50' } });
  fireEvent.click(folha.getByRole('button', { name: 'Salvar' }));
  expect(await screen.findByText('Guardado salvo')).toBeTruthy();
  expect(mudanca(chamadas)?.corpo).toEqual({ valor_centavos: -5000, mes_inicio: '2026-12' });
});

test('RN17 um valor digitado errado não é salvo como R$ 0', async () => {
  const { chamadas } = abrir('mais', { 'GET /api/v1/guardado': { status: 200, corpo: guardadoFalso() } });
  fireEvent.click(await screen.findByRole('button', { name: /^Guardado.*Diga quanto/ }));
  const folha = within(await screen.findByRole('dialog', { name: 'Guardado' }));
  fireEvent.change(folha.getByLabelText('Quanto você tinha (R$)'), { target: { value: 'mil' } });
  fireEvent.click(folha.getByRole('button', { name: 'Salvar' }));
  expect(await folha.findByText('Use o formato 19,90.')).toBeTruthy();
  expect(mudanca(chamadas)).toBeUndefined();
});

test('RN18 Ajustes mostra o que está separado, e "Devolver" tem Desfazer', async () => {
  abrir('mais', {
    'GET /api/v1/guardado': {
      status: 200,
      corpo: { ...MIL, reservas: [{ id: 3, mes: '2027-02', valor_centavos: 20000, desejo_id: null }] },
    },
    'DELETE /api/v1/reservas/3': { status: 200, corpo: { operacao_id: 51, item: null } },
  });
  const linha = await screen.findByRole('button', { name: /^Guardado/ });
  await waitFor(() => expect(linha.textContent).toContain('R$ 1.000'));
  fireEvent.click(linha);
  fireEvent.click(await screen.findByRole('button', { name: /^Devolver R\$ 200 de fevereiro/ }));
  expect(await screen.findByText('R$ 200 de volta ao Guardado')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Desfazer' })).toBeTruthy();
});

async function novoDesejo() {
  fireEvent.click(await screen.findByRole('button', { name: 'Adicionar desejo' }));
  const folha = within(await screen.findByRole('dialog', { name: 'Novo desejo' }));
  fireEvent.change(folha.getByLabelText('O que você quer'), { target: { value: 'TV' } });
  fireEvent.change(folha.getByLabelText('Preço (R$)'), { target: { value: '620' } });
  return folha;
}

test.each([true, false])(
  'RN16 novo desejo: só usa o Guardado se a pessoa marcar (marcou: %s)',
  async (marcou) => {
    const { chamadas } = abrir('ano', { 'POST /api/v1/cabe': { status: 200, corpo: USANDO } });
    const folha = await novoDesejo();
    // Sem mês escolhido, a resposta com o Guardado já aparece, com o caminho para ela.
    fireEvent.click(
      await folha.findByRole('button', { name: 'Em dezembro, cabe usando R$ 200 do Guardado' }),
    );
    expect(
      await folha.findByText(
        'Cabe em dezembro usando R$ 200 do Guardado: em dezembro faltariam R$ 200. Sem ele, o primeiro mês em que cabe é fevereiro de 2027.',
      ),
    ).toBeTruthy();
    const usar = await folha.findByRole('checkbox', { name: 'Usar R$ 200 do Guardado' });
    expect(usar).toHaveProperty('checked', false);
    if (marcou) fireEvent.click(usar);
    fireEvent.click(folha.getByRole('button', { name: 'Guardar desejo' }));
    await waitFor(() => expect(mudanca(chamadas)).toBeTruthy());
    expect(mudanca(chamadas)?.corpo).toEqual({
      descricao: 'TV',
      mes: '2026-12',
      total_centavos: 62000,
      ...(marcou ? { usar_guardado_centavos: 20000 } : {}),
    });
  },
);

const TV_APERTADA = desejo({
  mes: '2026-12',
  cabe: {
    resposta: 'cabe_com_guardado',
    mes_que_aperta: '2026-12',
    motivo: 'usando R$ 200 do Guardado',
    guardado_necessario_centavos: 20000,
  },
});

test('RN16 o desejo da lista mostra o selo e usa o Guardado num toque', async () => {
  const { chamadas } = abrir('ano', {
    'GET /api/v1/desejos': { status: 200, corpo: [TV_APERTADA] },
    'POST /api/v1/desejos/1/usar-guardado': { status: 200, corpo: { operacao_id: 52, item: desejo() } },
  });
  fireEvent.click(await screen.findByRole('button', { name: /TV.*com o Guardado/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Usar R$ 200 do Guardado' }));
  expect(await screen.findByText('R$ 200 do Guardado para TV')).toBeTruthy();
  expect(mudanca(chamadas)?.corpo).toEqual({ valor_centavos: 20000 });
});

const NEGATIVO = { livre_centavos: -20000, situacao: 'negativo' as const };

test('RF47 o mês negativo mostra as duas saídas: usar o Guardado ou mover o desejo', async () => {
  const { chamadas } = abrir('ano', {
    'GET /api/v1/meses': { status: 200, corpo: resumosDoAno({ '2026-12': NEGATIVO }) },
    'GET /api/v1/meses/*': { status: 200, corpo: detalheDoMes(NEGATIVO) },
    'GET /api/v1/desejos': { status: 200, corpo: [TV_APERTADA] },
    'GET /api/v1/desejos/1/onde-cabe': { status: 200, corpo: ONDE_CABE },
    'GET /api/v1/guardado': { status: 200, corpo: MIL },
    'POST /api/v1/reservas': { status: 201, corpo: { operacao_id: 53 } },
  });
  const saidas = within(await screen.findByRole('group', { name: 'O que dá para fazer' }));
  fireEvent.click(await saidas.findByRole('button', { name: 'Usar R$ 200 do Guardado' }));
  expect(await screen.findByText('R$ 200 do Guardado em dezembro')).toBeTruthy();
  expect(mudanca(chamadas)?.corpo).toEqual({ mes: '2026-12', valor_centavos: 20000 });

  fireEvent.click(await saidas.findByRole('button', { name: 'Mover TV para janeiro de 2027' }));
  expect(await screen.findByText('TV foi para janeiro de 2027')).toBeTruthy();
});

test('RF47 sem Guardado que cubra nem desejo para mover, o mês negativo não promete saída', async () => {
  abrir('ano', {
    'GET /api/v1/meses/*': { status: 200, corpo: detalheDoMes(NEGATIVO) },
    'GET /api/v1/desejos': { status: 200, corpo: [] },
    'GET /api/v1/guardado': { status: 200, corpo: { ...MIL, valor_centavos: 19999 } },
  });
  expect(await screen.findByText('faltam neste mês')).toBeTruthy();
  await waitFor(() => expect(screen.getByText(/Nenhum desejo por aqui/)).toBeTruthy());
  expect(screen.queryByRole('group', { name: 'O que dá para fazer' })).toBeNull();
});

test('RN14, RN18 com a falta vinda do mês anterior, o Guardado começa por ele', async () => {
  const corpo = detalheDoMes({ ...NEGATIVO, mes: '2027-02', buraco_anterior_centavos: -50000 });
  abrir('ano', {
    'GET /api/v1/meses/*': { status: 200, corpo },
    'GET /api/v1/desejos': { status: 200, corpo: [] },
    'GET /api/v1/guardado': { status: 200, corpo: MIL },
  });
  const saidas = within(await screen.findByRole('group', { name: 'O que dá para fazer' }));
  expect(
    saidas.getByText(
      'Este mês já começa com a falta de janeiro de 2027. Para usar o Guardado, cubra janeiro de 2027 primeiro.',
    ),
  ).toBeTruthy();
  expect(saidas.queryByRole('button')).toBeNull();
});

test('RN16 com a falta vinda de antes, o desejo novo diz qual mês cobrir e não oferece o Guardado', async () => {
  abrir('ano', {
    'GET /api/v1/desejos': { status: 200, corpo: [] },
    'POST /api/v1/cabe': {
      status: 200,
      corpo: { ...USANDO, ...COBRIR_ANTES },
    },
  });
  const folha = await novoDesejo();
  fireEvent.change(folha.getByLabelText('Mês'), { target: { value: '2026-12' } });
  expect(
    await folha.findByText(
      'Não cabe: em dezembro faltariam R$ 200, com a falta que já vem de novembro. Cubra novembro com o Guardado primeiro e veja de novo.',
    ),
  ).toBeTruthy();
  expect(folha.queryByRole('checkbox')).toBeNull();
});

test('RN16 o cartão do chat responde "Cabe usando", e o toque guarda o desejo com o Guardado', async () => {
  const { chamadas } = abrir('chat', {
    'POST /api/v1/mensagens': fluxoDoChat([
      {
        tipo: 'cartao',
        cartao: {
          tipo: 'cabe',
          descricao: 'TV',
          pedido: {
            numero_parcelas: 1,
            valor_parcela_centavos: 62000,
            primeira_parcela_centavos: 62000,
            mes: '2026-12',
          },
          total_centavos: 62000,
          resultado: USANDO,
        },
      },
      { tipo: 'fim', mensagem_id: 9 },
    ]),
    'POST /api/v1/desejos': { status: 409, corpo: erro('CONFLITO', 'A conta mudou desde essa resposta.') },
  });
  fireEvent.change(await screen.findByLabelText('Mensagem'), { target: { value: 'uma TV de 620 cabe?' } });
  fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
  const cartao = await screen.findByRole('group', { name: 'Cabe? TV' });
  expect(cartao.textContent).toContain('Cabe em dezembro usando R$ 200 do Guardado');
  const usar = within(cartao).getByRole('button', { name: 'Usar o Guardado e guardar em dezembro' });
  await waitFor(() => expect(usar).toHaveProperty('disabled', false));
  fireEvent.click(usar);
  expect(await within(cartao).findByText('A conta mudou desde essa resposta.')).toBeTruthy();
  expect(chamadas.find((c) => c.caminho === '/api/v1/desejos' && c.metodo === 'POST')?.corpo).toMatchObject({
    mes: '2026-12',
    usar_guardado_centavos: 20000,
  });
});

test('RN16 o cartão do chat diz qual mês cobrir antes, sem o botão do Guardado', async () => {
  abrir('chat', {
    'POST /api/v1/mensagens': fluxoDoChat([
      {
        tipo: 'cartao',
        cartao: {
          tipo: 'cabe',
          descricao: 'TV',
          pedido: { numero_parcelas: 1, valor_parcela_centavos: 62000, mes: '2026-12' },
          total_centavos: 62000,
          resultado: { ...USANDO, ...COBRIR_ANTES },
        },
      },
      { tipo: 'fim', mensagem_id: 9 },
    ]),
  });
  fireEvent.change(await screen.findByLabelText('Mensagem'), { target: { value: 'uma TV de 620 cabe?' } });
  fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
  const cartao = await screen.findByRole('group', { name: 'Cabe? TV' });
  expect(cartao.textContent).toContain('Não cabe em dezembro');
  expect(cartao.textContent).toContain('Cubra esse mês com o Guardado primeiro e pergunte de novo.');
  expect(within(cartao).queryByRole('button', { name: /Usar o Guardado/ })).toBeNull();
});
