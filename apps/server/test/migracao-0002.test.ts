// A migração 0002 reconstrói a tabela lancamento para trocar as travas (CHECK). Estes testes provam que
// um banco da S01 com dados passa por ela sem perder nada, e que o código continua funcionando depois
// (docs/processo.md, bloco 4, item 2: a migração tem de servir também à versão anterior do código).
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { afterEach, expect, test } from 'vitest';
import { criarApp } from '../src/app';
import { abrirBanco } from '../src/db/abrir';
import { cookieDaResposta, gravarSenhaDeTeste, json, pedir, SENHA_DE_TESTE } from './ajuda';

const PASTA_MIGRACOES = join(import.meta.dirname, '../drizzle');
const AGORA = '2026-12-14T12:00:00Z';

const pastas: string[] = [];
function pastaTemporaria(): string {
  const pasta = mkdtempSync(join(tmpdir(), 'appfinanceiro-migracao-'));
  pastas.push(pasta);
  return pasta;
}

afterEach(() => {
  for (const pasta of pastas.splice(0)) rmSync(pasta, { recursive: true, force: true });
});

// As tabelas da S01 (migrações 0000 e 0001).
const TABELAS_DA_S01 = [
  'entrada',
  'excecao_mes',
  'conta_fixa',
  'conta_fixa_status',
  'categoria',
  'ajuste_sobra',
  'lancamento',
  'operacao',
  'operacao_item',
  'configuracao',
  'sessao',
  'aparelho_conhecido',
  'execucao',
];

// As colunas que a 0002 (e, depois dela, a 0003) acrescenta na lancamento, todas vazias nos lançamentos da S01.
// O abrirBanco roda todas as migrações pendentes, então o banco da S01 chega até a última.
const COLUNAS_NOVAS_DO_LANCAMENTO = {
  lancamento_bruto_id: null,
  conta_banco_id: null,
  compra_parcelada_id: null,
  numero_parcela: null,
  fatura_cartao_id: null,
  fatura_mes: null,
  divida_id: null,
  desejo_id: null,
};

/** Um banco só com as migrações da S01 (0000 e 0001), como está hoje no servidor de Kalebe. */
function bancoDaS01(pasta: string): string {
  const pastaS01 = join(pasta, 'drizzle-s01');
  mkdirSync(join(pastaS01, 'meta'), { recursive: true });
  const diario = JSON.parse(readFileSync(join(PASTA_MIGRACOES, 'meta', '_journal.json'), 'utf8')) as {
    entries: { idx: number; tag: string }[];
  };
  const daS01 = diario.entries.filter((e) => e.idx <= 1);
  expect(daS01.map((e) => e.tag)).toEqual(['0000_tabelas_da_s01', '0001_chave_e_aparelho']);
  writeFileSync(join(pastaS01, 'meta', '_journal.json'), JSON.stringify({ ...diario, entries: daS01 }));
  for (const { tag } of daS01)
    copyFileSync(join(PASTA_MIGRACOES, `${tag}.sql`), join(pastaS01, `${tag}.sql`));

  const caminho = join(pasta, 'app.db');
  const sqlite = new Database(caminho);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  migrate(drizzle(sqlite), { migrationsFolder: pastaS01 });
  semearComoNaS01(sqlite);
  sqlite.close();
  return caminho;
}

