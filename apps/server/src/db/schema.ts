// Tabelas da S01, conforme docs/diagramas/modelo-de-dados.md (blocos 1, 2, 4 e 6 e as colunas da S01 do bloco 5).
// Nomes em português sem acento, dinheiro em centavos inteiros, data AAAA-MM-DD, mês AAAA-MM e
// carimbo de hora (criado_em e toda coluna _em) em texto ISO UTC. Previsão, sobra e Guardado nunca são gravados.
import { sql, type SQL } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  sqliteTable,
  text,
  unique,
  uniqueIndex,
  type AnySQLiteColumn,
} from 'drizzle-orm/sqlite-core';

// ---- Pedaços das travas (CHECK) ----

const DATA = '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]';
const MES = '[0-9][0-9][0-9][0-9]-[0-1][0-9]';

function emLista(coluna: AnySQLiteColumn, valores: readonly string[]): SQL {
  return sql`${coluna} IN (${sql.raw(valores.map((v) => `'${v}'`).join(', '))})`;
}
const ehData = (coluna: AnySQLiteColumn): SQL => sql`${coluna} GLOB ${sql.raw(`'${DATA}'`)}`;
const ehMes = (coluna: AnySQLiteColumn): SQL => sql`${coluna} GLOB ${sql.raw(`'${MES}'`)}`;
const simNao = (coluna: AnySQLiteColumn): SQL => sql`${coluna} IN (0, 1)`;
const soDigitos = (coluna: AnySQLiteColumn): SQL => sql`${coluna} NOT GLOB '*[^0-9]*'`;
const diaDoMes = (coluna: AnySQLiteColumn): SQL => sql`${coluna} BETWEEN 1 AND 31`;

const criadoEm = () => text('criado_em').notNull();
const id = () => integer('id').primaryKey();

// ---- Valores permitidos ----

export const TIPOS_ENTRADA = ['salario', 'freela', 'extra', 'outro'] as const;
export const CERTEZAS = ['certa', 'incerta'] as const;
export const TIPOS_EXCECAO = ['nao_vai_vir', 'data_nova'] as const;
export const TIPOS_CONTA_FIXA = [
  'moradia',
  'internet_telefone',
  'assinaturas',
  'educacao',
  'transporte',
  'saude',
  'outro',
] as const;
export const STATUS_CONTA_FIXA = ['ativa', 'pausada'] as const;
export const TIPOS_CATEGORIA = ['gasto', 'entrada'] as const;
export const ORIGENS = ['banco', 'chat', 'tela'] as const;
export const SENTIDOS = ['entra', 'sai'] as const;
export const ESTADOS_LANCAMENTO = ['interpretado', 'fora_da_conta', 'juntado', 'sumiu'] as const;
export const MOTIVOS_FORA = ['transferencia', 'fatura', 'pessoa'] as const;
export const FORMAS_PAGAMENTO = ['pix', 'debito', 'dinheiro', 'cartao', 'outro'] as const;
export const DEFINIDO_POR = ['pessoa', 'regra', 'pluggy', 'ia'] as const;
export const QUEM = ['pessoa', 'ia', 'busca'] as const;
export const TEMAS = ['claro', 'escuro', 'sistema'] as const;
export const ROTINAS = ['busca', 'revisao', 'notificacao', 'backup'] as const;
export const GATILHOS = ['agenda', 'pessoa'] as const;
export const RESULTADOS_EXECUCAO = ['rodando', 'ok', 'sem_novidade', 'falhou'] as const;

// ---- Bloco 2 · Entradas e contas fixas ----

