// Faz o backup na hora, pelo terminal do servidor (RF39; infra/LEIA-ME.md, passo 8): serve para
// conferir o rclone depois de configurar e para tirar uma cópia antes de mexer em algo.
// Fica registrado como as outras cópias e aparece no GET /api/v1/estado.
//
// No servidor: sudo -u appfinanceiro node dist/backup.js --env /opt/appfinanceiro/.env
import { existsSync } from 'node:fs';
import { desc, eq } from 'drizzle-orm';
import { hojeEmSaoPaulo } from '@appfinanceiro/core';
import { abrirBanco, type Banco } from '../db/abrir';
import { execucao } from '../db/schema';
import { lerEnv } from '../env';
import { fazerBackup, juntar, type ConfigBackup, type Rclone } from '../rotinas/backup';

/** Roda a cópia e devolve o que mostrar no terminal. Se falhar, o erro traz o motivo do rclone. */
export async function backupNaMao(
  db: Banco,
  cfg: Omit<ConfigBackup, 'gatilho'>,
  agora: Date,
  rclone?: Rclone,
): Promise<string> {
  await fazerBackup(db, { ...cfg, gatilho: 'pessoa' }, agora, rclone);
  const feita = db
    .select({ resultado: execucao.resultado, erro: execucao.erro })
    .from(execucao)
    .where(eq(execucao.rotina, 'backup'))
    .orderBy(desc(execucao.id))
    .get();
  if (feita?.resultado !== 'ok') throw new Error(`A cópia falhou: ${feita?.erro ?? 'sem motivo'}`);

  const dia = hojeEmSaoPaulo(agora);
  const [, mes, diaDoMes] = dia.split('-');
  return `Cópia de ${diaDoMes}/${mes} enviada para ${juntar(cfg.rcloneDestino, `diario/${dia}.db`)}.`;
}

async function principal(): Promise<void> {
  const [opcao, arquivoEnv, ...resto] = process.argv.slice(2);
  if (opcao !== '--env' || !arquivoEnv || resto.length > 0) {
    throw new Error('Use: node dist/backup.js --env <caminho do .env>');
  }
  if (!existsSync(arquivoEnv)) throw new Error(`Não achei o arquivo ${arquivoEnv}.`);
  process.loadEnvFile(arquivoEnv);
  const env = lerEnv(process.env);

  const db = abrirBanco(env.CAMINHO_BANCO, { pastaBackups: env.PASTA_BACKUPS });
  try {
    console.log(
      await backupNaMao(
        db,
        { pastaBackups: env.PASTA_BACKUPS, rcloneDestino: env.RCLONE_DESTINO },
        new Date(),
      ),
    );
  } finally {
    db.$client.close();
  }
}

if (import.meta.main) {
  principal().catch((erro: unknown) => {
    console.error(erro instanceof Error ? erro.message : erro);
    process.exitCode = 1;
  });
}
