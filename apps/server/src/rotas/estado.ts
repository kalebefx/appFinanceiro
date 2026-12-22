// GET /api/v1/estado (docs/api.md, bloco 6): o que o app checa ao abrir. A última busca e a última revisão,
// o último backup, o último teste de restauração e os avisos da lista única (docs/seguranca-e-operacao.md,
// bloco 4): backup e teste de restauração (RF39), banco (RF44, RNF11), autorização (RF59), revisão (RNF11),
// chave que falta e o uso da IA (RNF04).
import { hojeEmSaoPaulo, horaEmSaoPaulo } from '@appfinanceiro/core';
import { and, desc, eq, isNull, ne } from 'drizzle-orm';
import { Hono } from 'hono';
import type { AmbienteApp } from '../auth/sessao';
import type { Banco } from '../db/abrir';
import { ultimaBuscaOk } from '../banco/esteira/buscar';
import { diasEntre } from '../banco/esteira/datas';
import { conexao_pluggy, execucao } from '../db/schema';
import { situacaoDaIa, type SituacaoDaIa } from '../ia/uso';

/** Um aviso da lista única de `docs/seguranca-e-operacao.md` (bloco 4). */
export interface Aviso {
  tipo: 'backup' | 'restauracao' | 'banco' | 'autorizacao' | 'revisao' | 'configuracao' | 'ia';
  mensagem: string;
}

// Bloco 2, item 4: sem cópia boa há mais de 36 horas, o app avisa.
const LIMITE_SEM_COPIA_MS = 36 * 60 * 60 * 1000;
// RNF11: 30 horas sem dado novo do banco.
const LIMITE_SEM_BUSCA_MS = 30 * 60 * 60 * 1000;
// Decisão 5 do plano da S02: "alguns dias antes" da autorização vencer (RF59) = 7 dias.
const DIAS_ANTES_DA_AUTORIZACAO = 7;
// O `status` da Pluggy que pede a pessoa no Meu Pluggy.
const PEDE_ENTRAR_DE_NOVO = new Set(['LOGIN_ERROR', 'OUTDATED']);

/** As chaves opcionais que o servidor tem (plano da S02, decisão 1). */
export interface ChavesDoServidor {
  banco: boolean;
  notificacao: boolean;
}

/** A IA do servidor: se tem a chave da Groq e o limite de pedidos por dia (`GROQ_PEDIDOS_DIA`). */
export interface IaDoServidor {
  temChave: boolean;
  limiteDia: number;
}

export function rotasEstado(
  db: Banco,
  relogio: () => Date,
  chaves: ChavesDoServidor,
  iaDoServidor: IaDoServidor,
): Hono<AmbienteApp> {
  const rotas = new Hono<AmbienteApp>();

  rotas.get('/estado', (c) => {
    const agora = relogio();
    const ultimo = db
      .select({ criado_em: execucao.criado_em, resultado: execucao.resultado })
      .from(execucao)
      .where(eq(execucao.rotina, 'backup'))
      .orderBy(desc(execucao.inicio_em), desc(execucao.id))
      .get();
    const ultimaBusca = ultimaExecucao(db, 'busca');
    const ultimaRevisao = ultimaExecucao(db, 'revisao');
    const ultimaRestauracao = ultimaExecucao(db, 'restauracao');
    const ia = situacaoDaIa(db, hojeEmSaoPaulo(agora), {
      limite: iaDoServidor.limiteDia,
      temChave: iaDoServidor.temChave,
    });
    const avisos = [
      ...avisosDoServidor(db, agora),
      ...avisosDaConfiguracao(db, chaves),
      ...avisosDaIa(ia, iaDoServidor.temChave),
    ];
    return c.json({
      ultima_busca: ultimaBusca,
      ultima_revisao: ultimaRevisao,
      ultimo_backup: ultimo ?? null,
      ultima_restauracao: ultimaRestauracao,
      ia,
      avisos,
    });
  });

  return rotas;
}

/** Os avisos das rotinas (banco, autorização, revisão, backup e restauração). A notificação também lê daqui. */
export function avisosDoServidor(db: Banco, agora: Date): Aviso[] {
  return [
    ...avisosDoBanco(db, agora, ultimaExecucao(db, 'revisao')),
    ...avisosDoBackup(db, agora),
    ...avisosDaRestauracao(db),
  ];
}

interface Execucao {
  inicio_em: string;
  /** `null` enquanto roda. */
  fim_em: string | null;
  resultado: string;
  erro: string | null;
}

