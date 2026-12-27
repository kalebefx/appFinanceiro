// API falsa para os testes da tela: responde como o contrato de docs/api.md, sem servidor.
import type { DetalheMes, ResumoMes } from '@appfinanceiro/core';
import { vi } from 'vitest';
import type { RespostaCabeApi } from '../cabe';
import type { EventoDoChat } from '../fluxo';
import type { Mensagem } from '../leituras';

export interface Chamada {
  metodo: string;
  caminho: string;
  cabecalhos: Headers;
  corpo: unknown;
}

export interface Resposta {
  status: number;
  corpo?: unknown;
  /** Resposta em fluxo (SSE), no lugar do `corpo`: cada item é um pedaço da rede, como chegaria no aparelho. */
  fluxo?: readonly (string | Uint8Array)[];
  /** Depois do último pedaço: o servidor fecha (padrão), a rede cai, ou o fluxo fica aberto até cancelarem. */
  depois?: 'fecha' | 'cai' | 'espera';
}

/** Uma rota: resposta fixa ou função que olha a chamada. Lança `TypeError` para simular rede caída. */
export type Rota = Resposta | ((chamada: Chamada) => Resposta);

/**
 * Troca o `fetch` por um que responde pelas rotas dadas, com chaves como `"GET /api/v1/sessao"`.
 * Chave terminada em `*` vale para todo caminho que começa igual. Rota que não existe dá 404 no formato de erro.
 */
export function instalarApiFalsa(rotas: Record<string, Rota>): { chamadas: Chamada[] } {
  const chamadas: Chamada[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (entrada: string | URL | Request, init?: RequestInit) => {
      const url = new URL(String(entrada), 'http://localhost');
      const metodo = (init?.method ?? 'GET').toUpperCase();
      const chamada: Chamada = {
        metodo,
        caminho: url.pathname + url.search,
        cabecalhos: new Headers(init?.headers),
        corpo: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
      };
      chamadas.push(chamada);
      if (init?.signal?.aborted) throw init.signal.reason;
      const rota = acharRota(rotas, `${metodo} ${chamada.caminho}`);
      const resposta: Resposta = rota
        ? typeof rota === 'function'
          ? rota(chamada)
          : rota
        : {
            status: 404,
            corpo: erro('NAO_ENCONTRADO', `Rota falsa não existe: ${metodo} ${chamada.caminho}`),
          };
      if (resposta.fluxo) {
        return new Response(emFluxo(resposta.fluxo, resposta.depois ?? 'fecha', init?.signal), {
          status: resposta.status,
          headers: { 'Content-Type': 'text/event-stream' },
        });
      }
      return new Response(resposta.corpo === undefined ? null : JSON.stringify(resposta.corpo), {
        status: resposta.status,
        headers: { 'Content-Type': 'application/json' },
      });
    }),
  );
  return { chamadas };
}

function emFluxo(
  pedacos: readonly (string | Uint8Array)[],
  depois: 'fecha' | 'cai' | 'espera',
  sinal?: AbortSignal | null,
): ReadableStream<Uint8Array> {
  const fila = pedacos.map((p) => (typeof p === 'string' ? new TextEncoder().encode(p) : p));
  return new ReadableStream<Uint8Array>({
    start(controle) {
      sinal?.addEventListener('abort', () => controle.error(sinal.reason));
    },
    pull(controle) {
      const pedaco = fila.shift();
      if (pedaco) controle.enqueue(pedaco);
      else if (depois === 'cai') controle.error(new TypeError('network error'));
      else if (depois === 'fecha') controle.close();
    },
  });
}

/** A resposta do `POST /mensagens`, um evento por pedaço. Sem o `fim` na lista, o fluxo caiu no meio. */
export function fluxoDoChat(
  eventos: readonly EventoDoChat[],
  depois: 'fecha' | 'cai' | 'espera' = 'fecha',
): Resposta {
  return {
    status: 200,
    fluxo: eventos.map((e) => `event: ${e.tipo}\ndata: ${JSON.stringify(e)}\n\n`),
    depois,
  };
}

function acharRota(rotas: Record<string, Rota>, alvo: string): Rota | undefined {
  if (rotas[alvo]) return rotas[alvo];
  const prefixo = Object.keys(rotas).find((k) => k.endsWith('*') && alvo.startsWith(k.slice(0, -1)));
  return prefixo ? rotas[prefixo] : undefined;
}