export const entrada = sqliteTable(
  'entrada',
  {
    id: id(),
    criado_em: criadoEm(),
    nome: text('nome').notNull(),
    tipo: text('tipo', { enum: TIPOS_ENTRADA }).notNull(),
    valor_centavos: integer('valor_centavos').notNull(),
    certeza: text('certeza', { enum: CERTEZAS }).notNull(),
    recorrente: integer('recorrente').notNull(),
    dia_inicio: integer('dia_inicio'),
    dia_fim: integer('dia_fim'),
    mes: text('mes'),
    documento: text('documento'),
    nome_extrato: text('nome_extrato'),
    excluido_em: text('excluido_em'),
  },
  (t) => [
    check('entrada_tipo', emLista(t.tipo, TIPOS_ENTRADA)),
    check('entrada_valor', sql`${t.valor_centavos} > 0`),
    check('entrada_certeza', emLista(t.certeza, CERTEZAS)),
    check('entrada_recorrente', simNao(t.recorrente)),
    check('entrada_dia_inicio', diaDoMes(t.dia_inicio)),
    check('entrada_dia_fim', diaDoMes(t.dia_fim)),
    check('entrada_mes', ehMes(t.mes)),
    check('entrada_documento', soDigitos(t.documento)),
    check(
      'entrada_janela_ou_mes',
      sql`(${t.recorrente} = 1 AND ${t.mes} IS NULL AND ${t.dia_inicio} IS NOT NULL AND ${t.dia_fim} IS NOT NULL)
        OR (${t.recorrente} = 0 AND ${t.mes} IS NOT NULL)`,
    ),
    check('entrada_janela_inteira', sql`(${t.dia_inicio} IS NULL) = (${t.dia_fim} IS NULL)`),
  ],
);

export const excecao_mes = sqliteTable(
  'excecao_mes',
  {
    id: id(),
    criado_em: criadoEm(),
    entrada_id: integer('entrada_id')
      .notNull()
      .references(() => entrada.id, { onDelete: 'cascade' }),
    mes: text('mes').notNull(),
    tipo: text('tipo', { enum: TIPOS_EXCECAO }).notNull(),
    data_nova: text('data_nova'),
  },
  (t) => [
    check('excecao_mes_mes', ehMes(t.mes)),
    check('excecao_mes_tipo', emLista(t.tipo, TIPOS_EXCECAO)),
    check('excecao_mes_data_nova', ehData(t.data_nova)),
    check('excecao_mes_data_nova_so_no_tipo', sql`(${t.tipo} = 'data_nova') = (${t.data_nova} IS NOT NULL)`),
    unique('excecao_mes_entrada_mes').on(t.entrada_id, t.mes),
  ],
);

export const conta_fixa = sqliteTable(
  'conta_fixa',
  {
    id: id(),
    criado_em: criadoEm(),
    nome: text('nome').notNull(),
    tipo: text('tipo', { enum: TIPOS_CONTA_FIXA }).notNull(),
    valor_centavos: integer('valor_centavos').notNull(),
    valor_varia: integer('valor_varia').notNull(),
    dia_vencimento: integer('dia_vencimento').notNull(),
    documento: text('documento'),
    nome_extrato: text('nome_extrato'),
    excluido_em: text('excluido_em'),
  },
  (t) => [
    check('conta_fixa_tipo', emLista(t.tipo, TIPOS_CONTA_FIXA)),
    check('conta_fixa_valor', sql`${t.valor_centavos} > 0`),
    check('conta_fixa_valor_varia', simNao(t.valor_varia)),
    check('conta_fixa_dia_vencimento', diaDoMes(t.dia_vencimento)),
    check('conta_fixa_documento', soDigitos(t.documento)),
  ],
);

export const conta_fixa_status = sqliteTable(
  'conta_fixa_status',
  {
    id: id(),
    criado_em: criadoEm(),
    conta_fixa_id: integer('conta_fixa_id')
      .notNull()
      .references(() => conta_fixa.id, { onDelete: 'cascade' }),
    status: text('status', { enum: STATUS_CONTA_FIXA }).notNull(),
    desde_mes: text('desde_mes').notNull(),
  },
  (t) => [
    check('conta_fixa_status_status', emLista(t.status, STATUS_CONTA_FIXA)),
    check('conta_fixa_status_desde_mes', ehMes(t.desde_mes)),
    unique('conta_fixa_status_conta_mes').on(t.conta_fixa_id, t.desde_mes),
  ],
);

// ---- Bloco 4 · Categorias e ajustes do mês ----

