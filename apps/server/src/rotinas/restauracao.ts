// Teste semanal de restauração (RF39; docs/seguranca-e-operacao.md, bloco 2, item 3): baixa a cópia que
// acabou de subir, abre só para ler, confere se o arquivo está inteiro e se as contagens batem com as da
// cópia feita. Nunca abre nem troca o banco em uso: o arquivo baixado fica à parte e é apagado no fim.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { hojeEmSaoPaulo } from '@appfinanceiro/core';
import Database from 'better-sqlite3';
import { and, eq, gt } from 'drizzle-orm';
import type { Banco } from '../db/abrir';
import { execucao } from '../db/schema';
import {
  apagarArquivoDoBanco,
  contarLinhas,
  fecharExecucao,
  motivoDoErro,
  rcloneDoSistema,
  type ConfigBackup,
  type Contagens,
  type CopiaFeita,
  type Rclone,
} from './backup';

const SEMANA_MS = 7 * 24 * 60 * 60 * 1000;

/** Houve um teste bom nos últimos 7 dias: o agendador não baixa de novo. */
export function restauracaoTestadaNaSemana(db: Banco, agora: Date): boolean {
  const desde = new Date(agora.getTime() - SEMANA_MS).toISOString();
  const bom = db
    .select({ id: execucao.id })
    .from(execucao)
    .where(
      and(eq(execucao.rotina, 'restauracao'), eq(execucao.resultado, 'ok'), gt(execucao.inicio_em, desde)),
    )
    .get();
  return bom !== undefined;
}

/**
 * Baixa a cópia do Drive (o rclone decifra), abre só para ler, roda o `integrity_check` e compara as
 * contagens. O resultado fica numa `execucao` (`rotina = 'restauracao'`); uma falha não sobe: fica na
 * execução e no log, e vira aviso no `GET /api/v1/estado` e na notificação até um teste novo passar.
 */
export async function testarRestauracao(
  db: Banco,
  cfg: Omit<ConfigBackup, 'gatilho'>,
  copia: CopiaFeita,
  agora: Date,
  rclone: Rclone = rcloneDoSistema(),
): Promise<void> {
  const dia = hojeEmSaoPaulo(agora);
  const inicio = agora.toISOString();
  const { id } = db
    .insert(execucao)
    .values({
      criado_em: inicio,
      rotina: 'restauracao',
      gatilho: 'agenda',
      inicio_em: inicio,
      resultado: 'rodando',
    })
    .returning({ id: execucao.id })
    .get();
  const local = join(cfg.pastaBackups, `restauracao-${dia}.db`);

  try {
    mkdirSync(cfg.pastaBackups, { recursive: true });
    apagarArquivoDoBanco(local);
    await rclone.copiar(copia.arquivo, local);
    conferirArquivo(local);
    conferirContagens(contarLinhas(local), copia.contagens);
    fecharExecucao(db, id, null);
  } catch (erro) {
    const motivo = motivoDoErro(erro);
    console.error(`Teste de restauração de ${dia} falhou: ${motivo}`);
    fecharExecucao(db, id, motivo);
  } finally {
    apagarArquivoDoBanco(local);
  }
}

/** O arquivo abre como SQLite e o `integrity_check` responde "ok". */
function conferirArquivo(caminho: string): void {
  let resposta: string[];
  try {
    const sqlite = new Database(caminho, { readonly: true, fileMustExist: true });
    try {
      const linhas = sqlite.pragma('integrity_check') as { integrity_check: string }[];
      resposta = linhas.map((l) => l.integrity_check);
    } finally {
      sqlite.close();
    }
  } catch (erro) {
    throw new Error(`A cópia baixada não abre: ${motivoDoErro(erro)}`, { cause: erro });
  }
  if (resposta.join() !== 'ok') {
    throw new Error(`A cópia baixada está danificada: ${resposta.slice(0, 3).join('; ')}`);
  }
}

/** Cada tabela tem, na cópia baixada, as mesmas linhas da cópia feita. */
function conferirContagens(baixada: Contagens, feita: Contagens): void {
  for (const tabela of Object.keys({ ...feita, ...baixada }).sort()) {
    const naBaixada = baixada[tabela];
    const naFeita = feita[tabela];
    if (naBaixada === naFeita) continue;
    if (naBaixada === undefined) throw new Error(`A tabela ${tabela} falta na cópia baixada.`);
    if (naFeita === undefined) throw new Error(`A tabela ${tabela} sobra na cópia baixada.`);
    throw new Error(
      `A tabela ${tabela} tem ${naBaixada} linhas na cópia baixada e ${naFeita} na cópia feita.`,
    );
  }
}
