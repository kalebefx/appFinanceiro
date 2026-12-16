// A notificação no celular (RF27, RF46, RF66; plano da S02, decisão 6): no máximo 2 por dia.
// - A da revisão: no horário escolhido, ou quando a revisão de hoje terminar, se for depois; só se há o que
//   conferir. Dia sem nada, nada.
// - Uma de falha: depois do horário, se há um aviso de banco, autorização ou backup.
// Cada envio é uma `execucao` (`rotina = 'notificacao'`). `novos` = quantas coisas para conferir; a de falha
// tem `novos = 0`, e é assim que as duas se distinguem no dia.
import { hojeEmSaoPaulo, horaEmSaoPaulo } from '@appfinanceiro/core';
import type { Banco } from '../db/abrir';
import { lerConfiguracao } from '../comandos/configuracao';
import type { ConteudoPush, Enviador } from '../push/enviar';
import { avisosDoServidor } from '../rotas/estado';

const TITULO = 'appFinanceiro';
const TIPOS_DE_FALHA = new Set(['banco', 'autorizacao', 'backup']);
const TAMANHO_DO_ERRO = 500;

interface Aparelho {
  id: number;
  push_assinatura_json: string;
}

/** Chamada pelo agendador de minuto em minuto. Sem as chaves VAPID (`enviar` nulo), não faz nada. */
export async function rodarNotificacao(db: Banco, enviar: Enviador | null, agora: Date): Promise<void> {
  if (!enviar || horaEmSaoPaulo(agora) < lerConfiguracao(db).horario_notificacao) return;
  const aparelhos = db.$client
    .prepare(
      'SELECT id, push_assinatura_json FROM sessao WHERE push_assinatura_json IS NOT NULL AND expira_em > ? ORDER BY id',
    )
    .all(agora.toISOString()) as Aparelho[];
  if (aparelhos.length === 0) return;

  const hoje = hojeEmSaoPaulo(agora);
  const deHoje = execucoesDeHoje(db, 'notificacao', hoje);

  if (!deHoje.some((n) => (n.novos ?? 0) > 0) && execucoesDeHoje(db, 'revisao', hoje).some(terminouBem)) {
    const coisas = paraConferir(db, agora);
    if (coisas > 0) {
      const corpo = `${coisas} ${coisas === 1 ? 'coisa' : 'coisas'} para conferir.`;
      await enviarATodos(
        db,
        enviar,
        aparelhos,
        { titulo: TITULO, corpo, url: '/?aba=revisao' },
        coisas,
        agora,
      );
      return;
    }
  }

  if (deHoje.some((n) => n.novos === 0)) return;
  const falha = avisosDoServidor(db, agora).find((a) => TIPOS_DE_FALHA.has(a.tipo));
  if (falha)
    await enviarATodos(db, enviar, aparelhos, { titulo: TITULO, corpo: falha.mensagem, url: '/' }, 0, agora);
}

interface Execucao {
  inicio_em: string;
  resultado: string;
  novos: number | null;
}

/**
 * As execuções da rotina que começaram hoje em São Paulo. A meia-noite de lá é 03:00 UTC (sem horário de verão),
 * então `hojeT00:00Z` já pega o dia inteiro; o filtro pelo dia de São Paulo corta as 3 horas que sobram.
 */
function execucoesDeHoje(db: Banco, rotina: 'notificacao' | 'revisao', hoje: string): Execucao[] {
  const desde = `${hoje}T00:00:00.000Z`;
  const linhas = db.$client
    .prepare(
      'SELECT inicio_em, resultado, novos FROM execucao WHERE rotina = ? AND inicio_em >= ? ORDER BY id',
    )
    .all(rotina, desde) as Execucao[];
  return linhas.filter((e) => hojeEmSaoPaulo(new Date(e.inicio_em)) === hoje);
}

const terminouBem = (e: Execucao) => e.resultado === 'ok' || e.resultado === 'sem_novidade';

/**
 * O que a revisão pede para conferir: as perguntas abertas (sem "pergunte de novo" no futuro) e os
 * lançamentos do banco ainda não conferidos que não têm pergunta aberta (senão contariam duas vezes).
 */
function paraConferir(db: Banco, agora: Date): number {
  const { n } = db.$client
    .prepare(
      `SELECT
         (SELECT count(*) FROM pergunta
           WHERE resposta IS NULL AND (perguntar_de_novo_em IS NULL OR perguntar_de_novo_em <= ?))
       + (SELECT count(*) FROM lancamento l
           WHERE l.origem = 'banco' AND l.conferido = 0 AND l.estado = 'interpretado'
             AND NOT EXISTS (SELECT 1 FROM pergunta p WHERE p.lancamento_id = l.id AND p.resposta IS NULL)) AS n`,
    )
    .get(agora.toISOString()) as { n: number };
  return n;
}

/**
 * Manda para cada aparelho e grava a execução. Uma assinatura que sumiu (o aparelho desligou a notificação
 * ou desinstalou o app) é apagada da sessão. Um envio que falha não para os outros; o erro fica na execução.
 */
async function enviarATodos(
  db: Banco,
  enviar: Enviador,
  aparelhos: Aparelho[],
  conteudo: ConteudoPush,
  novos: number,
  agora: Date,
): Promise<void> {
  const inicio = agora.toISOString();
  const { lastInsertRowid } = db.$client
    .prepare(
      `INSERT INTO execucao (criado_em, rotina, gatilho, inicio_em, resultado, novos)
       VALUES (?, 'notificacao', 'agenda', ?, 'rodando', ?)`,
    )
    .run(inicio, inicio, novos);

  const erros: string[] = [];
  const esquecer = db.$client.prepare('UPDATE sessao SET push_assinatura_json = NULL WHERE id = ?');
  for (const aparelho of aparelhos) {
    try {
      const assinatura = JSON.parse(aparelho.push_assinatura_json) as object;
      if ((await enviar(assinatura, conteudo)) === 'sumiu') esquecer.run(aparelho.id);
    } catch (erro) {
      erros.push(erro instanceof Error ? erro.message : String(erro));
    }
  }

  const erro = erros[0]?.slice(0, TAMANHO_DO_ERRO) ?? null;
  if (erro) console.error(`Notificação ${String(lastInsertRowid)}: ${erro}`);
  db.$client
    .prepare('UPDATE execucao SET resultado = ?, erro = ?, fim_em = ? WHERE id = ?')
    .run(erro ? 'falhou' : 'ok', erro, agora.toISOString(), lastInsertRowid);
}
