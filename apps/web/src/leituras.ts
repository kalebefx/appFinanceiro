// As leituras da API que mais de uma tela usa, com as chaves do TanStack Query num lugar só
// (as mesmas que o `useComando` invalida). Os formatos são os do docs/api.md.
import type { Centavos, Data, DetalheMes, Mes, Parcela, RespostaCabe, ResumoMes } from '@appfinanceiro/core';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { pedir } from './api';
import type { EventoDoChat } from './fluxo';

/** Os 12 meses do Seu ano, do de hoje em diante (RF21). A chave começa em `mes`: o que muda um mês relê todos. */
export function useMeses() {
  return useQuery({
    queryKey: ['mes', 'todos'],
    queryFn: () => pedir<ResumoMes[]>('GET', '/api/v1/meses'),
  });
}

/** O mês em detalhe, com as linhas. */
export function useMes(mes: Mes) {
  return useQuery({
    queryKey: ['mes', mes],
    queryFn: () => pedir<DetalheMes>('GET', `/api/v1/meses/${mes}`),
  });
}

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
  /** Cada uma diz se já foi paga: só o carnê se marca à mão, a do cartão sai na fatura. */
  parcelas: ParcelaDaDivida[];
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
  /** Quem ligou o lançamento a uma previsão, parcela ou desejo; `null` = sem ligação, dá para ligar. */
  ligacao_definida_por: string | null;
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

/** O que muda só num mês (RF06, RN05): a entrada "não vai vir", ou vem noutra data. */
export interface ExcecaoDoMes {
  id: number;
  mes: Mes;
  tipo: 'nao_vai_vir' | 'data_nova';
  data_nova: Data | null;
}

export interface Entrada {
  id: number;
  nome: string;
  tipo: string;
  valor_centavos: Centavos;
  certeza: 'certa' | 'incerta';
  /** 1 = todo mês, na janela de dias; 0 = só no `mes`, e a janela pode faltar. */
  recorrente: 0 | 1;
  dia_inicio: number | null;
  dia_fim: number | null;
  mes: Mes | null;
  excecoes: ExcecaoDoMes[];
}

export interface ContaFixa {
  id: number;
  nome: string;
  tipo: string;
  valor_centavos: Centavos;
  valor_varia: 0 | 1;
  dia_vencimento: number;
  nome_extrato: string | null;
  /** Cada mudança, da mais antiga para a mais nova (RN24): o `fixaAtiva` do core diz como está num mês. */
  status: { status: 'ativa' | 'pausada'; desde_mes: Mes }[];
}

/** O gasto único com data: o IPVA, a matrícula (RF15). */
export interface ContaFutura {
  id: number;
  descricao: string;
  valor_centavos: Centavos;
  vencimento: Data;
  categoria_id: number | null;
  paga: boolean;
  /** O lançamento que pagou; `null` na que está em aberto. */
  lancamento_id: number | null;
}

export function useContasFuturas() {
  return useQuery({
    queryKey: ['contas-futuras'],
    queryFn: () => pedir<ContaFutura[]>('GET', '/api/v1/contas-futuras'),
  });
}

export function useEntradas() {
  return useQuery({
    queryKey: ['entradas'],
    queryFn: () => pedir<Entrada[]>('GET', '/api/v1/entradas'),
  });
}

export function useContasFixas() {
  return useQuery({
    queryKey: ['contas-fixas'],
    queryFn: () => pedir<ContaFixa[]>('GET', '/api/v1/contas-fixas'),
  });
}

/** O dia a dia e a folga que valem neste mês (RF63, RN04, RN13). */
export interface Ajustes {
  /** `null` = a pessoa ainda não disse quanto. */
  dia_a_dia_centavos: Centavos | null;
  /** Em centésimos de ponto: 500 = 5%. */
  folga_pct_centesimos: number;
  folga_minima_centavos: Centavos;
  /** A média do que o banco mostrou; `null` enquanto o servidor não tem com que sugerir. */
  sugestao_dia_a_dia_centavos: Centavos | null;
}

export function useAjustes() {
  return useQuery({
    queryKey: ['ajustes'],
    queryFn: () => pedir<Ajustes>('GET', '/api/v1/ajustes'),
  });
}

/** O Guardado (RN17, RN18). Os números vêm `null` enquanto a pessoa não disse quanto tinha no começo. */
export interface Guardado {
  valor_centavos: Centavos | null;
  inicial_centavos: Centavos | null;
  mes_inicio: Mes | null;
  reservas: { id: number; mes: Mes; valor_centavos: Centavos; desejo_id: number | null }[];
  /** O saldo do banco no começo deste mês; `null` sem banco ligado. */
  sugestao_inicial_centavos: Centavos | null;
}

export function useGuardado() {
  return useQuery({
    queryKey: ['guardado'],
    queryFn: () => pedir<Guardado>('GET', '/api/v1/guardado'),
  });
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
  tipo: 'backup' | 'restauracao' | 'banco' | 'autorizacao' | 'revisao' | 'configuracao' | 'ia';
  mensagem: string;
}