/** A última execução da rotina, mesmo rodando: o app acompanha o "Atualizar agora" por aqui. */
function ultimaExecucao(db: Banco, rotina: 'busca' | 'revisao' | 'restauracao'): Execucao | null {
  return (
    db
      .select({
        inicio_em: execucao.inicio_em,
        fim_em: execucao.fim_em,
        resultado: execucao.resultado,
        erro: execucao.erro,
      })
      .from(execucao)
      .where(eq(execucao.rotina, rotina))
      .orderBy(desc(execucao.inicio_em), desc(execucao.id))
      .get() ?? null
  );
}

interface ConexaoDoAviso {
  banco_nome: string;
  status_pluggy: string;
  ultima_atualizacao_pluggy_em: string | null;
  autorizacao_vence_em: string | null;
  criado_em: string;
}

/**
 * Os avisos do banco, só com um banco ligado:
 * - "não atualiza desde": a última busca terminou em falha, ou o dado mais velho passou de 30 horas. O dado é
 *   tão novo quanto a última busca boa (ou a ligação, antes dela) e a última atualização da Pluggy;
 * - o banco pediu para entrar de novo; a autorização vence em 7 dias ou menos;
 * - passou do horário da notificação e a revisão de hoje não rodou.
 */
function avisosDoBanco(db: Banco, agora: Date, ultimaRevisao: Execucao | null): Aviso[] {
  const conexoes = db.$client
    .prepare(
      `SELECT banco_nome, status_pluggy, ultima_atualizacao_pluggy_em, autorizacao_vence_em, criado_em
       FROM conexao_pluggy WHERE excluido_em IS NULL ORDER BY id`,
    )
    .all() as ConexaoDoAviso[];
  if (conexoes.length === 0) return [];

  const avisos: Aviso[] = [];
  const maisVelha = (datas: string[]) => datas.reduce((a, b) => (a < b ? a : b));
  const desde = maisVelha([
    ultimaBuscaOk(db) ?? maisVelha(conexoes.map((c) => c.criado_em)),
    ...conexoes.flatMap((c) => (c.ultima_atualizacao_pluggy_em ? [c.ultima_atualizacao_pluggy_em] : [])),
  ]);
  // A última terminada: a falha anterior não some enquanto uma busca nova roda.
  const ultimaTerminada = db.$client
    .prepare(
      `SELECT resultado FROM execucao WHERE rotina = 'busca' AND resultado <> 'rodando'
       ORDER BY inicio_em DESC, id DESC LIMIT 1`,
    )
    .get() as { resultado: string } | undefined;
  const falhou = ultimaTerminada?.resultado === 'falhou';
  if (falhou || agora.getTime() - Date.parse(desde) > LIMITE_SEM_BUSCA_MS) {
    avisos.push({ tipo: 'banco', mensagem: `O banco não atualiza desde ${diaMes(desde)}.` });
  }

  const hoje = hojeEmSaoPaulo(agora);
  for (const c of conexoes) {
    if (PEDE_ENTRAR_DE_NOVO.has(c.status_pluggy)) {
      avisos.push({ tipo: 'banco', mensagem: `O ${c.banco_nome} pediu para entrar de novo no Meu Pluggy.` });
    }
    if (c.autorizacao_vence_em === null) continue;
    const dias = diasEntre(hoje, hojeEmSaoPaulo(new Date(c.autorizacao_vence_em)));
    if (dias <= DIAS_ANTES_DA_AUTORIZACAO) {
      avisos.push({ tipo: 'autorizacao', mensagem: mensagemDaAutorizacao(c.banco_nome, dias) });
    }
  }

  const { horario } = db.$client.prepare('SELECT horario_notificacao AS horario FROM configuracao').get() as {
    horario: string;
  };
  const rodouHoje =
    ultimaRevisao !== null &&
    ultimaRevisao.resultado !== 'falhou' &&
    hojeEmSaoPaulo(new Date(ultimaRevisao.inicio_em)) === hoje;
  if (horaEmSaoPaulo(agora) >= horario && !rodouHoje) {
    avisos.push({ tipo: 'revisao', mensagem: 'A revisão de hoje não rodou.' });
  }
  return avisos;
}

function mensagemDaAutorizacao(banco: string, dias: number): string {
  if (dias < 0) return `A autorização do ${banco} venceu. Renove no Meu Pluggy.`;
  if (dias === 0) return `A autorização do ${banco} vence hoje. Renove no Meu Pluggy.`;
  return `A autorização do ${banco} vence em ${dias} ${dias === 1 ? 'dia' : 'dias'}. Renove no Meu Pluggy.`;
}

