// A migração 0003 reconstrói a lancamento, a operacao e a execucao para trocar as travas (CHECK) e a chave
// estrangeira da operacao.mensagem_id. Estes testes provam que um banco da S02 com dados passa por ela sem
// perder nada, que as travas e os índices continuam lá, e que o código da S02 continua funcionando depois
// (plano da S03, Restrições globais: migração que funciona com a versão anterior).
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { getTableConfig, type SQLiteTable } from 'drizzle-orm/sqlite-core';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { afterEach, expect, test } from 'vitest';
import { criarApp } from '../src/app';
import { abrirBanco } from '../src/db/abrir';
import * as schema from '../src/db/schema';
import { abrirSessaoDeTeste, json, pedir } from './ajuda';

const PASTA_MIGRACOES = join(import.meta.dirname, '../drizzle');
const AGORA = '2026-12-17T12:00:00Z';

const pastas: string[] = [];
function pastaTemporaria(): string {
  const pasta = mkdtempSync(join(tmpdir(), 'appfinanceiro-migracao-'));
  pastas.push(pasta);
  return pasta;
}

afterEach(() => {
  for (const pasta of pastas.splice(0)) rmSync(pasta, { recursive: true, force: true });
});

// As colunas que a 0003 e a 0005 acrescentam nas tabelas que já existiam, todas vazias nas linhas da S02.
const COLUNAS_NOVAS: Record<string, Record<string, null>> = {
  lancamento: { divida_id: null, desejo_id: null, conta_futura_id: null, valor_a_receber_id: null },
  compra_parcelada: { desejo_id: null },
};

// As tabelas reconstruídas, com os índices que cada uma tem de ter depois.
const RECONSTRUIDAS: Record<string, { tabela: SQLiteTable; indices: string[] }> = {
  lancamento: {
    tabela: schema.lancamento,
    indices: [
      'lancamento_cartao_mes',
      'lancamento_conferido',
      'lancamento_lancamento_bruto_id_unique',
      'lancamento_mes_estado',
    ],
  },
  operacao: {
    tabela: schema.operacao,
    // Os dois UNIQUE da operacao entram como índice com nome, recriados depois da reconstrução.
    indices: ['operacao_chave_comando_unique', 'operacao_desfaz_operacao_id_unique'],
  },
  execucao: { tabela: schema.execucao, indices: ['execucao_uma_rodando'] },
};

/** Um banco só com as migrações da S02 (0000 a 0002), como está hoje no servidor de Kalebe. */
function bancoDaS02(pasta: string): string {
  const pastaS02 = join(pasta, 'drizzle-s02');
  mkdirSync(join(pastaS02, 'meta'), { recursive: true });
  const diario = JSON.parse(readFileSync(join(PASTA_MIGRACOES, 'meta', '_journal.json'), 'utf8')) as {
    entries: { idx: number; tag: string }[];
  };
  const daS02 = diario.entries.filter((e) => e.idx <= 2);
  expect(daS02.map((e) => e.tag)).toEqual([
    '0000_tabelas_da_s01',
    '0001_chave_e_aparelho',
    '0002_banco_e_cartao',
  ]);
  writeFileSync(join(pastaS02, 'meta', '_journal.json'), JSON.stringify({ ...diario, entries: daS02 }));
  for (const { tag } of daS02)
    copyFileSync(join(PASTA_MIGRACOES, `${tag}.sql`), join(pastaS02, `${tag}.sql`));

  const caminho = join(pasta, 'app.db');
  const sqlite = new Database(caminho);
  sqlite.pragma('journal_mode = WAL');
  // Como o abrirBanco: chaves desligadas durante a 0002, que reconstrói a lancamento.
  sqlite.pragma('foreign_keys = OFF');
  migrate(drizzle(sqlite), { migrationsFolder: pastaS02 });
  sqlite.pragma('foreign_keys = ON');
  semearComoNaS02(sqlite);
  sqlite.close();
  return caminho;
}

