// API falsa para os testes da tela: responde como o contrato de docs/api.md, sem servidor.
import type { DetalheMes } from '@appfinanceiro/core';
import { vi } from 'vitest';

export interface Chamada {
  metodo: string;
  caminho: string;
  cabecalhos: Headers;
  corpo: unknown;
}

export interface Resposta {
  status: number;
  corpo?: unknown;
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
      const rota = acharRota(rotas, `${metodo} ${chamada.caminho}`);
      const resposta: Resposta = rota
        ? typeof rota === 'function'
          ? rota(chamada)
          : rota
        : {
            status: 404,
            corpo: erro('NAO_ENCONTRADO', `Rota falsa não existe: ${metodo} ${chamada.caminho}`),
          };
      return new Response(resposta.corpo === undefined ? null : JSON.stringify(resposta.corpo), {
        status: resposta.status,
        headers: { 'Content-Type': 'application/json' },
      });
    }),
  );
  return { chamadas };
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
  corpo: { aparelho: 'Android', expira_em: '2027-03-13T12:00:00Z' },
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
    ...parcial,
  };
}

/** O app abre no Chat; os testes do mês e do Novo começam em Seu ano, como quem toca na aba. */
export function abrirEmSeuAno() {
  window.history.replaceState(null, '', '/?aba=ano');
}