export function erro(codigo: string, mensagem: string, campos?: Record<string, string>) {
  return { erro: { codigo, mensagem, ...(campos ? { campos } : {}) } };
}

export const SESSAO_ABERTA: Resposta = {
  status: 200,
  corpo: { aparelho: null, expira_em: '2027-03-13T12:00:00Z' },
};

/** O detalhe do mês como o `GET /api/v1/meses/{mes}` devolve (os números viriam do core, no servidor). */
export function detalheDoMes(parcial: Partial<DetalheMes> = {}): DetalheMes {
  return {
    mes: '2026-12',
    entradas_certas_centavos: 300000,
    fixas_centavos: 158000,
    parcelas_centavos: 0,
    futuras_centavos: 0,
    dia_a_dia_centavos: 100000,
    desejos_centavos: 0,
    buraco_anterior_centavos: 0,
    guardado_centavos: 0,
    livre_centavos: 42000,
    folga_centavos: 15000,
    situacao: 'cabe',
    linhas: [
      {
        tipo: 'entrada',
        descricao: 'Salário',
        previsto_centavos: 300000,
        real_centavos: 300000,
        estado: 'real',
        ligado_a: 1,
      },
      {
        tipo: 'conta_fixa',
        descricao: 'Aluguel',
        previsto_centavos: 158000,
        real_centavos: null,
        estado: 'previsto',
        ligado_a: 1,
      },
      {
        tipo: 'dia_a_dia',
        descricao: 'Dia a dia',
        previsto_centavos: 100000,
        real_centavos: 20000,
        estado: 'previsto',
        ligado_a: null,
      },
    ],
    ...parcial,
  };
}

export const CATEGORIAS = [
  { id: 1, nome: 'Alimentação', tipo: 'gasto', codigo: 'alimentacao', ordem: 1 },
  { id: 2, nome: 'Transporte', tipo: 'gasto', codigo: 'transporte', ordem: 2 },
];

export const CARTOES = [
  {
    id: 3,
    apelido: 'Nubank',
    dia_fechamento: 20,
    dia_vencimento: 28,
    limite_centavos: null,
    conta_banco_id: null,
  },
];

/** Um lançamento como o `GET /api/v1/lancamentos` devolve (uma linha da tabela). */
export function lancamento(parcial: Record<string, unknown> = {}) {
  return {
    id: 10,
    origem: 'tela',
    sentido: 'sai',
    valor_centavos: 3000,
    data: '2026-12-10',
    mes_caixa: '2026-12',
    descricao: 'Mercado',
    categoria_id: 1,
    forma_pagamento: 'pix',
    cartao_id: null,
    conferido: 1,
    estado: 'interpretado',
    numero_parcela: null,
    ligacao_definida_por: null,
    divida_id: null,
    desejo_id: null,
    conta_futura_id: null,
    valor_a_receber_id: null,
    ...parcial,
  };
}

// ---------- desejos, dívidas, "cabe?" e chat (S03): as linhas como as rotas devolvem ----------

/** Um desejo do `GET /api/v1/desejos`: a TV de R$ 2.000 à vista em março, que cabe. */
export function desejo(parcial: Record<string, unknown> = {}) {
  return {
    id: 1,
    criado_em: '2026-12-10T12:00:00.000Z',
    descricao: 'TV',
    numero_parcelas: 1,
    valor_parcela_centavos: 200000,
    primeira_parcela_centavos: 200000,
    mes: '2027-03',
    situacao: 'planejado',
    situacao_em: null,
    excluido_em: null,
    cabe: { resposta: 'cabe', mes_que_aperta: null, motivo: null, guardado_necessario_centavos: null },
    mes_passou: false,
    ...parcial,
  };
}

/** O `GET /api/v1/guardado` de quem ainda não disse quanto tem. */
export function guardadoFalso(parcial: Record<string, unknown> = {}) {
  return {
    valor_centavos: null,
    inicial_centavos: null,
    mes_inicio: null,
    reservas: [],
    sugestao_inicial_centavos: null,
    ...parcial,
  };
}