/** Os dados que a S02 grava: banco, cartão, parcelas, fatura, juntado, perguntas, execuções e o Desfazer. */
function semearComoNaS02(sqlite: Database.Database): void {
  const inserir = (sql: string, ...valores: unknown[]) =>
    Number(sqlite.prepare(sql).run(AGORA, ...valores).lastInsertRowid);

  const salario = inserir(
    `INSERT INTO entrada (criado_em, nome, tipo, valor_centavos, certeza, recorrente, dia_inicio, dia_fim)
     VALUES (?, 'Salário', 'salario', 300000, 'certa', 1, 1, 5)`,
  );
  const aluguel = inserir(
    `INSERT INTO conta_fixa (criado_em, nome, tipo, valor_centavos, valor_varia, dia_vencimento)
     VALUES (?, 'Aluguel', 'moradia', 90000, 0, 10)`,
  );
  const lanche = inserir(
    `INSERT INTO categoria (criado_em, nome, tipo, ordem) VALUES (?, 'Lanche', 'gasto', 8)`,
  );

  const conexao = inserir(
    `INSERT INTO conexao_pluggy (criado_em, item_id_pluggy, banco_nome, status_pluggy, data_inicio)
     VALUES (?, 'item-1', 'Banco de teste', 'UPDATED', '2026-12-01')`,
  );
  const conta = inserir(
    `INSERT INTO conta_banco (criado_em, conexao_id, conta_id_pluggy, tipo, nome) VALUES (?, ?, 'conta-1', 'conta', 'Conta')`,
    conexao,
  );
  const busca = inserir(
    `INSERT INTO execucao (criado_em, rotina, gatilho, inicio_em, fim_em, resultado, novos)
     VALUES (?, 'busca', 'agenda', ?, ?, 'ok', 2)`,
    AGORA,
    AGORA,
  );
  inserir(
    `INSERT INTO execucao (criado_em, rotina, gatilho, inicio_em, fim_em, resultado, erro)
     VALUES (?, 'backup', 'agenda', ?, ?, 'falhou', 'O servidor parou no meio da cópia.')`,
    AGORA,
    AGORA,
  );
  // Uma rotina rodando agora: o índice "uma rodando por rotina" tem de continuar valendo.
  inserir(
    `INSERT INTO execucao (criado_em, rotina, gatilho, inicio_em, resultado) VALUES (?, 'revisao', 'agenda', ?, 'rodando')`,
    AGORA,
  );
  const bruto = (transacao: string, valor: number) =>
    inserir(
      `INSERT INTO lancamento_bruto (criado_em, conta_banco_id, execucao_id, transacao_id_pluggy, data_hora_pluggy,
         valor_centavos, descricao, pendente, dados_json, visto_por_ultimo_em)
       VALUES (?, ?, ?, ?, '2026-12-14T15:00:00Z', ?, 'DESCRICAO', 0, '{}', ?)`,
      conta,
      busca,
      transacao,
      valor,
      AGORA,
    );
  const cartao = inserir(
    `INSERT INTO cartao (criado_em, apelido, dia_fechamento, dia_vencimento) VALUES (?, 'Roxinho', 25, 5)`,
  );
  const fone = inserir(
    `INSERT INTO compra_parcelada (criado_em, descricao, cartao_id, numero_parcelas, valor_parcela_centavos,
       primeira_parcela_centavos, primeiro_mes)
     VALUES (?, 'Fone', ?, 3, 3333, 3334, '2027-01')`,
    cartao,
  );

  const lancar = (colunas: string, valores: string, ...args: unknown[]) =>
    inserir(
      `INSERT INTO lancamento (criado_em, valor_centavos, data, mes_caixa, descricao, ${colunas})
       VALUES (?, 4000, '2026-12-14', '2026-12', 'Lançamento', ${valores})`,
      ...args,
    );
  lancar(
    'origem, sentido, conferido, entrada_id, ligacao_definida_por',
    `'tela', 'entra', 1, ?, 'pessoa'`,
    salario,
  );
  lancar(
    'origem, sentido, conferido, forma_pagamento, conta_fixa_id, ligacao_definida_por',
    `'tela', 'sai', 1, 'pix', ?, 'pessoa'`,
    aluguel,
  );
  const doBanco = lancar(
    `origem, sentido, conferido, forma_pagamento, categoria_id, categoria_definida_por, lancamento_bruto_id,
       conta_banco_id`,
    `'banco', 'sai', 0, 'outro', ?, 'regra', ?, ?`,
    lanche,
    bruto('transacao-1', -4000),
    conta,
  );
  // Um à mão juntado no do banco: a ligação da tabela com ela mesma tem de sobreviver à reconstrução.
  lancar(
    'origem, sentido, conferido, forma_pagamento, estado, juntado_com_id, estado_definido_por',
    `'chat', 'sai', 1, 'pix', 'juntado', ?, 'regra'`,
    doBanco,
  );
  lancar(
    'origem, sentido, conferido, forma_pagamento, cartao_id, compra_parcelada_id, numero_parcela, ligacao_definida_por',
    `'tela', 'sai', 1, 'cartao', ?, ?, 1, 'pessoa'`,
    cartao,
    fone,
  );
  lancar(
    `origem, sentido, conferido, forma_pagamento, estado, motivo_fora, fatura_cartao_id, fatura_mes,
       ligacao_definida_por, estado_definido_por, lancamento_bruto_id, conta_banco_id`,
    `'banco', 'sai', 0, 'outro', 'fora_da_conta', 'fatura', ?, '2026-12', 'regra', 'regra', ?, ?`,
    cartao,
    bruto('transacao-2', -10000),
    conta,
  );

  inserir(
    `INSERT INTO pergunta (criado_em, tipo, texto, opcoes_json, chave, lancamento_id, criada_por)
     VALUES (?, 'categoria', 'Que gasto foi esse?', '["Lanche","Outro"]', 'categoria:1', ?, 'ia')`,
    doBanco,
  );
  inserir(
    `INSERT INTO regra_aprendida (criado_em, tipo_chave, chave, categoria_id) VALUES (?, 'descricao', 'PADARIA', ?)`,
    lanche,
  );
  inserir(
    `INSERT INTO uso_ia (criado_em, dia, modelo, pedidos, tokens_entrada, tokens_saida)
     VALUES (?, '2026-12-17', 'modelo-de-teste', 3, 900, 120)`,
  );
  inserir(
    `INSERT INTO sessao (criado_em, token_hash, ultimo_uso_em, expira_em) VALUES (?, 'hash-1', ?, '2027-01-17T12:00:00Z')`,
    AGORA,
  );

  // O registro de operações: uma compra parcelada criada e o Desfazer dela já desfeito (desfaz_operacao_id).
  const criou = inserir(
    `INSERT INTO operacao (criado_em, chave_comando, comando, quem, descricao, resposta_json, pedido_hash)
     VALUES (?, 'chave-s02-1', 'criar_compra_parcelada', 'pessoa', 'Fone 3x', '{}', 'hash')`,
  );
  inserir(
    `INSERT INTO operacao_item (criado_em, operacao_id, tabela, registro_id, versao, antes_json, depois_json)
     VALUES (?, ?, 'compra_parcelada', ?, 1, NULL, ?)`,
    criou,
    fone,
    JSON.stringify(sqlite.prepare('SELECT * FROM compra_parcelada WHERE id = ?').get(fone)),
  );
  inserir(
    `INSERT INTO operacao (criado_em, chave_comando, comando, quem, descricao, resposta_json, desfaz_operacao_id)
     VALUES (?, 'chave-s02-2', 'desfazer', 'pessoa', 'Desfez Fone 3x', '{}', ?)`,
    criou,
  );
}

