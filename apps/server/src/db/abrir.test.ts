import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, expect, test } from 'vitest';
import { abrirBanco } from './abrir';
import { categoria, configuracao, execucao, lancamento, operacao } from './schema';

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

// ---- Tabelas e travas da S02 (modelo de dados, blocos 3, 5 e 6) ----

/** Um banco com uma conexão, uma conta, um cartão, uma compra parcelada e um bruto, para as travas da S02. */
function bancoComBanco() {
  const db = abrirBanco(':memory:');
  const sqlite = db.$client;
  const inserir = (sql: string, ...valores: unknown[]) =>
    Number(sqlite.prepare(sql).run(AGORA, ...valores).lastInsertRowid);

  const conexao = inserir(
    `INSERT INTO conexao_pluggy (criado_em, item_id_pluggy, banco_nome, status_pluggy, data_inicio)
     VALUES (?, 'item-1', 'Inter', 'UPDATED', '2026-12-01')`,
  );
  const conta = inserir(
    `INSERT INTO conta_banco (criado_em, conexao_id, conta_id_pluggy, tipo, nome) VALUES (?, ?, 'conta-1', 'conta', 'Conta')`,
    conexao,
  );
  const execucao = inserir(
    `INSERT INTO execucao (criado_em, rotina, gatilho, inicio_em, fim_em, resultado, novos)
     VALUES (?, 'busca', 'agenda', ?, ?, 'ok', 1)`,
    AGORA,
    AGORA,
  );
  const novoBruto = (transacao: string) =>
    inserir(
      `INSERT INTO lancamento_bruto (criado_em, conta_banco_id, execucao_id, transacao_id_pluggy, data_hora_pluggy,
         valor_centavos, descricao, pendente, dados_json, visto_por_ultimo_em)
       VALUES (?, ?, ?, ?, '2026-12-14T15:00:00Z', -1990, 'MERCADO', 0, '{}', ?)`,
      conta,
      execucao,
      transacao,
      AGORA,
    );
  const cartao = inserir(
    `INSERT INTO cartao (criado_em, apelido, dia_fechamento, dia_vencimento) VALUES (?, 'Roxinho', 25, 5)`,
  );
  const compra = inserir(
    `INSERT INTO compra_parcelada (criado_em, descricao, cartao_id, numero_parcelas, valor_parcela_centavos,
       primeira_parcela_centavos, primeiro_mes)
     VALUES (?, 'Fone', ?, 3, 3333, 3334, '2027-02')`,
    cartao,
  );
  const contaFixa = inserir(
    `INSERT INTO conta_fixa (criado_em, nome, tipo, valor_centavos, valor_varia, dia_vencimento)
     VALUES (?, 'Aluguel', 'moradia', 90000, 0, 10)`,
  );
  return { db, conta, cartao, compra, contaFixa, novoBruto, bruto: novoBruto('transacao-1') };
}

test('recusa duas ligações: parcela e conta fixa no mesmo lançamento', () => {
  const { db, compra, contaFixa } = bancoComBanco();
  expect(() =>
    db
      .insert(lancamento)
      .values({
        ...gastoValido(),
        compra_parcelada_id: compra,
        numero_parcela: 1,
        conta_fixa_id: contaFixa,
        ligacao_definida_por: 'pessoa',
      })
      .run(),
  ).toThrow(/CHECK constraint failed: lancamento_uma_ligacao/);
});

test('aceita a parcela 2 de uma compra parcelada, na saída', () => {
  const { db, compra } = bancoComBanco();
  const parcela = {
    ...gastoValido(),
    compra_parcelada_id: compra,
    numero_parcela: 2,
    ligacao_definida_por: 'pessoa' as const,
  };
  expect(() => db.insert(lancamento).values(parcela).run()).not.toThrow();
  expect(() =>
    db
      .insert(lancamento)
      .values({ ...parcela, sentido: 'entra' })
      .run(),
  ).toThrow(/CHECK constraint failed: lancamento_parcela_sai/);
});

