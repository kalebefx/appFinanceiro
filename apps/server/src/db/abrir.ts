import { copyFileSync, existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import * as schema from './schema';

export type Banco = BetterSQLite3Database<typeof schema> & { $client: Database.Database };

// A pasta das migrações: ../../drizzle a partir de src/db (testes e tsx) ou ../drizzle a partir de dist (build).
const PASTA_MIGRACOES = [
  join(import.meta.dirname, '../../drizzle'),
  join(import.meta.dirname, '../drizzle'),
].find((pasta) => existsSync(join(pasta, 'meta', '_journal.json')));

/**
 * Abre o banco, liga as chaves estrangeiras e o WAL e roda as migrações.
 * Num arquivo que já existe e tem migração pendente, faz antes uma cópia em `pastaBackups`
 * (padrão: `backups/` ao lado do banco). Se a migração falhar, o arquivo volta a ser a cópia e o erro sobe.
 */
export function abrirBanco(caminho: string, opcoes: { pastaBackups?: string } = {}): Banco {
  if (!PASTA_MIGRACOES) throw new Error('Não achei a pasta drizzle/ com as migrações do banco.');

  const jaExistia = caminho !== ':memory:' && existsSync(caminho) && statSync(caminho).size > 0;
  const sqlite = new Database(caminho);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  const db = drizzle(sqlite, { schema });

  const pendente = temMigracaoPendente(sqlite, PASTA_MIGRACOES);
  let copia: string | undefined;
  if (jaExistia && pendente) {
    copia = fazerCopia(sqlite, opcoes.pastaBackups ?? join(dirname(caminho), 'backups'));
  }

  try {
    // A migração que reconstrói uma tabela (a 0002, na lancamento) apaga a antiga com outra já apontando
    // para ela. O migrator roda tudo dentro de BEGIN, onde o PRAGMA foreign_keys do próprio SQL não vale:
    // por isso as chaves estrangeiras são desligadas aqui, e conferidas uma a uma no fim.
    if (pendente) {
      sqlite.pragma('foreign_keys = OFF');
      migrate(db, { migrationsFolder: PASTA_MIGRACOES });
      conferirLigacoes(sqlite);
      sqlite.pragma('foreign_keys = ON');
    }
  } catch (erro) {
    sqlite.close();
    if (copia) {
      copyFileSync(copia, caminho);
      rmSync(`${caminho}-wal`, { force: true });
      rmSync(`${caminho}-shm`, { force: true });
    }
    throw erro;
  }
  return db;
}

/** Nenhuma linha pode apontar para algo que não existe; se apontar, o banco não abre e a cópia de antes volta. */
function conferirLigacoes(sqlite: Database.Database): void {
  const quebradas = sqlite.pragma('foreign_key_check') as { table: string; rowid: number; parent: string }[];
  if (quebradas.length === 0) return;
  const exemplos = quebradas
    .slice(0, 5)
    .map((q) => `${q.table} ${q.rowid} → ${q.parent}`)
    .join(', ');
  throw new Error(`O banco tem ${quebradas.length} ligação quebrada (${exemplos}).`);
}

function temMigracaoPendente(sqlite: Database.Database, pasta: string): boolean {
  const migracoes = readMigrationFiles({ migrationsFolder: pasta });
  const temTabela = sqlite
    .prepare(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = '__drizzle_migrations'`)
    .get();
  if (!temTabela) return migracoes.length > 0;
  // O migrator do Drizzle usa a mesma comparação: roda as migrações mais novas que a última aplicada.
  const { ultima } = sqlite.prepare('SELECT max(created_at) AS ultima FROM __drizzle_migrations').get() as {
    ultima: number | null;
  };
  return migracoes.some((m) => ultima === null || m.folderMillis > ultima);
}

function fazerCopia(sqlite: Database.Database, pasta: string): string {
  mkdirSync(pasta, { recursive: true });
  // Carimbo UTC sem ":" (o Windows não aceita no nome do arquivo).
  const carimbo = new Date().toISOString().replace(/[:.]/g, '-');
  const destino = join(pasta, `antes-de-migrar-${carimbo}.db`);
  // VACUUM INTO faz uma cópia consistente, com o que estiver no WAL, sem sair da chamada síncrona.
  sqlite.prepare('VACUUM INTO ?').run(destino);
  return destino;
}