/** Uma dívida do `GET /api/v1/dividas`: a geladeira de R$ 100 em 3x, com as parcelas do servidor (RN11). */
export function divida(parcial: Record<string, unknown> = {}) {
  return {
    id: 2,
    criado_em: '2026-12-10T12:00:00.000Z',
    pessoa: 'Ana',
    descricao: 'Geladeira',
    motivo: null,
    total_centavos: 10000,
    numero_parcelas: 3,
    valor_parcela_centavos: 3333,
    primeira_parcela_centavos: 3334,
    primeiro_mes: '2026-12',
    juros_mes_centesimos: null,
    excluido_em: null,
    parcelas: [
      { numero: 1, mes: '2026-12', valor_centavos: 3334, paga: false, lancamento_id: null },
      { numero: 2, mes: '2027-01', valor_centavos: 3333, paga: false, lancamento_id: null },
      { numero: 3, mes: '2027-02', valor_centavos: 3333, paga: false, lancamento_id: null },
    ],
    ...parcial,
  };
}

/** Um valor a receber (RN07): o João deve R$ 600 em 3x e já pagou R$ 150 da 1ª. */
export function aReceber(parcial: Record<string, unknown> = {}) {
  return {
    id: 6,
    criado_em: '2026-12-10T12:00:00.000Z',
    pessoa: 'João',
    descricao: 'Som',
    motivo: null,
    total_centavos: 60000,
    numero_parcelas: 3,
    valor_parcela_centavos: 20000,
    primeira_parcela_centavos: 20000,
    primeiro_mes: '2026-12',
    conta_como_certo: 0,
    documento: null,
    excluido_em: null,
    parcelas: [
      { numero: 1, mes: '2026-12', valor_centavos: 20000, recebido_centavos: 15000, falta_centavos: 5000 },
      { numero: 2, mes: '2027-01', valor_centavos: 20000, recebido_centavos: 0, falta_centavos: 20000 },
      { numero: 3, mes: '2027-02', valor_centavos: 20000, recebido_centavos: 0, falta_centavos: 20000 },
    ],
    ...parcial,
  };
}

/** Uma conta futura do `GET /api/v1/contas-futuras`: o IPVA de R$ 900, que vence em março. */
export function contaFutura(parcial: Record<string, unknown> = {}) {
  return {
    id: 4,
    descricao: 'IPVA',
    valor_centavos: 90000,
    vencimento: '2027-03-15',
    categoria_id: null,
    paga: false,
    lancamento_id: null,
    ...parcial,
  };
}

/** Uma mensagem do `GET /api/v1/mensagens`: a resposta da IA, com os eventos dela (sem o `fim`). */
export function mensagem(parcial: Partial<Mensagem> = {}): Mensagem {
  return {
    id: 2,
    criado_em: '2026-12-15T12:00:00.000Z',
    papel: 'ia',
    texto: 'Pronto.',
    eventos: [{ tipo: 'texto', texto: 'Pronto.' }],
    chave: null,
    resposta_id: null,
    ...parcial,
  };
}

const DOZE_MESES = [
  '2026-12',
  '2027-01',
  '2027-02',
  '2027-03',
  '2027-04',
  '2027-05',
  '2027-06',
  '2027-07',
  '2027-08',
  '2027-09',
  '2027-10',
  '2027-11',
];

/** Os 12 meses do `GET /api/v1/meses`, iguais ao `detalheDoMes`, com o que mudar em cada um. */
export function resumosDoAno(mudancas: Record<string, Partial<ResumoMes>> = {}): ResumoMes[] {
  const resumo: ResumoMes & { linhas?: unknown } = detalheDoMes();
  delete resumo.linhas;
  return DOZE_MESES.map((mes) => ({ ...resumo, mes, ...mudancas[mes] }));
}

/** A resposta do `POST /api/v1/cabe`: R$ 100 à vista em dezembro, com R$ 420 livres por mês. */
export function respostaDoCabe(parcial: Partial<RespostaCabeApi> = {}): RespostaCabeApi {
  return {
    resposta: 'cabe',
    mes_que_aperta: null,
    primeiro_mes_que_cabe: '2026-12',
    guardado_necessario_centavos: null,
    reservas_necessarias: [],
    cobrir_antes: null,
    meses: DOZE_MESES.map((mes) => ({
      mes,
      livre_antes_centavos: 42000,
      livre_depois_centavos: mes === '2026-12' ? 32000 : 42000,
      situacao: 'cabe',
    })),
    ...parcial,
  };
}