test('recusa numero_parcela sem compra parcelada', () => {
  const { db, compra } = bancoComBanco();
  expect(() =>
    db
      .insert(lancamento)
      .values({ ...gastoValido(), numero_parcela: 2 })
      .run(),
  ).toThrow(/CHECK constraint failed: lancamento_parcela_tem_numero/);
  expect(() =>
    db
      .insert(lancamento)
      .values({ ...gastoValido(), compra_parcelada_id: compra, ligacao_definida_por: 'pessoa' })
      .run(),
  ).toThrow(/CHECK constraint failed: lancamento_parcela_tem_numero/);
});

test('recusa ligação de parcela sem dizer quem ligou', () => {
  const { db, compra } = bancoComBanco();
  expect(() =>
    db
      .insert(lancamento)
      .values({ ...gastoValido(), compra_parcelada_id: compra, numero_parcela: 1 })
      .run(),
  ).toThrow(/CHECK constraint failed: lancamento_ligacao_definida/);
});

test('recusa lançamento do banco sem bruto, e da tela com bruto', () => {
  const { db, bruto } = bancoComBanco();
  expect(() =>
    db
      .insert(lancamento)
      .values({ ...gastoValido(), origem: 'banco', conferido: 0 })
      .run(),
  ).toThrow(/CHECK constraint failed: lancamento_banco_tem_bruto/);
  expect(() =>
    db
      .insert(lancamento)
      .values({ ...gastoValido(), lancamento_bruto_id: bruto })
      .run(),
  ).toThrow(/CHECK constraint failed: lancamento_banco_tem_bruto/);
});

test('recusa dois lançamentos para o mesmo bruto', () => {
  const { db, bruto, conta } = bancoComBanco();
  const doBanco = {
    ...gastoValido(),
    origem: 'banco' as const,
    conferido: 0,
    forma_pagamento: 'outro' as const,
    lancamento_bruto_id: bruto,
    conta_banco_id: conta,
  };
  db.insert(lancamento).values(doBanco).run();
  expect(() => db.insert(lancamento).values(doBanco).run()).toThrow(
    /UNIQUE constraint failed: lancamento.lancamento_bruto_id/,
  );
});

test('recusa transacao_id_pluggy repetido', () => {
  const { novoBruto } = bancoComBanco();
  expect(() => novoBruto('transacao-1')).toThrow(
    /UNIQUE constraint failed: lancamento_bruto.transacao_id_pluggy/,
  );
});

test('recusa pagamento de fatura que não está fora da conta', () => {
  const { db, cartao } = bancoComBanco();
  const pagamento = {
    ...gastoValido(),
    fatura_cartao_id: cartao,
    fatura_mes: '2027-02',
    ligacao_definida_por: 'regra' as const,
  };
  expect(() => db.insert(lancamento).values(pagamento).run()).toThrow(
    /CHECK constraint failed: lancamento_fatura_fora/,
  );
  // Fora da conta por fatura, mas sem dizer qual fatura.
  expect(() =>
    db
      .insert(lancamento)
      .values({ ...gastoValido(), estado: 'fora_da_conta', motivo_fora: 'fatura' })
      .run(),
  ).toThrow(/CHECK constraint failed: lancamento_fatura_fora/);
  // Sem o mês da fatura.
  expect(() =>
    db
      .insert(lancamento)
      .values({ ...pagamento, fatura_mes: null, estado: 'fora_da_conta', motivo_fora: 'fatura' })
      .run(),
  ).toThrow(/CHECK constraint failed: lancamento_fatura_tem_mes/);
  // Completo: fora da conta, com o cartão e o mês.
  expect(() =>
    db
      .insert(lancamento)
      .values({ ...pagamento, estado: 'fora_da_conta', motivo_fora: 'fatura' })
      .run(),
  ).not.toThrow();
});

test('recusa compra no cartão de um cartão que não existe', () => {
  const { db } = bancoComBanco();
  expect(() =>
    db
      .insert(lancamento)
      .values({ ...gastoValido(), forma_pagamento: 'cartao', cartao_id: 999 })
      .run(),
  ).toThrow(/FOREIGN KEY constraint failed/);
});

