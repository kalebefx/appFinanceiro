// O que a revisão do dia mostra (RF27; docs/agente.md, item 7): o que a busca e a IA fizeram no dia, com
// Desfazer, as perguntas em aberto, com os botões, e se a IA ficou pausada. Os números dos textos vêm do código.
import type { Data } from '@appfinanceiro/core';
import { lancamentosAConferir, limitesDoDia } from '../comandos/revisao';
import type { Quem } from '../comandos/executar';
import type { Banco } from '../db/abrir';
import { PAUSADA } from './ia-lote';

export interface PerguntaDaTela {
  id: number;
  tipo: string;
  texto: string;
  opcoes: string[];
  lancamento_id: number | null;
}

export interface Revisao {
  feito: { operacao_id: number; descricao: string; quem: Quem }[];
  perguntas: PerguntaDaTela[];
  ia_pausada: boolean;
  /** Quantos lançamentos do banco o "Está tudo certo" conferiria agora (sem os que têm pergunta aberta). */
  a_conferir: number;
}

// Não entram no "feito": o lançamento que só chegou do banco e as operações que só criam pergunta (a pergunta
// já aparece na lista dela). O que a IA fez a pedido, no chat, também não: a pessoa já viu na conversa.
const FORA_DO_FEITO = [
  'trazer_do_banco',
  'criar_pergunta',
  'perguntar_cartao_da_fatura',
  'perguntar_categoria',
];

export function montarRevisao(db: Banco, dia: Data): Revisao {
  const [inicio, fim] = limitesDoDia(dia);
  // "Já desfeita" = tem um desfazer que não foi desfeito.
  const feito = db.$client
    .prepare(
      `SELECT o.id AS operacao_id, o.descricao, o.quem FROM operacao o
        WHERE o.quem IN ('busca', 'ia') AND o.mensagem_id IS NULL AND o.criado_em >= ? AND o.criado_em < ?
          AND o.comando NOT IN (SELECT value FROM json_each(?))
          AND NOT EXISTS (SELECT 1 FROM operacao d WHERE d.desfaz_operacao_id = o.id
                            AND NOT EXISTS (SELECT 1 FROM operacao dd WHERE dd.desfaz_operacao_id = d.id))
        ORDER BY o.id`,
    )
    .all(inicio, fim, JSON.stringify(FORA_DO_FEITO)) as Revisao['feito'];

  const perguntas = (
    db.$client
      .prepare(
        `SELECT id, tipo, texto, opcoes_json, lancamento_id FROM pergunta
          WHERE resposta IS NULL AND (perguntar_de_novo_em IS NULL OR perguntar_de_novo_em <= ?)
          ORDER BY id`,
      )
      .all(dia) as (Omit<PerguntaDaTela, 'opcoes'> & { opcoes_json: string })[]
  ).map(({ opcoes_json, ...p }) => ({ ...p, opcoes: JSON.parse(opcoes_json) as string[] }));

  const ultima = db.$client
    .prepare(
      `SELECT erro FROM execucao WHERE rotina = 'revisao' AND resultado <> 'rodando'
         AND inicio_em >= ? AND inicio_em < ? ORDER BY inicio_em DESC, id DESC LIMIT 1`,
    )
    .pluck()
    .get(inicio, fim) as string | null | undefined;

  return {
    feito,
    perguntas,
    ia_pausada: ultima?.startsWith(PAUSADA) ?? false,
    a_conferir: lancamentosAConferir(db, fim).length,
  };
}