export const categoria = sqliteTable(
  'categoria',
  {
    id: id(),
    criado_em: criadoEm(),
    nome: text('nome').notNull(),
    tipo: text('tipo', { enum: TIPOS_CATEGORIA }).notNull(),
    codigo: text('codigo').unique(),
    ordem: integer('ordem').notNull(),
    excluido_em: text('excluido_em'),
  },
  (t) => [
    check('categoria_tipo', emLista(t.tipo, TIPOS_CATEGORIA)),
    check('categoria_ordem', sql`${t.ordem} >= 0`),
    uniqueIndex('categoria_nome_ativa')
      .on(t.nome)
      .where(sql`excluido_em IS NULL`),
  ],
);

export const ajuste_sobra = sqliteTable(
  'ajuste_sobra',
  {
    id: id(),
    criado_em: criadoEm(),
    desde_mes: text('desde_mes').notNull().unique(),
    dia_a_dia_centavos: integer('dia_a_dia_centavos').notNull(),
    folga_pct_centesimos: integer('folga_pct_centesimos').notNull().default(500),
    folga_minima_centavos: integer('folga_minima_centavos').notNull().default(5000),
  },
  (t) => [
    check('ajuste_sobra_desde_mes', ehMes(t.desde_mes)),
    check('ajuste_sobra_dia_a_dia', sql`${t.dia_a_dia_centavos} >= 0`),
    check('ajuste_sobra_folga_pct', sql`${t.folga_pct_centesimos} >= 0`),
    check('ajuste_sobra_folga_minima', sql`${t.folga_minima_centavos} >= 0`),
  ],
);

// ---- Bloco 5 · Lançamento (só as colunas da S01; as outras entram na S02, por migração) ----