test('pergunta com a mesma chave não entra duas vezes', () => {
  const db = abrirBanco(':memory:');
  const nova = db.$client.prepare(
    `INSERT INTO pergunta (criado_em, tipo, texto, opcoes_json, chave, criada_por)
     VALUES (?, 'aviso', 'Cadastre o cartão Roxinho para as compras caírem no mês certo.', '["Ok"]', 'cartao_sem_cadastro:1', 'busca')`,
  );
  nova.run(AGORA);
  expect(() => nova.run(AGORA)).toThrow(/UNIQUE constraint failed: pergunta.chave/);
});

test('número de cartão e de conta nunca têm coluna', () => {
  const db = abrirBanco(':memory:');
  const tabelas = db.$client
    .prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_\\_%' ESCAPE '\\'`)
    .all() as { name: string }[];
  const colunasComNumero = tabelas.flatMap(({ name }) =>
    (db.$client.prepare(`SELECT name FROM pragma_table_info(?)`).all(name) as { name: string }[])
      .map((c) => `${name}.${c.name}`)
      .filter((c) => /numero|number|cartao_num|agencia/i.test(c)),
  );
  // Só a quantidade de parcelas e o número da parcela.
  expect(colunasComNumero.sort()).toEqual([
    'compra_parcelada.numero_parcelas',
    'desejo.numero_parcelas',
    'divida.numero_parcelas',
    'lancamento.numero_parcela',
    'valor_a_receber.numero_parcelas',
  ]);
});

// ---- Tabelas e travas da S03 (modelo de dados, blocos 3, 4, 5 e 6) ----

/** Um banco com uma dívida, um desejo e uma conta fixa, para as travas da S03. */
function bancoComPlanos() {
  const db = abrirBanco(':memory:');
  const sqlite = db.$client;
  const inserir = (sql: string, ...valores: unknown[]) =>
    Number(sqlite.prepare(sql).run(AGORA, ...valores).lastInsertRowid);

  const divida = inserir(
    `INSERT INTO divida (criado_em, pessoa, descricao, total_centavos, numero_parcelas, valor_parcela_centavos,
       primeira_parcela_centavos, primeiro_mes)
     VALUES (?, 'Mãe', 'Conserto da moto', 60000, 3, 20000, 20000, '2027-01')`,
  );
  const desejo = inserir(
    `INSERT INTO desejo (criado_em, descricao, valor_parcela_centavos, primeira_parcela_centavos, mes)
     VALUES (?, 'TV', 180000, 180000, '2027-03')`,
  );
  const contaFixa = inserir(
    `INSERT INTO conta_fixa (criado_em, nome, tipo, valor_centavos, valor_varia, dia_vencimento)
     VALUES (?, 'Aluguel', 'moradia', 90000, 0, 10)`,
  );
  const novoDesejo = (campos: string, valores: string) =>
    inserir(
      `INSERT INTO desejo (criado_em, descricao, mes, ${campos}) VALUES (?, 'Fone', '2027-02', ${valores})`,
    );
  return { db, sqlite, divida, desejo, contaFixa, novoDesejo };
}

test('o lançamento aceita uma ligação só: desejo e conta fixa juntos são recusados', () => {
  const { db, desejo, contaFixa } = bancoComPlanos();
  expect(() =>
    db
      .insert(lancamento)
      .values({
        ...gastoValido(),
        desejo_id: desejo,
        conta_fixa_id: contaFixa,
        ligacao_definida_por: 'pessoa',
      })
      .run(),
  ).toThrow(/CHECK constraint failed: lancamento_uma_ligacao/);
  // Só o desejo, na saída e dizendo quem ligou: entra.
  expect(() =>
    db
      .insert(lancamento)
      .values({ ...gastoValido(), desejo_id: desejo, ligacao_definida_por: 'pessoa' })
      .run(),
  ).not.toThrow();
});