type Linhas = Record<string, unknown>[];

function nomesDasTabelas(sqlite: Database.Database): string[] {
  return (
    sqlite
      .prepare(
        `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\'
           AND name <> '__drizzle_migrations' ORDER BY name`,
      )
      .all() as { name: string }[]
  ).map((t) => t.name);
}

function lerTudo(sqlite: Database.Database, tabelas: string[]): Record<string, Linhas> {
  return Object.fromEntries(
    tabelas.map((t) => [t, sqlite.prepare(`SELECT * FROM "${t}" ORDER BY id`).all() as Linhas]),
  );
}

function abrirSoParaLer(caminho: string): Database.Database {
  return new Database(caminho, { readonly: true });
}

test('um banco da S02 com dados passa pela 0003 sem perder nada', () => {
  const pasta = pastaTemporaria();
  const caminho = bancoDaS02(pasta);

  const leitura = abrirSoParaLer(caminho);
  const tabelasDaS02 = nomesDasTabelas(leitura);
  const antes = lerTudo(leitura, tabelasDaS02);
  leitura.close();
  expect(antes['lancamento']).toHaveLength(6);
  expect(antes['operacao']).toHaveLength(2);
  expect(antes['execucao']).toHaveLength(3);

  const db = abrirBanco(caminho, { pastaBackups: join(pasta, 'backups') });
  const depois = lerTudo(db.$client, tabelasDaS02);

  // Toda tabela da S02 com as mesmas linhas, na mesma ordem; as que ganham coluna, com ela vazia.
  for (const tabela of tabelasDaS02) {
    const novas = COLUNAS_NOVAS[tabela] ?? {};
    expect(depois[tabela], tabela).toEqual(antes[tabela]!.map((l) => ({ ...l, ...novas })));
  }

  // Nenhuma ligação quebrada, e as chaves estrangeiras ligadas de novo.
  expect(db.$client.pragma('foreign_key_check')).toEqual([]);
  expect(db.$client.pragma('foreign_keys', { simple: true })).toBe(1);

  // As tabelas novas existem e nascem vazias.
  const novasTabelas = ['desejo', 'divida', 'mensagem'];
  const deJaneiro = ['conta_futura', 'guardado_inicial', 'reserva_guardado', 'valor_a_receber'];
  expect(nomesDasTabelas(db.$client)).toEqual([...tabelasDaS02, ...novasTabelas, ...deJaneiro].sort());
  for (const nova of novasTabelas) {
    expect(db.$client.prepare(`SELECT count(*) AS n FROM "${nova}"`).get(), nova).toEqual({ n: 0 });
  }
  db.$client.close();
});

