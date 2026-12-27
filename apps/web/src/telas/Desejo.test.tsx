import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { App } from '../App';
import type { PedidoCabe } from '../cabe';
import {
  CARTOES,
  ROTAS_DA_S03,
  SESSAO_ABERTA,
  type Rota,
  abrirEmSeuAno,
  desejo,
  detalheDoMes,
  erro,
  instalarApiFalsa,
  respostaDoCabe,
} from '../teste/api-falsa';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-15T12:00:00-03:00') });
  abrirEmSeuAno();
});
afterEach(() => {
  vi.useRealTimers();
});

const PACIENCIA = { timeout: 4000 };

function abrir(rotas: Record<string, Rota> = {}) {
  const api = instalarApiFalsa({
    ...ROTAS_DA_S03,
    'GET /api/v1/sessao': SESSAO_ABERTA,
    'GET /api/v1/cartoes': { status: 200, corpo: CARTOES },
    'GET /api/v1/meses/*': { status: 200, corpo: detalheDoMes() },
    ...rotas,
  });
  render(<App />);
  return api;
}

function preencher(rotulo: string, valor: string) {
  fireEvent.change(screen.getByLabelText(rotulo), { target: { value: valor } });
}

async function abrirNovo(rotas: Record<string, Rota> = {}) {
  const api = abrir(rotas);
  fireEvent.click(await screen.findByRole('button', { name: 'Adicionar desejo' }));
  const folha = within(screen.getByRole('dialog', { name: 'Novo desejo' }));
  return { ...api, folha };
}

async function abrirDesejo(rotas: Record<string, Rota> = {}) {
  const api = abrir(rotas);
  fireEvent.click(await screen.findByText('TV'));
  const folha = within(await screen.findByRole('dialog', { name: 'TV' }));
  return { ...api, folha };
}

const corpoDe = (chamadas: { metodo: string; caminho: string; corpo: unknown }[], caminho: string) =>
  chamadas.find((c) => c.metodo !== 'GET' && c.caminho === caminho)?.corpo;

test('RF22 o novo desejo mostra se cabe antes de guardar', async () => {
  const { chamadas, folha } = await abrirNovo();
  preencher('O que você quer', 'Tênis');
  preencher('Preço (R$)', '100');

  expect(
    await folha.findByText('Cabe em dezembro. A sobra do mês vai de R$ 420 para R$ 320.', {}, PACIENCIA),
  ).toBeTruthy();
  expect(folha.getByText('cabe').className).toBe('selo');
  expect(chamadas.some((c) => c.caminho === '/api/v1/desejos' && c.metodo === 'POST')).toBe(false);

  fireEvent.click(folha.getByRole('button', { name: 'Guardar desejo' }));

  expect(await screen.findByText('Tênis: guardado em dezembro')).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Desfazer' })).toBeTruthy();
  expect(corpoDe(chamadas, '/api/v1/desejos')).toEqual({
    descricao: 'Tênis',
    mes: '2026-12',
    total_centavos: 10000,
  });
});

test('RF22 no "primeiro mês em que cabe", a resposta é a daquele mês, e é nele que guarda', async () => {
  const { chamadas, folha } = await abrirNovo({
    'POST /api/v1/cabe': ({ corpo }) => {
      const { mes } = corpo as PedidoCabe;
      if (mes === undefined)
        return {
          status: 200,
          corpo: respostaDoCabe({
            resposta: 'nao_cabe',
            mes_que_aperta: '2026-12',
            primeiro_mes_que_cabe: '2027-02',
          }),
        };
      return {
        status: 200,
        corpo: respostaDoCabe({
          resposta: 'apertado',
          mes_que_aperta: '2027-02',
          primeiro_mes_que_cabe: '2027-02',
          meses: [
            {
              mes: '2027-02',
              livre_antes_centavos: 42000,
              livre_depois_centavos: 8000,
              situacao: 'apertado',
            },
          ],
        }),
      };
    },
  });
  preencher('O que você quer', 'Bicicleta');
  preencher('Preço (R$)', '340');

  expect(
    await folha.findByText(
      'Cabe em fevereiro de 2027, mas o mês fica apertado: a sobra vai de R$ 420 para R$ 80.',
      {},
      PACIENCIA,
    ),
  ).toBeTruthy();
  expect(folha.getByText('apertado').className).toBe('selo warn');
  fireEvent.click(folha.getByRole('button', { name: 'Guardar desejo' }));
  await screen.findByText('Bicicleta: guardado em fevereiro de 2027');
  expect(corpoDe(chamadas, '/api/v1/desejos')).toMatchObject({ mes: '2027-02' });
});