test('lançamento ligado a desejo ou dívida só sai e diz quem ligou', () => {
  const { db, desejo, divida } = bancoComPlanos();
  expect(() =>
    db
      .insert(lancamento)
      .values({ ...gastoValido(), sentido: 'entra', desejo_id: desejo, ligacao_definida_por: 'pessoa' })
      .run(),
  ).toThrow(/CHECK constraint failed: lancamento_desejo_sai/);
  expect(() =>
    db
      .insert(lancamento)
      .values({
        ...gastoValido(),
        sentido: 'entra',
        divida_id: divida,
        numero_parcela: 1,
        ligacao_definida_por: 'pessoa',
      })
      .run(),
  ).toThrow(/CHECK constraint failed: lancamento_divida_sai/);
  expect(() =>
    db
      .insert(lancamento)
      .values({ ...gastoValido(), desejo_id: desejo })
      .run(),
  ).toThrow(/CHECK constraint failed: lancamento_ligacao_definida/);
  expect(() =>
    db
      .insert(lancamento)
      .values({ ...gastoValido(), desejo_id: 999, ligacao_definida_por: 'pessoa' })
      .run(),
  ).toThrow(/FOREIGN KEY constraint failed/);
});

test('parcela de dívida sem número é recusada', () => {
  const { db, divida } = bancoComPlanos();
  expect(() =>
    db
      .insert(lancamento)
      .values({ ...gastoValido(), divida_id: divida, ligacao_definida_por: 'pessoa' })
      .run(),
  ).toThrow(/CHECK constraint failed: lancamento_parcela_tem_numero/);
  expect(() =>
    db
      .insert(lancamento)
      .values({ ...gastoValido(), divida_id: divida, numero_parcela: 2, ligacao_definida_por: 'pessoa' })
      .run(),
  ).not.toThrow();
  // O desejo não tem número de parcela: o parcelado vira compra_parcelada.
  const { db: db2, desejo } = bancoComPlanos();
  expect(() =>
    db2
      .insert(lancamento)
      .values({ ...gastoValido(), desejo_id: desejo, numero_parcela: 1, ligacao_definida_por: 'pessoa' })
      .run(),
  ).toThrow(/CHECK constraint failed: lancamento_parcela_tem_numero/);
});

test('dívida recusa zero parcelas, valores zerados e juros negativos', () => {
  const { sqlite } = bancoComPlanos();
  const novaDivida = (parcelas: number, parcela: number, juros: number | null) =>
    sqlite
      .prepare(
        `INSERT INTO divida (criado_em, pessoa, descricao, total_centavos, numero_parcelas, valor_parcela_centavos,
           primeira_parcela_centavos, primeiro_mes, juros_mes_centesimos)
         VALUES (?, 'Ana', 'Empréstimo', 10000, ?, ?, ?, '2027-01', ?)`,
      )
      .run(AGORA, parcelas, parcela, parcela, juros);
  expect(() => novaDivida(0, 10000, null)).toThrow(/CHECK constraint failed: divida_numero_parcelas/);
  expect(() => novaDivida(1, 0, null)).toThrow(/CHECK constraint failed: divida_valor_parcela/);
  expect(() => novaDivida(1, 10000, -1)).toThrow(/CHECK constraint failed: divida_juros/);
  expect(() => novaDivida(1, 10000, 200)).not.toThrow();
});

test('desejo à vista com a primeira parcela diferente da parcela é recusado', () => {
  const { novoDesejo } = bancoComPlanos();
  expect(() => novoDesejo('valor_parcela_centavos, primeira_parcela_centavos', '20000, 20001')).toThrow(
    /CHECK constraint failed: desejo_a_vista_um_valor/,
  );
  // Parcelado pode ter a primeira diferente (os centavos que sobram, RN09).
  expect(() =>
    novoDesejo('numero_parcelas, valor_parcela_centavos, primeira_parcela_centavos', '3, 3333, 3334'),
  ).not.toThrow();
  expect(() =>
    novoDesejo('numero_parcelas, valor_parcela_centavos, primeira_parcela_centavos', '0, 3333, 3333'),
  ).toThrow(/CHECK constraint failed: desejo_numero_parcelas/);
});