/** Os dados que a S01 grava: cadastros, baixas, gasto à mão, um juntado, um tirado da conta e o registro do Desfazer. */
function semearComoNaS01(sqlite: Database.Database): void {
  const inserir = (sql: string, ...valores: unknown[]) =>
    Number(sqlite.prepare(sql).run(AGORA, ...valores).lastInsertRowid);

  const salario = inserir(
    `INSERT INTO entrada (criado_em, nome, tipo, valor_centavos, certeza, recorrente, dia_inicio, dia_fim, documento)
     VALUES (?, 'Salário', 'salario', 300000, 'certa', 1, 1, 5, '12345678000199')`,
  );
  inserir(
    `INSERT INTO excecao_mes (criado_em, entrada_id, mes, tipo, data_nova) VALUES (?, ?, '2027-01', 'data_nova', '2027-01-15')`,
    salario,
  );
  const aluguel = inserir(
    `INSERT INTO conta_fixa (criado_em, nome, tipo, valor_centavos, valor_varia, dia_vencimento, nome_extrato)
     VALUES (?, 'Aluguel', 'moradia', 90000, 0, 10, 'IMOBILIARIA')`,
  );
  inserir(
    `INSERT INTO conta_fixa_status (criado_em, conta_fixa_id, status, desde_mes) VALUES (?, ?, 'ativa', '2026-12')`,
    aluguel,
  );
  const lanche = inserir(
    `INSERT INTO categoria (criado_em, nome, tipo, ordem) VALUES (?, 'Lanche', 'gasto', 8)`,
  );
  inserir(
    `INSERT INTO ajuste_sobra (criado_em, desde_mes, dia_a_dia_centavos) VALUES (?, '2026-12', 120000)`,
  );

  // O salário recebido e o aluguel pago (baixas, RF03), um gasto à mão e um gasto do chat.
  inserir(
    `INSERT INTO lancamento (criado_em, origem, sentido, valor_centavos, data, mes_caixa, descricao, conferido,
       entrada_id, ligacao_definida_por)
     VALUES (?, 'tela', 'entra', 300000, '2026-12-02', '2026-12', 'Salário', 1, ?, 'pessoa')`,
    salario,
  );
  inserir(
    `INSERT INTO lancamento (criado_em, origem, sentido, valor_centavos, data, mes_caixa, descricao, conferido,
       forma_pagamento, conta_fixa_id, ligacao_definida_por)
     VALUES (?, 'tela', 'sai', 90000, '2026-12-09', '2026-12', 'Aluguel', 1, 'pix', ?, 'pessoa')`,
    aluguel,
  );
  const mercado = inserir(
    `INSERT INTO lancamento (criado_em, origem, sentido, valor_centavos, data, mes_caixa, descricao, conferido,
       forma_pagamento, categoria_id, categoria_definida_por)
     VALUES (?, 'tela', 'sai', 4000, '2026-12-14', '2026-12', 'Lanche', 1, 'dinheiro', ?, 'pessoa')`,
    lanche,
  );
  // Um repetido juntado no outro: a ligação da tabela com ela mesma tem de sobreviver à reconstrução.
  inserir(
    `INSERT INTO lancamento (criado_em, origem, sentido, valor_centavos, data, mes_caixa, descricao, conferido,
       forma_pagamento, estado, juntado_com_id, estado_definido_por)
     VALUES (?, 'chat', 'sai', 4000, '2026-12-14', '2026-12', 'Lanche', 1, 'pix', 'juntado', ?, 'pessoa')`,
    mercado,
  );
  inserir(
    `INSERT INTO lancamento (criado_em, origem, sentido, valor_centavos, data, mes_caixa, descricao, conferido,
       forma_pagamento, estado, motivo_fora, estado_definido_por)
     VALUES (?, 'tela', 'sai', 50000, '2026-12-05', '2026-12', 'Emprestei', 1, 'pix', 'fora_da_conta', 'pessoa', 'pessoa')`,
  );

  // O registro de operações de um gasto lançado na S01 (para o Desfazer depois da migração).
  const op = inserir(
    `INSERT INTO operacao (criado_em, chave_comando, comando, quem, descricao, resposta_json)
     VALUES (?, 'chave-s01', 'lancar_gasto', 'pessoa', 'Lanche R$ 40', '{}')`,
  );
  const linhaMercado = sqlite.prepare('SELECT * FROM lancamento WHERE id = ?').get(mercado);
  inserir(
    `INSERT INTO operacao_item (criado_em, operacao_id, tabela, registro_id, versao, antes_json, depois_json)
     VALUES (?, ?, 'lancamento', ?, 1, NULL, ?)`,
    op,
    mercado,
    JSON.stringify(linhaMercado),
  );

  inserir(
    `INSERT INTO execucao (criado_em, rotina, gatilho, inicio_em, fim_em, resultado, novos)
     VALUES (?, 'backup', 'agenda', ?, ?, 'ok', 1)`,
    AGORA,
    AGORA,
  );
}

type Linhas = Record<string, unknown>[];

