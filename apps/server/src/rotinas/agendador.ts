// Agendador das rotinas do servidor: o backup das 3h de São Paulo e o teste semanal de restauração (RF39;
// docs/seguranca-e-operacao.md, bloco 2), a conferência do banco de hora em hora (RF66; design, seção 5.7)
// e a notificação no celular (RF27, RF46). Um relógio só, de minuto em minuto.
import { hojeEmSaoPaulo, horaEmSaoPaulo } from '@appfinanceiro/core';
import { and, desc, eq } from 'drizzle-orm';
import type { ClientePluggy } from '../banco/cliente';
import type { Banco } from '../db/abrir';
import { execucao, ROTINAS } from '../db/schema';
import { fazerBackup, type ConfigBackup, type Rclone } from './backup';
import { conferirBanco } from './busca';
import { rodarNotificacao } from './notificacao';
import { restauracaoTestadaNaSemana, testarRestauracao } from './restauracao';
import type { Enviador } from '../push/enviar';

const MINUTO = 60 * 1000;
const HORA = 60 * MINUTO;
const HORA_DO_BACKUP = '03:00';

const PARADA_NO_MEIO: Record<(typeof ROTINAS)[number], string> = {
  backup: 'O servidor parou no meio da cópia.',
  busca: 'O servidor parou no meio da busca.',
  revisao: 'O servidor parou no meio da revisão.',
  notificacao: 'O servidor parou no meio da notificação.',
  restauracao: 'O servidor parou no meio do teste de restauração.',
};

export interface ConfigAgendador extends Omit<ConfigBackup, 'gatilho'> {
  rclone?: Rclone;
  /** Sem as chaves da Pluggy, `null`: o banco fica desligado e só o backup roda. */
  pluggy: ClientePluggy | null;
  aoTerminarBusca?: () => Promise<void>;
  /** Sem as chaves VAPID, `null` (ou ausente): não há notificação. */
  enviar?: Enviador | null;
}

/**
 * Confere de minuto em minuto:
 * - o backup: das 3h em diante, se ainda não rodou hoje (São Paulo), roda. Um servidor que estava fora às 3h
 *   faz a cópia quando volta. Tenta uma vez por dia: se falhar, o aviso aparece no app;
 * - o teste de restauração: logo depois de uma cópia boa, se não houve um teste bom nos últimos 7 dias. Assim as
 *   contagens comparadas são as da própria cópia, e não as do banco, que já mudou;
 * - o banco: no primeiro minuto e depois de hora em hora, `conferirBanco`;
 * - a notificação: `rodarNotificacao`, que sabe se já é hora e se já mandou hoje.
 * Cada rotina roda uma vez por vez, e uma não espera a outra. Erro nunca derruba o servidor.
 * Devolve a função que para o agendador.
 */
export function iniciarAgendador(
  db: Banco,
  cfg: ConfigAgendador,
  agora: () => Date = () => new Date(),
): () => void {
  for (const rotina of ROTINAS) fecharPresas(db, rotina, PARADA_NO_MEIO[rotina], agora());

  const backup = umaPorVez('o backup', async () => {
    const momento = agora();
    if (horaEmSaoPaulo(momento) < HORA_DO_BACKUP || backupJaTentadoHoje(db, momento)) return;
    const { pastaBackups, rcloneDestino, rclone } = cfg;
    const copia = await fazerBackup(db, { pastaBackups, rcloneDestino, gatilho: 'agenda' }, momento, rclone);
    if (copia && !restauracaoTestadaNaSemana(db, momento)) {
      await testarRestauracao(db, { pastaBackups, rcloneDestino }, copia, momento, rclone);
    }
  });

  const { pluggy, aoTerminarBusca } = cfg;
  let proximaConferencia = 0;
  const banco = umaPorVez('a conferência do banco', async () => {
    const momento = agora();
    if (!pluggy || momento.getTime() < proximaConferencia) return;
    proximaConferencia = momento.getTime() + HORA;
    await conferirBanco(db, { pluggy, ...(aoTerminarBusca ? { aoTerminarBusca } : {}) }, momento);
  });

  const notificacao = umaPorVez('a notificação', () => rodarNotificacao(db, cfg.enviar ?? null, agora()));

  const relogio = setInterval(() => {
    void backup();
    void banco();
    void notificacao();
  }, MINUTO);
  return () => clearInterval(relogio);
}

/** A rotina não começa de novo enquanto a anterior roda, e o erro vai para o log em vez de derrubar o servidor. */
function umaPorVez(nome: string, rotina: () => Promise<void>): () => Promise<void> {
  let ocupado = false;
  return async () => {
    if (ocupado) return;
    ocupado = true;
    try {
      await rotina();
    } catch (erro) {
      // O backup sem cópia nova e o banco sem busca boa viram aviso no app (36 e 30 horas).
      console.error(`Agendador: ${nome} não rodou.`, erro);
    } finally {
      ocupado = false;
    }
  };
}

/** Hoje já teve uma cópia boa, uma tentativa do agendador ou uma cópia rodando. */
function backupJaTentadoHoje(db: Banco, agora: Date): boolean {
  const hoje = hojeEmSaoPaulo(agora);
  const recentes = db
    .select()
    .from(execucao)
    .where(eq(execucao.rotina, 'backup'))
    .orderBy(desc(execucao.inicio_em), desc(execucao.id))
    .limit(20)
    .all();
  return recentes.some(
    (e) =>
      e.resultado === 'rodando' ||
      (hojeEmSaoPaulo(new Date(e.inicio_em)) === hoje && (e.gatilho === 'agenda' || e.resultado === 'ok')),
  );
}

/**
 * Uma execução que ficou "rodando" é de um servidor que parou no meio dela. Ao subir, ela vira "falhou";
 * senão travaria as próximas (só pode haver uma rodando por rotina).
 */
function fecharPresas(db: Banco, rotina: (typeof ROTINAS)[number], erro: string, agora: Date): void {
  const presas = db
    .update(execucao)
    .set({ resultado: 'falhou', erro, fim_em: agora.toISOString() })
    .where(and(eq(execucao.rotina, rotina), eq(execucao.resultado, 'rodando')))
    .returning({ id: execucao.id })
    .all();
  if (presas.length > 0) console.error(`Agendador: ${erro}`);
}