test('desejo comprado sem a data da situação é recusado', () => {
  const { sqlite, desejo, novoDesejo } = bancoComPlanos();
  // Nasce planejado, com a situação sem data.
  expect(
    sqlite.prepare('SELECT numero_parcelas, situacao, situacao_em FROM desejo WHERE id = ?').get(desejo),
  ).toEqual({
    numero_parcelas: 1,
    situacao: 'planejado',
    situacao_em: null,
  });
  expect(() => sqlite.prepare(`UPDATE desejo SET situacao = 'comprado' WHERE id = ?`).run(desejo)).toThrow(
    /CHECK constraint failed: desejo_situacao_tem_data/,
  );
  expect(() =>
    novoDesejo('valor_parcela_centavos, primeira_parcela_centavos, situacao_em', `100, 100, '${AGORA}'`),
  ).toThrow(/CHECK constraint failed: desejo_situacao_tem_data/);
  expect(() =>
    novoDesejo('valor_parcela_centavos, primeira_parcela_centavos, situacao', `100, 100, 'sonhando'`),
  ).toThrow(/CHECK constraint failed: desejo_situacao/);
  expect(() =>
    sqlite
      .prepare(`UPDATE desejo SET situacao = 'desistiu', situacao_em = ? WHERE id = ?`)
      .run(AGORA, desejo),
  ).not.toThrow();
});

test('um desejo vira no máximo uma compra parcelada', () => {
  const { sqlite, desejo } = bancoComPlanos();
  const compra = sqlite.prepare(
    `INSERT INTO compra_parcelada (criado_em, descricao, numero_parcelas, valor_parcela_centavos,
       primeira_parcela_centavos, primeiro_mes, desejo_id)
     VALUES (?, 'TV', 10, 18000, 18000, '2027-03', ?)`,
  );
  compra.run(AGORA, desejo);
  expect(() => compra.run(AGORA, desejo)).toThrow(/UNIQUE constraint failed: compra_parcelada.desejo_id/);
});

test('a chave da mensagem é única e só existe na mensagem da pessoa', () => {
  const { sqlite } = bancoComPlanos();
  const nova = sqlite.prepare(
    `INSERT INTO mensagem (criado_em, papel, texto, resultado_json, chave) VALUES (?, ?, ?, ?, ?)`,
  );
  nova.run(AGORA, 'pessoa', 'gastei 30 no mercado', null, 'chave-1');
  expect(() => nova.run(AGORA, 'pessoa', 'gastei 30 no mercado', null, 'chave-1')).toThrow(
    /UNIQUE constraint failed: mensagem.chave/,
  );
  expect(() => nova.run(AGORA, 'pessoa', 'oi', null, null)).toThrow(
    /CHECK constraint failed: mensagem_chave_da_pessoa/,
  );
  expect(() => nova.run(AGORA, 'ia', 'Lancei.', '{}', 'chave-2')).toThrow(
    /CHECK constraint failed: mensagem_chave_da_pessoa/,
  );
  expect(() => nova.run(AGORA, 'sistema', 'oi', null, null)).toThrow(
    /CHECK constraint failed: mensagem_papel/,
  );
  expect(() => nova.run(AGORA, 'ia', 'Lancei.', '{}', null)).not.toThrow();
});

test('a operação só aponta para mensagem que existe', () => {
  const { db } = bancoComPlanos();
  const op = {
    criado_em: AGORA,
    chave_comando: 'chave-1',
    comando: 'lancar_gasto',
    quem: 'ia' as const,
    descricao: 'Mercado R$ 30',
  };
  expect(() =>
    db
      .insert(operacao)
      .values({ ...op, mensagem_id: 999 })
      .run(),
  ).toThrow(/FOREIGN KEY constraint failed/);
});

test('a execução aceita a rotina restauracao', () => {
  const { db } = bancoComPlanos();
  expect(() =>
    db
      .insert(execucao)
      .values({
        criado_em: AGORA,
        rotina: 'restauracao',
        gatilho: 'agenda',
        inicio_em: AGORA,
        resultado: 'rodando',
      })
      .run(),
  ).not.toThrow();
  expect(() =>
    db.$client
      .prepare(
        `INSERT INTO execucao (criado_em, rotina, gatilho, inicio_em, resultado) VALUES (?, 'faxina', 'agenda', ?, 'rodando')`,
      )
      .run(AGORA, AGORA),
  ).toThrow(/CHECK constraint failed: execucao_rotina/);
});