function lerTudo(sqlite: Database.Database): Record<string, Linhas> {
  return Object.fromEntries(
    TABELAS_DA_S01.map((t) => [t, sqlite.prepare(`SELECT * FROM "${t}" ORDER BY id`).all() as Linhas]),
  );
}

function abrirSoParaLer(caminho: string): Database.Database {
  return new Database(caminho, { readonly: true });
}

test('migração 0002 sobre um banco da S01 com dados não perde nada', () => {
  const pasta = pastaTemporaria();
  const caminho = bancoDaS01(pasta);

  const leitura = abrirSoParaLer(caminho);
  const antes = lerTudo(leitura);
  leitura.close();
  expect(antes['lancamento']).toHaveLength(5);

  const db = abrirBanco(caminho, { pastaBackups: join(pasta, 'backups') });
  const depois = lerTudo(db.$client);

  // Toda tabela da S01 com as mesmas linhas; a lancamento só ganha as colunas novas, vazias.
  for (const tabela of TABELAS_DA_S01) {
    if (tabela === 'lancamento') continue;
    expect(depois[tabela], tabela).toEqual(antes[tabela]);
  }
  expect(depois['lancamento']).toEqual(
    antes['lancamento']!.map((l) => ({ ...l, ...COLUNAS_NOVAS_DO_LANCAMENTO })),
  );

  // Nenhuma ligação quebrada, e os índices da lancamento estão lá.
  expect(db.$client.pragma('foreign_key_check')).toEqual([]);
  expect(db.$client.pragma('foreign_keys', { simple: true })).toBe(1);
  const indices = (
    db.$client.prepare(`SELECT name FROM pragma_index_list('lancamento')`).all() as { name: string }[]
  )
    .map((i) => i.name)
    .sort();
  expect(indices).toEqual(
    [
      'lancamento_cartao_mes',
      'lancamento_conferido',
      'lancamento_lancamento_bruto_id_unique',
      'lancamento_mes_estado',
    ].sort(),
  );

  // As tabelas novas existem e nascem vazias.
  for (const nova of [
    'cartao',
    'compra_parcelada',
    'conexao_pluggy',
    'conta_banco',
    'lancamento_bruto',
    'pergunta',
    'regra_aprendida',
    'uso_ia',
  ]) {
    expect(db.$client.prepare(`SELECT count(*) AS n FROM "${nova}"`).get(), nova).toEqual({ n: 0 });
  }
  db.$client.close();
});

test('migração 0002 recusa um banco com ligação quebrada e o deixa como estava', () => {
  const pasta = pastaTemporaria();
  const caminho = bancoDaS01(pasta);

  // Um gasto que aponta para uma categoria que não existe (só entra com as chaves estrangeiras desligadas).
  const sqlite = new Database(caminho);
  sqlite.pragma('foreign_keys = OFF');
  sqlite
    .prepare(
      `INSERT INTO lancamento (criado_em, origem, sentido, valor_centavos, data, mes_caixa, descricao, conferido,
         forma_pagamento, categoria_id, categoria_definida_por)
       VALUES (?, 'tela', 'sai', 100, '2026-12-14', '2026-12', 'Órfão', 1, 'pix', 999, 'pessoa')`,
    )
    .run(AGORA);
  sqlite.close();

  expect(() => abrirBanco(caminho, { pastaBackups: join(pasta, 'backups') })).toThrow(/ligação quebrada/);

  const depois = abrirSoParaLer(caminho);
  expect(depois.prepare(`SELECT name FROM sqlite_master WHERE name = 'cartao'`).get()).toBeUndefined();
  expect(depois.prepare('SELECT count(*) AS n FROM lancamento').get()).toEqual({ n: 6 });
  depois.close();
});