/** "DD/MM" do dia em São Paulo. */
function diaMes(iso: string): string {
  const [, mes, dia] = hojeEmSaoPaulo(new Date(iso)).split('-');
  return `${dia}/${mes}`;
}

/** O aviso some quando sai uma cópia nova: a última terminada deu certo e tem menos de 36 horas. */
function avisosDoBackup(db: Banco, agora: Date): Aviso[] {
  const doBackup = eq(execucao.rotina, 'backup');
  const ultimaBoa = db
    .select({ inicio_em: execucao.inicio_em })
    .from(execucao)
    .where(and(doBackup, eq(execucao.resultado, 'ok')))
    .orderBy(desc(execucao.inicio_em), desc(execucao.id))
    .get();
  if (!ultimaBoa) return [{ tipo: 'backup', mensagem: 'Ainda não há cópia de segurança.' }];

  const ultimaTerminada = db
    .select({ resultado: execucao.resultado })
    .from(execucao)
    .where(and(doBackup, ne(execucao.resultado, 'rodando')))
    .orderBy(desc(execucao.inicio_em), desc(execucao.id))
    .get();
  const velha = agora.getTime() - Date.parse(ultimaBoa.inicio_em) > LIMITE_SEM_COPIA_MS;
  if (ultimaTerminada?.resultado !== 'falhou' && !velha) return [];

  return [
    { tipo: 'backup', mensagem: `A cópia de segurança não roda desde ${diaMes(ultimaBoa.inicio_em)}.` },
  ];
}

/** O último teste de restauração terminado falhou: o aviso fica até um teste novo passar (bloco 4). */
function avisosDaRestauracao(db: Banco): Aviso[] {
  const ultimo = db
    .select({ inicio_em: execucao.inicio_em, resultado: execucao.resultado })
    .from(execucao)
    .where(and(eq(execucao.rotina, 'restauracao'), ne(execucao.resultado, 'rodando')))
    .orderBy(desc(execucao.inicio_em), desc(execucao.id))
    .get();
  if (ultimo?.resultado !== 'falhou') return [];
  return [
    {
      tipo: 'restauracao',
      mensagem: `O teste de restauração da cópia de ${diaMes(ultimo.inicio_em)} falhou.`,
    },
  ];
}

/**
 * Decisão 1 do plano da S02: as chaves da Pluggy e do VAPID são opcionais. Sem banco ligado, nada a avisar
 * (o app segue no manual, RNF08); com um banco ligado, o que parou (a busca, a notificação) a pessoa precisa saber.
 */
function avisosDaConfiguracao(db: Banco, chaves: ChavesDoServidor): Aviso[] {
  if (chaves.banco && chaves.notificacao) return [];
  const ligado = db
    .select({ id: conexao_pluggy.id })
    .from(conexao_pluggy)
    .where(isNull(conexao_pluggy.excluido_em))
    .get();
  if (!ligado) return [];
  const avisos: Aviso[] = [];
  if (!chaves.banco) {
    avisos.push({
      tipo: 'configuracao',
      mensagem: 'Falta a chave PLUGGY_CLIENT_ID no servidor: o banco não atualiza.',
    });
  }
  // A notificação é a da revisão do banco: sem banco ligado, não há o que avisar no celular.
  if (!chaves.notificacao) {
    avisos.push({
      tipo: 'configuracao',
      mensagem: 'Falta a chave VAPID_CHAVE_PUBLICA no servidor: as notificações não chegam.',
    });
  }
  return avisos;
}

/**
 * O limite de pedidos da IA (RNF04): perto dele, a partir de 80%, e no fim dele, que pausa a IA até o dia seguinte.
 * Sem a chave, o `ia.situacao` já diz "pausada", sem aviso: o app segue no formulário (RNF08).
 */
function avisosDaIa(ia: SituacaoDaIa, temChave: boolean): Aviso[] {
  if (!temChave || ia.situacao === 'ok') return [];
  return [
    {
      tipo: 'ia',
      mensagem:
        ia.situacao === 'pausada'
          ? 'A IA pausou até amanhã: acabaram os pedidos de hoje. O formulário segue funcionando.'
          : `A IA já usou ${ia.pedidos_hoje} dos ${ia.limite_dia} pedidos de hoje.`,
    },
  ];
}