export const lancamento = sqliteTable(
  'lancamento',
  {
    id: id(),
    criado_em: criadoEm(),
    origem: text('origem', { enum: ORIGENS }).notNull(),
    sentido: text('sentido', { enum: SENTIDOS }).notNull(),
    valor_centavos: integer('valor_centavos').notNull(),
    data: text('data').notNull(),
    mes_caixa: text('mes_caixa').notNull(),
    descricao: text('descricao').notNull(),
    categoria_id: integer('categoria_id').references(() => categoria.id, { onDelete: 'restrict' }),
    forma_pagamento: text('forma_pagamento', { enum: FORMAS_PAGAMENTO }),
    // A tabela cartao entra na S02; a chave estrangeira entra com ela.
    cartao_id: integer('cartao_id'),
    conferido: integer('conferido').notNull(),
    estado: text('estado', { enum: ESTADOS_LANCAMENTO }).notNull().default('interpretado'),
    motivo_fora: text('motivo_fora', { enum: MOTIVOS_FORA }),
    juntado_com_id: integer('juntado_com_id').references((): AnySQLiteColumn => lancamento.id, {
      onDelete: 'restrict',
    }),
    entrada_id: integer('entrada_id').references(() => entrada.id, { onDelete: 'restrict' }),
    conta_fixa_id: integer('conta_fixa_id').references(() => conta_fixa.id, { onDelete: 'restrict' }),
    categoria_definida_por: text('categoria_definida_por', { enum: DEFINIDO_POR }),
    ligacao_definida_por: text('ligacao_definida_por', { enum: DEFINIDO_POR }),
    estado_definido_por: text('estado_definido_por', { enum: DEFINIDO_POR }),
  },
  (t) => [
    check('lancamento_origem', emLista(t.origem, ORIGENS)),
    check('lancamento_sentido', emLista(t.sentido, SENTIDOS)),
    check('lancamento_valor', sql`${t.valor_centavos} > 0`),
    check('lancamento_data', ehData(t.data)),
    check('lancamento_mes_caixa', ehMes(t.mes_caixa)),
    check('lancamento_conferido', simNao(t.conferido)),
    check('lancamento_estado', emLista(t.estado, ESTADOS_LANCAMENTO)),
    check('lancamento_motivo_fora', emLista(t.motivo_fora, MOTIVOS_FORA)),
    check('lancamento_forma_pagamento', emLista(t.forma_pagamento, FORMAS_PAGAMENTO)),
    check('lancamento_categoria_definida_por', emLista(t.categoria_definida_por, DEFINIDO_POR)),
    check('lancamento_ligacao_definida_por', emLista(t.ligacao_definida_por, DEFINIDO_POR)),
    check('lancamento_estado_definido_por', emLista(t.estado_definido_por, DEFINIDO_POR)),
    // Trava de uma ligação (bloco 5, item 4). Na S02 entram as outras ligações nesta soma.
    check(
      'lancamento_uma_ligacao',
      sql`(${t.entrada_id} IS NOT NULL) + (${t.conta_fixa_id} IS NOT NULL) <= 1`,
    ),
    check('lancamento_entrada_entra', sql`${t.entrada_id} IS NULL OR ${t.sentido} = 'entra'`),
    check('lancamento_conta_fixa_sai', sql`${t.conta_fixa_id} IS NULL OR ${t.sentido} = 'sai'`),
    check(
      'lancamento_ligacao_definida',
      sql`(${t.ligacao_definida_por} IS NOT NULL) = (${t.entrada_id} IS NOT NULL OR ${t.conta_fixa_id} IS NOT NULL)`,
    ),
    check(
      'lancamento_categoria_definida',
      sql`(${t.categoria_definida_por} IS NOT NULL) = (${t.categoria_id} IS NOT NULL)`,
    ),
    check(
      'lancamento_fora_tem_motivo',
      sql`(${t.estado} = 'fora_da_conta') = (${t.motivo_fora} IS NOT NULL)`,
    ),
    check('lancamento_juntado_tem_par', sql`(${t.estado} = 'juntado') = (${t.juntado_com_id} IS NOT NULL)`),
    check('lancamento_juntado_outro', sql`${t.juntado_com_id} <> ${t.id}`),
    check('lancamento_sumiu_banco', sql`${t.estado} <> 'sumiu' OR ${t.origem} = 'banco'`),
    // IS em vez de =: forma_pagamento vazia tem de dar falso, não NULL (NULL passaria no CHECK).
    check('lancamento_cartao', sql`(${t.forma_pagamento} IS 'cartao') = (${t.cartao_id} IS NOT NULL)`),
    check('lancamento_saida_tem_forma', sql`${t.sentido} <> 'sai' OR ${t.forma_pagamento} IS NOT NULL`),
    index('lancamento_mes_estado').on(t.mes_caixa, t.estado),
    index('lancamento_cartao_mes').on(t.cartao_id, t.mes_caixa),
    index('lancamento_conferido').on(t.conferido),
  ],
);

// ---- Bloco 6 · Operação ----

export const operacao = sqliteTable(
  'operacao',
  {
    id: id(),
    criado_em: criadoEm(),
    chave_comando: text('chave_comando').notNull().unique(),
    comando: text('comando').notNull(),
    quem: text('quem', { enum: QUEM }).notNull(),
    descricao: text('descricao').notNull(),
    // A resposta da primeira chamada, devolvida quando a mesma Chave-Comando chega de novo (docs/api.md, bloco 1, item 4).
    resposta_json: text('resposta_json'),
    // SHA-256 do comando, do item do caminho e do corpo: a mesma chave com outro pedido dá CONFLITO (RN28).
    // Vazio nas operações gravadas antes dele existir.
    pedido_hash: text('pedido_hash'),
    // A tabela mensagem entra com o chat; a chave estrangeira entra com ela.
    mensagem_id: integer('mensagem_id'),
    desfaz_operacao_id: integer('desfaz_operacao_id')
      .unique()
      .references((): AnySQLiteColumn => operacao.id, { onDelete: 'restrict' }),
  },
  (t) => [check('operacao_quem', emLista(t.quem, QUEM))],
);

