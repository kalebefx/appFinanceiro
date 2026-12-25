// A migração 0005 (card 4.2) reconstrói a lancamento para a conta futura e o valor a receber. Aqui um banco da
// v1.0.0, com os dados do seed, passa por ela sem perder linha, e o livre de cada mês é igual antes e depois.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { detalharMes, listaMeses } from '@appfinanceiro/core';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { getTableConfig } from 'drizzle-orm/sqlite-core';
import { afterEach, expect, test } from 'vitest';
import { semear } from '../src/cli/seed';
import { abrirBanco, type Banco } from '../src/db/abrir';
import * as schema from '../src/db/schema';
import { carregarDadosSobra } from '../src/sobra/carregar';

const PASTA_MIGRACOES = join(import.meta.dirname, '../drizzle');
const AGORA = new Date('2027-01-20T15:00:00.000Z');
const TABELAS_NOVAS = ['conta_futura', 'guardado_inicial', 'reserva_guardado', 'valor_a_receber'];

const pastas: string[] = [];
afterEach(() => {
  for (const pasta of pastas.splice(0)) rmSync(pasta, { recursive: true, force: true });
});

const tabelasDe = (sqlite: Database.Database) =>
  sqlite
    .prepare(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\'
         AND name <> '__drizzle_migrations' ORDER BY name`,
    )
    .pluck()
    .all() as string[];

const colunasDe = (sqlite: Database.Database, tabela: string) =>
  sqlite.prepare('SELECT name FROM pragma_table_info(?)').pluck().all(tabela) as string[];

function livrePorMes(db: Banco): Record<string, number> {
  const dados = carregarDadosSobra(db, '2027-01-20');
  return Object.fromEntries(
    listaMeses('2027-01', '2027-12').map((m) => [m, detalharMes(dados, m).livre_centavos]),
  );
}

/** Um banco da v1.0.0 (migrações 0000 a 0004) com as mesmas linhas do banco `cheio`. */
function bancoDaV1(cheio: Banco, pasta: string): string {
  const antigas = join(pasta, 'drizzle-v1');
  mkdirSync(join(antigas, 'meta'), { recursive: true });
  const diario = JSON.parse(readFileSync(join(PASTA_MIGRACOES, 'meta', '_journal.json'), 'utf8')) as {
    entries: { idx: number; tag: string }[];
  };
  const entries = diario.entries.filter((e) => e.idx <= 4);
  writeFileSync(join(antigas, 'meta', '_journal.json'), JSON.stringify({ ...diario, entries }));
  for (const { tag } of entries)
    copyFileSync(join(PASTA_MIGRACOES, `${tag}.sql`), join(antigas, `${tag}.sql`));

  const caminho = join(pasta, 'app.db');
  const sqlite = new Database(caminho);
  sqlite.pragma('foreign_keys = OFF');
  migrate(drizzle(sqlite), { migrationsFolder: antigas });
  for (const tabela of tabelasDe(sqlite)) {
    const colunas = colunasDe(sqlite, tabela);
    const linhas = cheio.$client.prepare(`SELECT * FROM "${tabela}"`).all() as Record<string, unknown>[];
    sqlite.prepare(`DELETE FROM "${tabela}"`).run(); // as categorias de começo entram pela migração
    const inserir = sqlite.prepare(
      `INSERT INTO "${tabela}" (${colunas.map((c) => `"${c}"`).join(', ')}) VALUES (${colunas.map(() => '?').join(', ')})`,
    );
    for (const l of linhas) inserir.run(...colunas.map((c) => l[c]));
  }
  sqlite.close();
  return caminho;
}

test('um banco da v1.0.0 passa pela 0005 sem perder linha, com o mesmo livre em cada mês', () => {
  const pasta = mkdtempSync(join(tmpdir(), 'appfinanceiro-migracao-'));
  pastas.push(pasta);
  const cheio = abrirBanco(':memory:');
  semear(cheio, AGORA);
  const antes = livrePorMes(cheio);
  const caminho = bancoDaV1(cheio, pasta);

  const db = abrirBanco(caminho, { pastaBackups: join(pasta, 'backups') });
  expect(db.$client.prepare('SELECT count(*) FROM lancamento').pluck().get()).toBeGreaterThan(3);
  expect(tabelasDe(db.$client)).toEqual(tabelasDe(cheio.$client));
  for (const tabela of tabelasDe(cheio.$client)) {
    const ler = (b: Banco) => b.$client.prepare(`SELECT * FROM "${tabela}" ORDER BY id`).all();
    expect(ler(db), tabela).toEqual(ler(cheio));
  }
  for (const nova of TABELAS_NOVAS) expect(colunasDe(db.$client, nova)).toContain('criado_em');
  expect(livrePorMes(db)).toEqual(antes);
  expect(db.$client.pragma('foreign_key_check')).toEqual([]);
  expect(db.$client.pragma('foreign_keys', { simple: true })).toBe(1);

  const { sql } = db.$client.prepare("SELECT sql FROM sqlite_master WHERE name = 'lancamento'").get() as {
    sql: string;
  };
  for (const { name } of getTableConfig(schema.lancamento).checks) {
    expect(sql).toContain(`CONSTRAINT "${name}" CHECK`);
  }
  db.$client.close();
});

test('as travas novas: uma ligação só, e o sentido certo para cada uma', () => {
  const { $client: db } = abrirBanco(':memory:');
  const agora = AGORA.toISOString();
  db.prepare(
    "INSERT INTO conta_futura (criado_em, descricao, valor_centavos, vencimento) VALUES (?, 'IPVA', 90000, '2027-03-15')",
  ).run(agora);
  db.prepare(
    `INSERT INTO valor_a_receber (criado_em, pessoa, descricao, total_centavos, numero_parcelas,
       valor_parcela_centavos, primeira_parcela_centavos, primeiro_mes)
     VALUES (?, 'João', 'Empréstimo', 60000, 3, 20000, 20000, '2027-01')`,
  ).run(agora);
  const lancar = (colunas: string, valores: string) =>
    db
      .prepare(
        `INSERT INTO lancamento (criado_em, origem, valor_centavos, data, mes_caixa, descricao, conferido,
           forma_pagamento, ligacao_definida_por, ${colunas})
         VALUES (?, 'tela', 100, '2027-01-10', '2027-01', 'x', 1, 'pix', 'pessoa', ${valores})`,
      )
      .run(agora);
  lancar('sentido, conta_futura_id', "'sai', 1");
  lancar('sentido, valor_a_receber_id, numero_parcela', "'entra', 1, 1");
  expect(() => lancar('sentido, conta_futura_id', "'entra', 1")).toThrow('lancamento_conta_futura_sai');
  expect(() => lancar('sentido, valor_a_receber_id, numero_parcela', "'sai', 1, 1")).toThrow(
    'lancamento_a_receber_entra',
  );
  expect(() => lancar('sentido, valor_a_receber_id', "'entra', 1")).toThrow('lancamento_parcela_tem_numero');
  expect(() =>
    lancar('sentido, conta_futura_id, valor_a_receber_id, numero_parcela', "'sai', 1, 1, 1"),
  ).toThrow(/lancamento_(uma_ligacao|a_receber_entra)/);
  expect(() =>
    db
      .prepare(
        "INSERT INTO guardado_inicial (id, criado_em, valor_centavos, mes_inicio) VALUES (2, ?, 0, '2027-01')",
      )
      .run(agora),
  ).toThrow('guardado_inicial_uma_linha');
});
