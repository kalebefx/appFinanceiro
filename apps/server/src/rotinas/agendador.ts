// Agendador das rotinas do servidor. Na S01, só o backup das 3h de São Paulo (RF39;
// docs/seguranca-e-operacao.md, bloco 2). A busca e a revisão do dia entram na S02.
import { hojeEmSaoPaulo } from '@appfinanceiro/core';
import { and, desc, eq } from 'drizzle-orm';
import type { Banco } from '../db/abrir';
import { execucao } from '../db/schema';
import { fazerBackup, type ConfigBackup, type Rclone } from './backup';

const MINUTO = 60 * 1000;
const HORA_DO_BACKUP = 3;

const HORA_EM_SAO_PAULO = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Sao_Paulo',
  hour: '2-digit',
  hourCycle: 'h23',
});

/**
 * Confere de minuto em minuto. Das 3h em diante, se o backup ainda não rodou hoje (São Paulo),
 * roda. Assim, um servidor que estava fora às 3h faz a cópia quando volta. Tenta uma vez por dia:
 * se falhar, o aviso aparece no app e a próxima tentativa é no dia seguinte.
 * Devolve a função que para o agendador.
 */
export function iniciarAgendador(
  db: Banco,
  cfg: Omit<ConfigBackup, 'gatilho'> & { rclone?: Rclone },
  agora: () => Date = () => new Date(),
): () => void {
  fecharCopiasPresas(db, agora());

  let ocupado = false;
  const conferir = async () => {
    if (ocupado) return;
    ocupado = true;
    try {
      const momento = agora();
      if (Number(HORA_EM_SAO_PAULO.format(momento)) < HORA_DO_BACKUP) return;
      if (backupJaTentadoHoje(db, momento)) return;
      const { pastaBackups, rcloneDestino, rclone } = cfg;
      await fazerBackup(db, { pastaBackups, rcloneDestino, gatilho: 'agenda' }, momento, rclone);
    } catch (erro) {
      // Nunca derruba o servidor. Sem cópia nova, o aviso de 36 horas aparece no app.
      console.error('Agendador: o backup não rodou.', erro);
    } finally {
      ocupado = false;
    }
  };

  const relogio = setInterval(() => void conferir(), MINUTO);
  return () => clearInterval(relogio);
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
 * Uma cópia que ficou "rodando" é de um servidor que parou no meio dela. Ao subir, ela vira
 * "falhou"; senão travaria as próximas (só pode haver uma rodando por rotina).
 */
function fecharCopiasPresas(db: Banco, agora: Date): void {
  const presas = db
    .update(execucao)
    .set({ resultado: 'falhou', erro: 'O servidor parou no meio da cópia.', fim_em: agora.toISOString() })
    .where(and(eq(execucao.rotina, 'backup'), eq(execucao.resultado, 'rodando')))
    .returning({ id: execucao.id })
    .all();
  if (presas.length > 0) console.error('Backup: uma cópia ficou pela metade quando o servidor parou.');
}