/** Os 12 meses do `GET /api/v1/desejos/{id}/onde-cabe`, um de cada resposta no começo. */
export const ONDE_CABE = DOZE_MESES.map((mes) => {
  if (mes === '2026-12') return { mes, resposta: 'nao_cabe', motivo: 'Dezembro não aguenta' };
  if (mes === '2027-01') return { mes, resposta: 'apertado', motivo: 'fica apertado em janeiro de 2027' };
  return { mes, resposta: 'cabe', motivo: null };
});

/**
 * As rotas de desejos (o 1), dívidas (a 2), "cabe?", baixa, chat e uso da IA, respondendo certo. Para outro caso,
 * espalhe e troque: `{ ...ROTAS_DA_S03, 'POST /api/v1/cabe': ... }`.
 */
export const ROTAS_DA_S03: Record<string, Rota> = {
  'GET /api/v1/meses': { status: 200, corpo: resumosDoAno() },
  'GET /api/v1/desejos': { status: 200, corpo: [desejo()] },
  'POST /api/v1/desejos': { status: 201, corpo: { operacao_id: 101, item: desejo() } },
  'PATCH /api/v1/desejos/1': { status: 200, corpo: { operacao_id: 102, item: desejo({ mes: '2027-04' }) } },
  'GET /api/v1/desejos/1/onde-cabe': { status: 200, corpo: ONDE_CABE },
  'POST /api/v1/desejos/1/comprar': {
    status: 200,
    corpo: {
      operacao_id: 103,
      item: desejo({ situacao: 'comprado', situacao_em: '2026-12-15T12:00:00.000Z' }),
      lancamento: lancamento({
        id: 30,
        descricao: 'TV',
        valor_centavos: 200000,
        categoria_id: null,
        desejo_id: 1,
        ligacao_definida_por: 'pessoa',
      }),
      compra_parcelada: null,
    },
  },
  'POST /api/v1/desejos/1/desistir': {
    status: 200,
    corpo: {
      operacao_id: 104,
      item: desejo({ situacao: 'desistiu', situacao_em: '2026-12-15T12:00:00.000Z' }),
    },
  },
  'POST /api/v1/cabe': { status: 200, corpo: respostaDoCabe() },
  'GET /api/v1/dividas': { status: 200, corpo: [divida()] },
  'POST /api/v1/dividas': { status: 201, corpo: { operacao_id: 105, item: divida() } },
  'PATCH /api/v1/dividas/2': { status: 200, corpo: { operacao_id: 106, item: divida() } },
  // Sem parcela paga, a dívida é apagada de vez e o item vem `null`.
  'DELETE /api/v1/dividas/2': { status: 200, corpo: { operacao_id: 107, item: null } },
  // Com `lancamento_id` liga o que já existe (200); sem ele, cria o lançamento (201).
  'POST /api/v1/baixas': ({ corpo }) => {
    const { lancamento_id } = corpo as { lancamento_id?: number };
    const ligado = { divida_id: 2, numero_parcela: 1, ligacao_definida_por: 'pessoa', categoria_id: null };
    return lancamento_id === undefined
      ? {
          status: 201,
          corpo: {
            operacao_id: 108,
            item: lancamento({
              ...ligado,
              id: 31,
              descricao: 'Geladeira (1/3)',
              valor_centavos: 3334,
              forma_pagamento: 'outro',
            }),
          },
        }
      : { status: 200, corpo: { operacao_id: 109, item: lancamento({ ...ligado, id: lancamento_id }) } };
  },
  'GET /api/v1/contas-futuras': { status: 200, corpo: [] },
  'GET /api/v1/guardado': { status: 200, corpo: guardadoFalso() },
  'GET /api/v1/mensagens': { status: 200, corpo: { itens: [], proximo_cursor: null } },
  'POST /api/v1/mensagens': fluxoDoChat([
    { tipo: 'texto', texto: 'Pronto.' },
    { tipo: 'fim', mensagem_id: 2 },
  ]),
  'GET /api/v1/uso-ia*': {
    status: 200,
    corpo: {
      pedidos: 12,
      tokens_entrada: 24000,
      tokens_saida: 1800,
      por_dia: [{ dia: '2026-12-15', pedidos: 12, tokens_entrada: 24000, tokens_saida: 1800 }],
    },
  },
};

/** O app abre no Chat; os testes do mês e do Novo começam em Seu ano, como quem toca na aba. */
export function abrirEmSeuAno() {
  window.history.replaceState(null, '', '/?aba=ano');
}
