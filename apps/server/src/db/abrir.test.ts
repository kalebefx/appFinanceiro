import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, expect, test } from 'vitest';
import { abrirBanco } from './abrir';
import { categoria, configuracao, lancamento, operacao } from './schema';

const AGORA = '2026-12-14T12:00:00Z';

const pastas: string[] = [];
function pastaTemporaria(): string {
  const pasta = mkdtempSync(join(tmpdir(), 'appfinanceiro-banco-'));
  pastas.push(pasta);
  return pasta;
}

afterEach(() => {
  for (const pasta of pastas.splice(0)) rmSync(pasta, { recursive: true, force: true });
});

function gastoValido() {
  return {
    criado_em: AGORA,
    origem: 'tela' as const,
    sentido: 'sai' as const,
    valor_centavos: 1990,
    data: '2026-12-14',
    mes_caixa: '2026-12',
    descricao: 'Mercado',
    conferido: 1,
    forma_pagamento: 'pix' as const,
  };
}

test('abre em memória com as 8 categorias', () => {
  const db = abrirBanco(':memory:');

  const codigos = db
    .select({ codigo: categoria.codigo })
    .from(categoria)
    .orderBy(categoria.ordem)
    .all()
    .map((c) => c.codigo);
  expect(codigos).toEqual([
    'alimentacao',
    'transporte',
    'casa',
    'saude',
    'estudos',
    'lazer',
    'compras',
    'outro',
  ]);

  const config = db.select().from(configuracao).all();
  expect(config).toHaveLength(1);
  expect(config[0]).toMatchObject({ id: 1, horario_notificacao: '08:00', tema: 'sistema' });
});

test('recusa valor zero em lançamento', () => {
  const db = abrirBanco(':memory:');
  expect(() =>
    db
      .insert(lancamento)
      .values({ ...gastoValido(), valor_centavos: 0 })
      .run(),
  ).toThrow(/CHECK constraint failed: lancamento_valor/);
});

test('recusa duas ligações no mesmo lançamento', () => {
  const db = abrirBanco(':memory:');
  const sqlite = db.$client;
  const entradaId = sqlite
    .prepare(
      `INSERT INTO entrada (criado_em, nome, tipo, valor_centavos, certeza, recorrente, dia_inicio, dia_fim)
       VALUES (?, 'Salário', 'salario', 300000, 'certa', 1, 5, 10)`,
    )
    .run(AGORA).lastInsertRowid;
  const contaFixaId = sqlite
    .prepare(
      `INSERT INTO conta_fixa (criado_em, nome, tipo, valor_centavos, valor_varia, dia_vencimento)
       VALUES (?, 'Aluguel', 'moradia', 90000, 0, 10)`,
    )
    .run(AGORA).lastInsertRowid;

  expect(() =>
    db
      .insert(lancamento)
      .values({ ...gastoValido(), entrada_id: Number(entradaId), conta_fixa_id: Number(contaFixaId) })
      .run(),
  ).toThrow(/CHECK constraint failed: lancamento_uma_ligacao/);
});

test('recusa chave de comando repetida', () => {
  const db = abrirBanco(':memory:');
  const op = {
    criado_em: AGORA,
    chave_comando: 'chave-1',
    comando: 'lancar_gasto',
    quem: 'pessoa' as const,
    descricao: 'Mercado R$ 19,90',
  };
  db.insert(operacao).values(op).run();
  expect(() => db.insert(operacao).values(op).run()).toThrow(
    /UNIQUE constraint failed: operacao.chave_comando/,
  );
});

test('faz backup antes de migrar um banco que já existe', () => {
  const pasta = pastaTemporaria();
  const caminho = join(pasta, 'app.db');
  const pastaBackups = join(pasta, 'backups');

  // Um banco que já existe, ainda sem nenhuma migração aplicada.
  const antigo = new Database(caminho);
  antigo.exec(
    `CREATE TABLE anotacao (texto TEXT NOT NULL); INSERT INTO anotacao VALUES ('antes de migrar');`,
  );
  antigo.close();

  const db = abrirBanco(caminho, { pastaBackups });
  expect(db.select().from(categoria).all()).toHaveLength(8);
  db.$client.close();

  const copias = readdirSync(pastaBackups);
  expect(copias).toHaveLength(1);
  const copia = new Database(join(pastaBackups, copias[0]!), { readonly: true });
  expect(copia.prepare('SELECT texto FROM anotacao').get()).toEqual({ texto: 'antes de migrar' });
  expect(copia.prepare(`SELECT name FROM sqlite_master WHERE name = 'categoria'`).get()).toBeUndefined();
  copia.close();

  // Abrir de novo, sem migração pendente, não faz outra cópia.
  abrirBanco(caminho, { pastaBackups }).$client.close();
  expect(readdirSync(pastaBackups)).toHaveLength(1);
});

test('migração que falha deixa o banco como estava e mostra o erro', () => {
  const pasta = pastaTemporaria();
  const caminho = join(pasta, 'app.db');

  // Uma tabela com o mesmo nome de uma da migração faz o CREATE TABLE falhar no meio.
  const antigo = new Database(caminho);
  antigo.exec(`CREATE TABLE sessao (texto TEXT NOT NULL); INSERT INTO sessao VALUES ('dado antigo');`);
  antigo.close();

  expect(() => abrirBanco(caminho, { pastaBackups: join(pasta, 'backups') })).toThrow(/sessao/);

  const depois = new Database(caminho, { readonly: true });
  expect(depois.prepare('SELECT texto FROM sessao').get()).toEqual({ texto: 'dado antigo' });
  expect(depois.prepare(`SELECT name FROM sqlite_master WHERE name = 'categoria'`).get()).toBeUndefined();
  depois.close();
});
