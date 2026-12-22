// O que fica guardado da conversa, e como ele é lido depois (docs/api.md, bloco 7). O `resultado_json` guarda o que
// aconteceu na hora e nunca é regravado; o que mudou de lá para cá (o desejo já guardado, a operação desfeita, o
// lançamento apagado) é calculado na leitura, para um cartão antigo não oferecer o que já foi feito.
import type { Mes } from '@appfinanceiro/core';
import type { Banco } from '../db/abrir';
import type { EventoDoChat } from './eventos';

export interface LinhaMensagem {
  id: number;
  criado_em: string;
  papel: 'pessoa' | 'ia';
  texto: string;
  resultado_json: string | null;
  chave: string | null;
}

// O `resultado_json` da mensagem da IA tem os eventos; o da pessoa, o id da resposta (vazio até ela terminar).
export const eventosDe = (m: LinhaMensagem): EventoDoChat[] =>
  m.papel === 'ia' && m.resultado_json
    ? (JSON.parse(m.resultado_json) as { eventos: EventoDoChat[] }).eventos
    : [];
export const respostaDe = (m: LinhaMensagem): number | null =>
  m.papel === 'pessoa' && m.resultado_json
    ? (JSON.parse(m.resultado_json) as { resposta_id: number }).resposta_id
    : null;

/** Existe um cartão "cabe?" nesta posição da resposta da IA? É dele que sai o "Guardar como desejo" (RF29). */
export function temCartaoCabe(db: Banco, mensagemId: number, posicao: number): boolean {
  const linha = db.$client.prepare('SELECT * FROM mensagem WHERE id = ?').get(mensagemId) as
    LinhaMensagem | undefined;
  const evento = linha && eventosDe(linha)[posicao];
  return evento?.tipo === 'cartao' && evento.cartao.tipo === 'cabe';
}

export interface MensagemDaApi {
  id: number;
  criado_em: string;
  papel: 'pessoa' | 'ia';
  texto: string;
  /** Os eventos da resposta, sem o `fim`, com o estado de agora. Vazio na mensagem da pessoa. */
  eventos: EventoDoChat[];
  /** Só na mensagem da pessoa: com `resposta_id` vazio, mandar de novo com esta chave refaz a resposta. */
  chave: string | null;
  resposta_id: number | null;
}

const POR_PAGINA = 50;

/** O histórico, do mais novo para o mais velho. O cursor é o id da última mensagem da página. */
export function listarMensagens(
  db: Banco,
  antes: number | undefined,
): { itens: MensagemDaApi[]; proximo_cursor: string | null } {
  const linhas = db.$client
    .prepare('SELECT * FROM mensagem WHERE (:antes IS NULL OR id < :antes) ORDER BY id DESC LIMIT :limite')
    .all({ antes: antes ?? null, limite: POR_PAGINA + 1 }) as LinhaMensagem[];
  const pagina = linhas.slice(0, POR_PAGINA);
  const ultima = pagina.at(-1);
  const eventos = eventosDeAgora(db, pagina);
  return {
    itens: pagina.map((m) => ({
      id: m.id,
      criado_em: m.criado_em,
      papel: m.papel,
      texto: m.texto,
      eventos: eventos.get(m.id) ?? [],
      chave: m.chave,
      resposta_id: respostaDe(m),
    })),
    proximo_cursor: linhas.length > POR_PAGINA && ultima ? String(ultima.id) : null,
  };
}

// ---- O estado de agora ----

/** Os eventos de cada mensagem com o que mudou desde então. Uma consulta de cada tipo para a página inteira. */
export function eventosDeAgora(db: Banco, mensagens: LinhaMensagem[]): Map<number, EventoDoChat[]> {
  const guardados = new Map(mensagens.map((m) => [m.id, eventosDe(m)]));
  const todos = [...guardados.values()].flat();
  const desejos = desejosGuardados(db, [...guardados.keys()]);
  const desfeitas = operacoesDesfeitas(
    db,
    todos.flatMap((e) => (e.tipo === 'operacao' ? [e.operacao_id] : [])),
  );
  const saiu = lancamentosQueSairam(
    db,
    todos.flatMap((e) => (e.tipo === 'pergunta' && e.apagar_lancamento_id ? [e.apagar_lancamento_id] : [])),
  );

  const atualizar =
    (m: LinhaMensagem) =>
    (evento: EventoDoChat, posicao: number): EventoDoChat => {
      switch (evento.tipo) {
        case 'cartao': {
          const guardado = desejos.get(`${m.id}:${posicao}`);
          return guardado ? { ...evento, guardado } : evento;
        }
        case 'operacao':
          return desfeitas.has(evento.operacao_id) ? { ...evento, desfeita: true } : evento;
        case 'pergunta':
          return evento.apagar_lancamento_id !== undefined && saiu(evento.apagar_lancamento_id, m.criado_em)
            ? { ...evento, apagado: true }
            : evento;
        default:
          return evento;
      }
    };
  return new Map(mensagens.map((m) => [m.id, (guardados.get(m.id) ?? []).map(atualizar(m))]));
}