test('os índices e as travas das tabelas reconstruídas continuam lá', () => {
  const pasta = pastaTemporaria();
  const db = abrirBanco(bancoDaS02(pasta), { pastaBackups: join(pasta, 'backups') });

  for (const [nome, { tabela, indices }] of Object.entries(RECONSTRUIDAS)) {
    const achados = (
      db.$client.prepare(`SELECT name FROM pragma_index_list(?)`).all(nome) as { name: string }[]
    )
      .map((i) => i.name)
      .sort();
    expect(achados, nome).toEqual([...indices].sort());

    // Toda trava do schema está escrita no CREATE TABLE, com o mesmo nome.
    const { sql } = db.$client.prepare(`SELECT sql FROM sqlite_master WHERE name = ?`).get(nome) as {
      sql: string;
    };
    for (const { name } of getTableConfig(tabela).checks) {
      expect(sql, `${nome}: ${name}`).toContain(`CONSTRAINT "${name}" CHECK`);
    }
  }

  // A compra_parcelada não foi reconstruída: o desejo_id único entra por índice.
  const indicesDaCompra = (
    db.$client.prepare(`SELECT name FROM pragma_index_list('compra_parcelada')`).all() as { name: string }[]
  ).map((i) => i.name);
  expect(indicesDaCompra).toEqual(['compra_parcelada_desejo_id_unique']);

  // A trava "uma rodando por rotina" continua valendo para a revisão que já estava rodando.
  expect(() =>
    db.$client
      .prepare(
        `INSERT INTO execucao (criado_em, rotina, gatilho, inicio_em, resultado) VALUES (?, 'revisao', 'pessoa', ?, 'rodando')`,
      )
      .run(AGORA, AGORA),
  ).toThrow(/UNIQUE constraint failed: execucao.rotina/);
  db.$client.close();
});

test('o código da S02 continua gravando e desfazendo depois da 0003', async () => {
  const pasta = pastaTemporaria();
  const caminho = bancoDaS02(pasta);

  const db = abrirBanco(caminho, { pastaBackups: join(pasta, 'backups') });
  const app = criarApp(db, { agora: () => new Date('2026-12-17T15:00:00.000Z') });
  const cookie = abrirSessaoDeTeste(db, new Date('2026-12-17T15:00:00.000Z'));
  let n = 0;
  const mudar = (metodo: string, caminhoApi: string, corpo?: unknown) =>
    pedir(app, metodo, caminhoApi, {
      cookie,
      chave: `chave-depois-${++n}`,
      ...(corpo !== undefined ? { corpo } : {}),
    });

  const gasto = await mudar('POST', '/api/v1/lancamentos', {
    sentido: 'sai',
    valor_centavos: 2500,
    data: '2026-12-17',
    descricao: 'Padaria',
    categoria_id: null,
    forma_pagamento: 'debito',
  });
  expect(gasto.status).toBe(201);
  const { item, operacao_id } = await json<{ item: Record<string, unknown>; operacao_id: number }>(gasto);
  expect(item).toMatchObject({ origem: 'tela', valor_centavos: 2500, divida_id: null, desejo_id: null });

  const desfazer = await mudar('POST', `/api/v1/operacoes/${operacao_id}/desfazer`);
  expect(desfazer.status).toBe(200);
  expect(db.$client.prepare('SELECT count(*) AS n FROM lancamento WHERE id = ?').get(item['id'])).toEqual({
    n: 0,
  });

  const mes = await pedir(app, 'GET', '/api/v1/meses/2026-12', { cookie });
  expect(mes.status).toBe(200);
  db.$client.close();
});