test('RF22 a resposta antiga do cabe não troca a nova', async () => {
  const { folha } = await abrirNovo();
  // O /cabe passa a responder só quando o teste mandar, na ordem que ele quiser.
  const normal = globalThis.fetch;
  const presas: { corpo: PedidoCabe; responder: (livre: number) => void }[] = [];
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    if (!String(url).endsWith('/cabe')) return normal(url, init);
    return new Promise<Response>((pronto) =>
      presas.push({
        corpo: JSON.parse(String(init?.body)) as PedidoCabe,
        responder: (livre) =>
          pronto(
            new Response(
              JSON.stringify(
                respostaDoCabe({
                  meses: [
                    {
                      mes: '2026-12',
                      livre_antes_centavos: 42000,
                      livre_depois_centavos: livre,
                      situacao: 'cabe',
                    },
                  ],
                }),
              ),
              { status: 200 },
            ),
          ),
      }),
    );
  });

  preencher('Preço (R$)', '10');
  await waitFor(() => expect(presas).toHaveLength(1), PACIENCIA);
  preencher('Preço (R$)', '100');
  await waitFor(() => expect(presas).toHaveLength(2), PACIENCIA);
  expect(presas.map((p) => p.corpo.valor_parcela_centavos)).toEqual([1000, 10000]);

  presas[1]?.responder(32000);
  expect(await folha.findByText(/para R\$ 320\.$/)).toBeTruthy();
  presas[0]?.responder(41000);
  await new Promise((r) => setTimeout(r, 50));

  expect(folha.getByText(/para R\$ 320\.$/)).toBeTruthy();
  expect(folha.queryByText(/para R\$ 410\.$/)).toBeNull();
});

test('RF23 desejo parcelado que não cabe diz qual mês aperta', async () => {
  const { chamadas, folha } = await abrirNovo({
    'POST /api/v1/cabe': {
      status: 200,
      corpo: respostaDoCabe({
        resposta: 'nao_cabe',
        mes_que_aperta: '2027-03',
        primeiro_mes_que_cabe: '2027-04',
        meses: [
          {
            mes: '2027-03',
            livre_antes_centavos: 25000,
            livre_depois_centavos: -5000,
            situacao: 'negativo',
          },
        ],
      }),
    },
  });
  preencher('O que você quer', 'Monitor');
  preencher('Preço (R$)', '900');
  preencher('Parcelas', '3');
  preencher('Mês', '2027-01');

  expect(
    await folha.findByText(
      'Não cabe: em março de 2027 faltariam R$ 50. O primeiro mês em que cabe é abril de 2027.',
      {},
      PACIENCIA,
    ),
  ).toBeTruthy();
  expect(folha.getByText('não cabe').className).toBe('selo bad');
  expect(chamadas.filter((c) => c.caminho === '/api/v1/cabe').at(-1)?.corpo).toEqual({
    numero_parcelas: 3,
    primeira_parcela_centavos: 30000,
    valor_parcela_centavos: 30000,
    mes: '2027-01',
  });
  // Não caber não impede de guardar: a pessoa decide.
  fireEvent.click(folha.getByRole('button', { name: 'Guardar desejo' }));
  await screen.findByText('Monitor: guardado em janeiro de 2027');
  expect(corpoDe(chamadas, '/api/v1/desejos')).toEqual({
    descricao: 'Monitor',
    mes: '2027-01',
    numero_parcelas: 3,
    total_centavos: 90000,
  });
});

test('RF22 se nenhum mês aguenta, guardar pede para escolher o mês', async () => {
  const { chamadas, folha } = await abrirNovo({
    'POST /api/v1/cabe': {
      status: 200,
      corpo: respostaDoCabe({
        resposta: 'nao_cabe',
        mes_que_aperta: '2026-12',
        primeiro_mes_que_cabe: null,
        meses: [
          {
            mes: '2026-12',
            livre_antes_centavos: 42000,
            livre_depois_centavos: -58000,
            situacao: 'negativo',
          },
        ],
      }),
    },
  });
  fireEvent.click(folha.getByRole('button', { name: 'Guardar desejo' }));
  expect(await folha.findByText('Diga o que você quer.')).toBeTruthy();
  expect(folha.getByText('Digite o valor.')).toBeTruthy();

  preencher('O que você quer', 'Moto');
  preencher('Preço (R$)', '1.000');
  expect(
    await folha.findByText(
      'Não cabe: em dezembro faltariam R$ 580. Nenhum dos próximos 12 meses aguenta.',
      {},
      PACIENCIA,
    ),
  ).toBeTruthy();
  fireEvent.click(folha.getByRole('button', { name: 'Guardar desejo' }));

  expect(await folha.findByText('Escolha o mês.')).toBeTruthy();
  expect(corpoDe(chamadas, '/api/v1/desejos')).toBeUndefined();
});