export const operacao_item = sqliteTable(
  'operacao_item',
  {
    id: id(),
    criado_em: criadoEm(),
    operacao_id: integer('operacao_id')
      .notNull()
      .references(() => operacao.id, { onDelete: 'cascade' }),
    tabela: text('tabela').notNull(),
    registro_id: integer('registro_id').notNull(),
    versao: integer('versao').notNull(),
    antes_json: text('antes_json'),
    depois_json: text('depois_json'),
  },
  (t) => [
    check('operacao_item_versao', sql`${t.versao} >= 1`),
    check('operacao_item_algum_lado', sql`${t.antes_json} IS NOT NULL OR ${t.depois_json} IS NOT NULL`),
    unique('operacao_item_versao_unica').on(t.tabela, t.registro_id, t.versao),
  ],
);

export const configuracao = sqliteTable(
  'configuracao',
  {
    id: id(),
    criado_em: criadoEm(),
    // Vazia até a pessoa definir a senha pelo terminal (pnpm senha). Sem senha, não há login.
    senha_hash: text('senha_hash'),
    tentativas_erradas: integer('tentativas_erradas').notNull().default(0),
    bloqueado_ate: text('bloqueado_ate'),
    horario_notificacao: text('horario_notificacao').notNull().default('08:00'),
    tema: text('tema', { enum: TEMAS }).notNull().default('sistema'),
  },
  (t) => [
    check('configuracao_uma_linha', sql`${t.id} = 1`),
    check('configuracao_tentativas', sql`${t.tentativas_erradas} >= 0`),
    check('configuracao_horario', sql`${t.horario_notificacao} GLOB '[0-2][0-9]:[0-5][0-9]'`),
    check('configuracao_tema', emLista(t.tema, TEMAS)),
  ],
);

export const sessao = sqliteTable('sessao', {
  id: id(),
  criado_em: criadoEm(),
  token_hash: text('token_hash').notNull().unique(),
  aparelho: text('aparelho'),
  ultimo_uso_em: text('ultimo_uso_em').notNull(),
  expira_em: text('expira_em').notNull(),
  push_assinatura_json: text('push_assinatura_json'),
});

// Aparelho onde a senha já foi acertada (RNF13). Tem a própria contagem de senhas erradas: quem erra
// senha de fora fecha só o login de aparelho novo, e o dono continua entrando pelo aparelho dele.
export const aparelho_conhecido = sqliteTable(
  'aparelho_conhecido',
  {
    id: id(),
    criado_em: criadoEm(),
    token_hash: text('token_hash').notNull().unique(),
    tentativas_erradas: integer('tentativas_erradas').notNull().default(0),
    bloqueado_ate: text('bloqueado_ate'),
    ultimo_uso_em: text('ultimo_uso_em').notNull(),
  },
  (t) => [check('aparelho_conhecido_tentativas', sql`${t.tentativas_erradas} >= 0`)],
);

export const execucao = sqliteTable(
  'execucao',
  {
    id: id(),
    criado_em: criadoEm(),
    rotina: text('rotina', { enum: ROTINAS }).notNull(),
    gatilho: text('gatilho', { enum: GATILHOS }).notNull(),
    inicio_em: text('inicio_em').notNull(),
    fim_em: text('fim_em'),
    resultado: text('resultado', { enum: RESULTADOS_EXECUCAO }).notNull(),
    erro: text('erro'),
    novos: integer('novos'),
  },
  (t) => [
    check('execucao_rotina', emLista(t.rotina, ROTINAS)),
    check('execucao_gatilho', emLista(t.gatilho, GATILHOS)),
    check('execucao_resultado', emLista(t.resultado, RESULTADOS_EXECUCAO)),
    check('execucao_rodando_sem_fim', sql`(${t.resultado} = 'rodando') = (${t.fim_em} IS NULL)`),
    check('execucao_falha_tem_erro', sql`${t.resultado} <> 'falhou' OR ${t.erro} IS NOT NULL`),
    check('execucao_novos', sql`${t.novos} >= 0`),
    // Só uma execução "rodando" por rotina (impede duas buscas ao mesmo tempo).
    uniqueIndex('execucao_uma_rodando')
      .on(t.rotina)
      .where(sql`resultado = 'rodando'`),
  ],
);