/**
 * Os desejos valendo (planejados ou comprados) guardados por um cartão destas mensagens, em `mensagem:posição`. A
 * operação é a que criou o desejo, para o Desfazer. É a última de criar com aquele id: o banco reaproveita o id de um
 * desejo apagado.
 */
function desejosGuardados(db: Banco, mensagens: number[]): Map<string, { operacao_id: number; mes: Mes }> {
  const linhas = db.$client
    .prepare(
      `SELECT d.mensagem_id, d.mensagem_posicao, d.mes,
              (SELECT max(o.id) FROM operacao_item i JOIN operacao o ON o.id = i.operacao_id
                WHERE i.tabela = 'desejo' AND i.registro_id = d.id AND o.comando = 'criar_desejo') AS operacao_id
         FROM desejo d
        WHERE d.mensagem_id IN (SELECT value FROM json_each(?))
          AND d.excluido_em IS NULL AND d.situacao <> 'desistiu'`,
    )
    .all(JSON.stringify(mensagens)) as {
    mensagem_id: number;
    mensagem_posicao: number;
    mes: Mes;
    operacao_id: number;
  }[];
  return new Map(
    linhas.map((d) => [`${d.mensagem_id}:${d.mensagem_posicao}`, { operacao_id: d.operacao_id, mes: d.mes }]),
  );
}

/**
 * As operações que não valem mais. Ou foram desfeitas: a cadeia de Desfazer dela tem tamanho ímpar (desfazer o
 * desfazer faz valer de novo). Ou o lançamento dela saiu depois, por outro caminho. O `criado_em` diz se a linha é a
 * mesma, porque o banco reaproveita o id de um lançamento apagado.
 */
export function operacoesDesfeitas(db: Banco, operacoes: number[]): Set<number> {
  const ids = db.$client
    .prepare(
      `WITH RECURSIVE
         pedidas(id) AS (SELECT DISTINCT value FROM json_each(?)),
         cadeia(origem, id, tamanho) AS (
           SELECT id, id, 0 FROM pedidas
           UNION ALL
           SELECT c.origem, o.id, c.tamanho + 1 FROM cadeia c JOIN operacao o ON o.desfaz_operacao_id = c.id
         )
       SELECT origem FROM cadeia GROUP BY origem HAVING max(tamanho) % 2 = 1
       UNION
       SELECT i.operacao_id
         FROM operacao_item i LEFT JOIN lancamento l
           ON l.id = i.registro_id AND l.criado_em = json_extract(i.depois_json, '$.criado_em')
        WHERE i.operacao_id IN (SELECT id FROM pedidas) AND i.tabela = 'lancamento' AND i.depois_json IS NOT NULL
          AND (l.id IS NULL OR l.motivo_fora IS 'pessoa')`,
    )
    .pluck()
    .all(JSON.stringify(operacoes)) as number[];
  return new Set(ids);
}

/**
 * Diz se um lançamento saiu depois de uma hora: apagado, ou tirado da conta pela pessoa (o do banco não some). Um
 * lançamento novo que ficou com o mesmo id não é o de antes, e a pergunta antiga não pode apagá-lo.
 */
function lancamentosQueSairam(db: Banco, lancamentos: number[]): (id: number, desde: string) => boolean {
  const ids = JSON.stringify(lancamentos);
  const agora = new Map(
    (
      db.$client
        .prepare(
          'SELECT id, criado_em, motivo_fora FROM lancamento WHERE id IN (SELECT value FROM json_each(?))',
        )
        .all(ids) as { id: number; criado_em: string; motivo_fora: string | null }[]
    ).map((l) => [l.id, l]),
  );
  const apagados = db.$client
    .prepare(
      `SELECT i.registro_id AS id, i.criado_em AS quando, json_extract(i.antes_json, '$.criado_em') AS criado_em
         FROM operacao_item i
        WHERE i.tabela = 'lancamento' AND i.registro_id IN (SELECT value FROM json_each(?))
          AND i.depois_json IS NULL
        ORDER BY i.id`,
    )
    .all(ids) as { id: number; quando: string; criado_em: string }[];
  return (id, desde) => {
    const atual = agora.get(id);
    if (!atual || atual.motivo_fora === 'pessoa') return true;
    // A primeira vez que ele foi apagado depois daquela hora diz de quem se falava; com o Desfazer, ele volta igual.
    const apagado = apagados.find((a) => a.id === id && a.quando >= desde);
    return apagado !== undefined && apagado.criado_em !== atual.criado_em;
  };
}