test('RF24 mudar de mês mostra os 12 meses com o motivo, e o Desfazer volta', async () => {
  const { chamadas, folha } = await abrirDesejo({
    'POST /api/v1/operacoes/102/desfazer': { status: 200, corpo: { operacao_id: 120 } },
  });
  expect(folha.getByText(/R\$ 2\.000 à vista/)).toBeTruthy();
  fireEvent.click(folha.getByRole('button', { name: 'Mudar de mês' }));

  expect(await folha.findByText('Dezembro não aguenta')).toBeTruthy();
  expect(folha.getByText('fica apertado em janeiro de 2027')).toBeTruthy();
  const meses = folha.getAllByRole('button').filter((b) => b.className.includes('linha-m'));
  expect(meses).toHaveLength(12);
  expect(meses[3]?.textContent).toContain('agora');
  expect(meses[3]).toHaveProperty('disabled', true);

  fireEvent.click(meses[4] as HTMLElement);

  expect(await screen.findByText('TV foi para abril de 2027')).toBeTruthy();
  expect(corpoDe(chamadas, '/api/v1/desejos/1')).toEqual({ mes: '2027-04' });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  // A tela vai para o mês novo.
  expect(await screen.findByRole('heading', { name: 'Abril de 2027' })).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Desfazer' }));
  expect(await screen.findByText('Desfeito')).toBeTruthy();
});

test('RF25 comprei e desistir tiram da lista, com Desfazer', async () => {
  let lista = [desejo()];
  const { chamadas, folha } = await abrirDesejo({
    'GET /api/v1/desejos': () => ({ status: 200, corpo: lista }),
    'POST /api/v1/desejos/1/comprar': () => {
      lista = [desejo({ situacao: 'comprado', cabe: null })];
      return { status: 200, corpo: { operacao_id: 103, lancamento: null, compra_parcelada: null } };
    },
    'POST /api/v1/operacoes/103/desfazer': () => {
      lista = [desejo()];
      return { status: 200, corpo: { operacao_id: 121 } };
    },
    'POST /api/v1/desejos/1/desistir': () => {
      lista = [desejo({ situacao: 'desistiu', cabe: null })];
      return { status: 200, corpo: { operacao_id: 104 } };
    },
  });
  fireEvent.click(folha.getByRole('button', { name: 'Comprei' }));
  preencher('Forma de pagamento', 'cartao');
  fireEvent.click(folha.getByRole('button', { name: 'Marcar como comprado' }));
  expect(await folha.findByText('Escolha o cartão.')).toBeTruthy();
  await folha.findByRole('option', { name: 'Nubank' });
  preencher('Cartão', '3');
  preencher('Quanto custou (R$)', '1.900');
  fireEvent.click(folha.getByRole('button', { name: 'Marcar como comprado' }));

  expect(await screen.findByText('TV: comprado')).toBeTruthy();
  expect(corpoDe(chamadas, '/api/v1/desejos/1/comprar')).toEqual({
    data: '2026-12-15',
    forma_pagamento: 'cartao',
    cartao_id: 3,
    valor_centavos: 190000,
  });
  expect(await screen.findByText(/^Nenhum desejo por aqui/)).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Desfazer' }));
  fireEvent.click(await screen.findByText('TV'));
  fireEvent.click(screen.getByRole('button', { name: 'Desistir' }));
  expect(await screen.findByText('TV: saiu da lista')).toBeTruthy();
  expect(await screen.findByText(/^Nenhum desejo por aqui/)).toBeTruthy();
});

test('RF25 desejo parcelado começa no cartão; fora dele, a tela avisa que vira carnê (RN09)', async () => {
  const { chamadas, folha } = await abrirDesejo({
    'GET /api/v1/desejos': {
      status: 200,
      corpo: [
        desejo({ numero_parcelas: 4, valor_parcela_centavos: 50000, primeira_parcela_centavos: 50000 }),
      ],
    },
  });
  fireEvent.click(folha.getByRole('button', { name: 'Comprei' }));
  const forma = folha.getByLabelText('Forma de pagamento') as HTMLSelectElement;
  expect(forma.value).toBe('cartao');
  fireEvent.change(forma, { target: { value: 'outro' } });
  expect(folha.getByText(/vira carnê/)).toBeTruthy();
  fireEvent.change(forma, { target: { value: 'cartao' } });
  await folha.findByRole('option', { name: 'Nubank' });
  preencher('Cartão', '3');
  fireEvent.click(folha.getByRole('button', { name: 'Marcar como comprado' }));

  await screen.findByText('TV: comprado');
  expect(corpoDe(chamadas, '/api/v1/desejos/1/comprar')).toEqual({
    data: '2026-12-15',
    forma_pagamento: 'cartao',
    cartao_id: 3,
  });
});

test('a mudança recusada aparece na folha, com a mensagem do servidor', async () => {
  const { folha } = await abrirDesejo({
    'POST /api/v1/desejos/1/desistir': {
      status: 409,
      corpo: erro('CONFLITO', 'Você já desistiu desse desejo.'),
    },
  });
  fireEvent.click(folha.getByRole('button', { name: 'Desistir' }));
  expect((await folha.findByRole('alert')).textContent).toBe('Você já desistiu desse desejo.');
});