test('o código da S01 continua gravando lançamento à mão depois da 0002', async () => {
  const pasta = pastaTemporaria();
  const caminho = bancoDaS01(pasta);

  const db = abrirBanco(caminho, { pastaBackups: join(pasta, 'backups') });
  await gravarSenhaDeTeste(db);
  const app = criarApp(db, { agora: () => new Date('2026-12-14T15:00:00.000Z') });
  const login = await pedir(app, 'POST', '/api/v1/sessao', {
    corpo: { senha: SENHA_DE_TESTE, aparelho: 'teste' },
  });
  expect(login.status).toBe(204);
  const cookie = cookieDaResposta(login);
  let n = 0;
  const mudar = (metodo: string, caminhoApi: string, corpo?: unknown) =>
    pedir(app, metodo, caminhoApi, {
      cookie,
      chave: `chave-depois-${++n}`,
      ...(corpo !== undefined ? { corpo } : {}),
    });

  // Gasto à mão, baixa da conta fixa e o Desfazer de uma operação gravada antes da migração.
  const gasto = await mudar('POST', '/api/v1/lancamentos', {
    sentido: 'sai',
    valor_centavos: 2500,
    data: '2026-12-14',
    descricao: 'Padaria',
    categoria_id: null,
    forma_pagamento: 'debito',
  });
  expect(gasto.status).toBe(201);
  expect((await json<{ item: Record<string, unknown> }>(gasto)).item).toMatchObject({
    origem: 'tela',
    valor_centavos: 2500,
    mes_caixa: '2026-12',
    lancamento_bruto_id: null,
  });

  const aluguel = db.$client.prepare(`SELECT id FROM conta_fixa WHERE nome = 'Aluguel'`).get() as {
    id: number;
  };
  const baixa = await mudar('POST', '/api/v1/baixas', { tipo: 'conta_fixa', id: aluguel.id, mes: '2027-01' });
  expect(baixa.status).toBe(201);

  const opDaS01 = db.$client.prepare(`SELECT id FROM operacao WHERE chave_comando = 'chave-s01'`).get() as {
    id: number;
  };
  // O gasto da S01 tem um juntado apontando para ele: o Desfazer avisa que está em uso, sem quebrar nada.
  const desfazer = await mudar('POST', `/api/v1/operacoes/${opDaS01.id}/desfazer`);
  expect(desfazer.status).toBe(409);

  const mes = await pedir(app, 'GET', '/api/v1/meses/2026-12', { cookie });
  expect(mes.status).toBe(200);
  db.$client.close();
});

test('Desfazer de um lançamento apagado na S01 o devolve depois da 0002', async () => {
  const pasta = pastaTemporaria();
  const caminho = bancoDaS01(pasta);

  // Na S01: a pessoa apagou o gasto "Emprestei"; o registro guarda como ele era, sem as colunas novas.
  const sqlite = new Database(caminho);
  const linha = sqlite.prepare(`SELECT * FROM lancamento WHERE descricao = 'Emprestei'`).get() as {
    id: number;
  };
  const op = Number(
    sqlite
      .prepare(
        `INSERT INTO operacao (criado_em, chave_comando, comando, quem, descricao, resposta_json)
         VALUES (?, 'chave-apagar', 'excluir_lancamento', 'pessoa', 'Apagou Emprestei', '{}')`,
      )
      .run(AGORA).lastInsertRowid,
  );
  sqlite
    .prepare(
      `INSERT INTO operacao_item (criado_em, operacao_id, tabela, registro_id, versao, antes_json, depois_json)
       VALUES (?, ?, 'lancamento', ?, 1, ?, NULL)`,
    )
    .run(AGORA, op, linha.id, JSON.stringify(linha));
  sqlite.prepare('DELETE FROM lancamento WHERE id = ?').run(linha.id);
  sqlite.close();

  const db = abrirBanco(caminho, { pastaBackups: join(pasta, 'backups') });
  await gravarSenhaDeTeste(db);
  const app = criarApp(db);
  const login = await pedir(app, 'POST', '/api/v1/sessao', {
    corpo: { senha: SENHA_DE_TESTE, aparelho: 'teste' },
  });
  const cookie = cookieDaResposta(login);

  const desfazer = await pedir(app, 'POST', `/api/v1/operacoes/${op}/desfazer`, {
    cookie,
    chave: 'chave-desfazer',
  });
  expect(desfazer.status).toBe(200);
  expect(db.$client.prepare('SELECT * FROM lancamento WHERE id = ?').get(linha.id)).toEqual({
    ...linha,
    ...COLUNAS_NOVAS_DO_LANCAMENTO,
  });
  db.$client.close();
});