export interface Estado {
  ultima_busca: Execucao | null;
  ultima_revisao: Execucao | null;
  /** `pausada` sem a chave da Groq ou no limite do dia; `perto` a partir de 80% dele. */
  ia: { situacao: 'ok' | 'perto' | 'pausada'; pedidos_hoje: number; limite_dia: number };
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

export interface Desejo {
  id: number;
  descricao: string;
  /** 1 = à vista. */
  numero_parcelas: number;
  valor_parcela_centavos: Centavos;
  primeira_parcela_centavos: Centavos;
  mes: Mes;
  situacao: 'planejado' | 'comprado' | 'desistiu';
}

/** O desejo como a lista traz. As respostas das mudanças não têm estes dois: a lista é lida de novo. */
export interface DesejoDaLista extends Desejo {
  /** Se cabe no mês dele, com os outros desejos na conta; `null` fora do planejado ou com o mês passado. */
  cabe: {
    resposta: RespostaCabe;
    mes_que_aperta: Mes | null;
    motivo: string | null;
    /** Com `cabe_com_guardado`, quanto usar dele ao todo (RN16); senão, `null`. */
    guardado_necessario_centavos: Centavos | null;
  } | null;
  /** Planejado para um mês que já passou: está fora da conta e pede outro mês. */
  mes_passou: boolean;
}

/** Todos os desejos, na ordem do mês, também os comprados e os desistidos: a tela filtra pela `situacao`. */
export function useDesejos() {
  return useQuery({
    queryKey: ['desejos'],
    queryFn: () => pedir<DesejoDaLista[]>('GET', '/api/v1/desejos'),
  });
}

export interface MesOndeCabe {
  mes: Mes;
  resposta: RespostaCabe;
  /** Pronto para mostrar: "fica apertado em março"; `null` quando cabe. */
  motivo: string | null;
}

/** "Mudar de mês" (RF24): os 12 meses, do de hoje em diante. Só vale para o desejo planejado. */
export function useOndeCabe(desejoId: number) {
  return useQuery({
    queryKey: ['desejos', desejoId, 'onde-cabe'],
    queryFn: () => pedir<MesOndeCabe[]>('GET', `/api/v1/desejos/${desejoId}/onde-cabe`),
  });
}

export interface ParcelaDaDivida extends Parcela {
  paga: boolean;
  /** O lançamento que pagou; `null` na que está em aberto. */
  lancamento_id: number | null;
}

export interface Divida {
  id: number;
  /** A quem deve. */
  pessoa: string;
  descricao: string;
  motivo: string | null;
  total_centavos: Centavos;
  numero_parcelas: number;
  valor_parcela_centavos: Centavos;
  primeira_parcela_centavos: Centavos;
  primeiro_mes: Mes;
  parcelas: ParcelaDaDivida[];
}

export interface ParcelaAReceber extends Parcela {
  recebido_centavos: Centavos;
  /** O que ainda falta dela; 0 na recebida (RN07). */
  falta_centavos: Centavos;
}

/** O que alguém deve à pessoa (RF52). */
export interface ValorAReceber extends Omit<Divida, 'parcelas'> {
  conta_como_certo: 0 | 1;
  /** O CPF de quem deve, só dígitos: a busca reconhece o Pix por ele (RF54). */
  documento: string | null;
  parcelas: ParcelaAReceber[];
}

export function useValoresAReceber() {
  return useQuery({
    queryKey: ['valores-a-receber'],
    queryFn: () => pedir<ValorAReceber[]>('GET', '/api/v1/valores-a-receber'),
  });
}

export function useDividas() {
  return useQuery({
    queryKey: ['dividas'],
    queryFn: () => pedir<Divida[]>('GET', '/api/v1/dividas'),
  });
}

export interface Mensagem {
  id: number;
  criado_em: string;
  papel: 'pessoa' | 'ia';
  texto: string;
  /** Os eventos da resposta, como vieram no fluxo, sem o `fim`; vazio na mensagem da pessoa. */
  eventos: EventoDoChat[];
  /** Só na mensagem da pessoa: sem `resposta_id`, ficou sem resposta, e a `chave` serve para mandar de novo. */
  chave: string | null;
  resposta_id: number | null;
}

/** O histórico do chat, do mais novo para o mais velho. `fetchNextPage` traz as mais antigas (RF26). */
export function useMensagens() {
  return useInfiniteQuery({
    queryKey: ['mensagens'],
    queryFn: ({ pageParam }) =>
      pedir<{ itens: Mensagem[]; proximo_cursor: string | null }>(
        'GET',
        `/api/v1/mensagens${pageParam === null ? '' : `?antes=${encodeURIComponent(pageParam)}`}`,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (pagina) => pagina.proximo_cursor,
  });
}

export interface Uso {
  pedidos: number;
  tokens_entrada: number;
  tokens_saida: number;
}

/** O uso da IA no mês (RNF04). O de hoje e o limite do dia vêm no `ia` do `useEstado`. */
export function useUsoDaIa(mes: Mes) {
  return useQuery({
    queryKey: ['uso-ia', mes],
    queryFn: () => pedir<Uso & { por_dia: (Uso & { dia: Data })[] }>('GET', `/api/v1/uso-ia?mes=${mes}`),
  });
}
