// As leituras da API que mais de uma tela usa, com as chaves do TanStack Query num lugar só
// (as mesmas que o `useComando` invalida). Os formatos são os do docs/api.md.
import type { Centavos, Data, Mes, Parcela } from '@appfinanceiro/core';
import { useQuery } from '@tanstack/react-query';
import { pedir } from './api';

export interface Categoria {
  id: number;
  nome: string;
  tipo: 'gasto' | 'entrada';
}

export interface Cartao {
  id: number;
  apelido: string;
  dia_fechamento: number;
  dia_vencimento: number;
  limite_centavos: Centavos | null;
  conta_banco_id: number | null;
}

export interface CompraParcelada {
  id: number;
  descricao: string;
  cartao_id: number | null;
  categoria_id: number | null;
  numero_parcelas: number;
  primeiro_mes: Mes;
  parcelas: Parcela[];
}

export interface Lancamento {
  id: number;
  origem: 'tela' | 'banco' | 'chat';
  sentido: 'sai' | 'entra';
  valor_centavos: Centavos;
  data: Data;
  mes_caixa: Mes;
  descricao: string;
  categoria_id: number | null;
  forma_pagamento: string | null;
  cartao_id: number | null;
  conferido: 0 | 1;
  estado: string;
}

export interface ContaDoBanco {
  id: number;
  tipo: string;
  nome: string;
  saldo_centavos: Centavos | null;
  saldo_em: string | null;
}

export interface Conexao {
  id: number;
  banco_nome: string;
  status_pluggy: string;
  ultima_atualizacao_pluggy_em: string | null;
  autorizacao_vence_em: string | null;
  data_inicio: Data;
  contas: ContaDoBanco[];
  ultima_busca: { inicio_em: string; resultado: string; erro: string | null } | null;
}

export function useCategorias() {
  return useQuery({
    queryKey: ['categorias'],
    queryFn: () => pedir<Categoria[]>('GET', '/api/v1/categorias'),
  });
}

export function useCartoes() {
  return useQuery({
    queryKey: ['cartoes'],
    queryFn: () => pedir<Cartao[]>('GET', '/api/v1/cartoes'),
  });
}

export function useComprasParceladas() {
  return useQuery({
    queryKey: ['compras-parceladas'],
    queryFn: () => pedir<CompraParcelada[]>('GET', '/api/v1/compras-parceladas'),
  });
}

export function useLancamentos(mes: Mes) {
  return useQuery({
    queryKey: ['lancamentos', mes],
    queryFn: () =>
      pedir<{ itens: Lancamento[]; proximo_cursor: string | null }>('GET', `/api/v1/lancamentos?mes=${mes}`),
  });
}

export function useBanco() {
  return useQuery({
    queryKey: ['banco'],
    queryFn: () => pedir<Conexao[]>('GET', '/api/v1/banco'),
  });
}

export interface Execucao {
  inicio_em: string;
  fim_em: string | null;
  resultado: 'rodando' | 'ok' | 'falhou' | string;
  erro: string | null;
}

/** Um aviso da lista única (docs/seguranca-e-operacao.md, bloco 4), com a mensagem pronta do servidor. */
export interface AvisoDoEstado {
  tipo: 'backup' | 'banco' | 'autorizacao' | 'revisao' | 'configuracao' | 'ia';
  mensagem: string;
}

export interface Estado {
  ultima_busca: Execucao | null;
  ultima_revisao: Execucao | null;
  avisos: AvisoDoEstado[];
}

const BUSCA_RODANDO_MS = 3000;

/** O `GET /estado`. Enquanto uma busca roda, pergunta de novo a cada 3 s, até ela terminar. */
export function useEstado() {
  return useQuery({
    queryKey: ['estado'],
    queryFn: () => pedir<Estado>('GET', '/api/v1/estado'),
    refetchInterval: (q) => (q.state.data?.ultima_busca?.resultado === 'rodando' ? BUSCA_RODANDO_MS : false),
  });
}

export interface PerguntaDaRevisao {
  id: number;
  tipo: string;
  texto: string;
  opcoes: string[];
  lancamento_id: number | null;
}

export interface Revisao {
  feito: { operacao_id: number; descricao: string; quem: string }[];
  perguntas: PerguntaDaRevisao[];
  ia_pausada: boolean;
  /** Lançamentos do banco ainda não conferidos: com algum, "Está tudo certo" aparece, mesmo sem nada novo. */
  a_conferir: number;
}

export function useRevisao(dia: Data) {
  return useQuery({
    queryKey: ['revisao', dia],
    queryFn: () => pedir<Revisao>('GET', `/api/v1/revisao?dia=${dia}`),
  });
}

export interface Configuracao {
  horario_notificacao: string;
  tema: string;
}

export function useConfiguracao() {
  return useQuery({
    queryKey: ['configuracao'],
    queryFn: () => pedir<Configuracao>('GET', '/api/v1/configuracao'),
  });
}
