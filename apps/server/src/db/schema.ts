// Tabelas conforme docs/diagramas/modelo-de-dados.md. A S01 trouxe os blocos 1, 2, 4 e 6 e o lançamento à mão;
// a S02 traz o cartão e as parcelas (bloco 3), o banco (bloco 5) e a pergunta, a regra aprendida e o uso da IA (bloco 6);
// a S03 traz a dívida (bloco 3), o desejo (bloco 4) e a mensagem do chat (bloco 6); a S04 traz a conta futura, o
// valor a receber (bloco 3), a reserva e o valor inicial do Guardado (bloco 4), numa migração só.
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
export const ROTINAS = ['busca', 'revisao', 'notificacao', 'backup', 'restauracao'] as const;
export const GATILHOS = ['agenda', 'pessoa'] as const;
export const RESULTADOS_EXECUCAO = ['rodando', 'ok', 'sem_novidade', 'falhou'] as const;
export const TIPOS_CONTA_BANCO = ['conta', 'cartao'] as const;
export const TIPOS_PERGUNTA = [
  'categoria',
  'ligacao',
  'juntar',
  'fixa_nova',
  'fixa_sumiu',
  'fixa_voltou',
  'entrada_atrasada',
  'transferencia_propria',
  'aviso',
] as const;
export const CRIADA_POR = ['busca', 'ia'] as const;
export const SITUACOES_DESEJO = ['planejado', 'comprado', 'desistiu'] as const;
export const PAPEIS_MENSAGEM = ['pessoa', 'ia'] as const;
export const TIPOS_CHAVE_REGRA = ['documento', 'descricao'] as const;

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

// ---- Bloco 3 · Cartão, compras parceladas e dívidas (a receber e contas futuras ficam para depois da V01) ----

// Não existe coluna para o número do cartão: fechamento e vencimento bastam para achar o mês (RN08).
export const cartao = sqliteTable(
  'cartao',
  {
    id: id(),
    criado_em: criadoEm(),
    apelido: text('apelido').notNull(),
    dia_fechamento: integer('dia_fechamento').notNull(),
    dia_vencimento: integer('dia_vencimento').notNull(),
    limite_centavos: integer('limite_centavos'),
    // O cartão vindo do banco, quando houver: um cadastro por cartão do banco.
    conta_banco_id: integer('conta_banco_id')
      .unique()
      .references((): AnySQLiteColumn => conta_banco.id, { onDelete: 'restrict' }),
    excluido_em: text('excluido_em'),
  },
  (t) => [
    check('cartao_dia_fechamento', diaDoMes(t.dia_fechamento)),
    check('cartao_dia_vencimento', diaDoMes(t.dia_vencimento)),
    check('cartao_limite', sql`${t.limite_centavos} > 0`),
  ],
);

// As parcelas não são gravadas uma a uma: a função da sobra monta os meses na hora (RN09).
export const compra_parcelada = sqliteTable(
  'compra_parcelada',
  {
    id: id(),
    criado_em: criadoEm(),
    descricao: text('descricao').notNull(),
    // Carnê e boleto não têm cartão.
    cartao_id: integer('cartao_id').references(() => cartao.id, { onDelete: 'restrict' }),
    categoria_id: integer('categoria_id').references(() => categoria.id, { onDelete: 'restrict' }),
    numero_parcelas: integer('numero_parcelas').notNull(),
    valor_parcela_centavos: integer('valor_parcela_centavos').notNull(),
    // Coluna própria por causa dos centavos que sobram: R$ 100 em 3x = 3334 + 3333 + 3333 (RN09).
    primeira_parcela_centavos: integer('primeira_parcela_centavos').notNull(),
    // Mês de caixa da 1ª parcela.
    primeiro_mes: text('primeiro_mes').notNull(),
    excluido_em: text('excluido_em'),
    // Coluna da S03: o desejo comprado parcelado vira esta compra (RN04). Um desejo vira no máximo uma compra.
    desejo_id: integer('desejo_id')
      .unique()
      .references((): AnySQLiteColumn => desejo.id, { onDelete: 'restrict' }),
  },
  (t) => [
    check('compra_parcelada_numero_parcelas', sql`${t.numero_parcelas} >= 2`),
    check('compra_parcelada_valor_parcela', sql`${t.valor_parcela_centavos} > 0`),
    check('compra_parcelada_primeira_parcela', sql`${t.primeira_parcela_centavos} > 0`),
    check('compra_parcelada_primeiro_mes', ehMes(t.primeiro_mes)),
  ],
);

// O que a pessoa deve a alguém (RF18, RF20). Sempre conta na sobra (RN11); a baixa é pela pessoa (decisão 7 da S03).
export const divida = sqliteTable(
  'divida',
  {
    id: id(),
    criado_em: criadoEm(),
    // A quem deve.
    pessoa: text('pessoa').notNull(),
    descricao: text('descricao').notNull(),
    motivo: text('motivo'),
    total_centavos: integer('total_centavos').notNull(),
    numero_parcelas: integer('numero_parcelas').notNull(),
    valor_parcela_centavos: integer('valor_parcela_centavos').notNull(),
    primeira_parcela_centavos: integer('primeira_parcela_centavos').notNull(),
    primeiro_mes: text('primeiro_mes').notNull(),
    // Juros ao mês em centésimos de ponto: 2% = 200.
    juros_mes_centesimos: integer('juros_mes_centesimos'),
    excluido_em: text('excluido_em'),
  },
  (t) => [
    check('divida_total', sql`${t.total_centavos} > 0`),
    check('divida_numero_parcelas', sql`${t.numero_parcelas} >= 1`),
    check('divida_valor_parcela', sql`${t.valor_parcela_centavos} > 0`),
    check('divida_primeira_parcela', sql`${t.primeira_parcela_centavos} > 0`),
    check('divida_primeiro_mes', ehMes(t.primeiro_mes)),
    check('divida_juros', sql`${t.juros_mes_centesimos} >= 0`),
  ],
);

/** Conta futura (RF15, RN12): um gasto certo com data, como o IPVA. Pesa no mês do vencimento desde já. */
export const conta_futura = sqliteTable(
  'conta_futura',
  {
    id: id(),
    criado_em: criadoEm(),
    descricao: text('descricao').notNull(),
    valor_centavos: integer('valor_centavos').notNull(),
    vencimento: text('vencimento').notNull(),
    categoria_id: integer('categoria_id').references((): AnySQLiteColumn => categoria.id, {
      onDelete: 'restrict',
    }),
    excluido_em: text('excluido_em'),
  },
  (t) => [
    check('conta_futura_valor', sql`${t.valor_centavos} > 0`),
    check('conta_futura_vencimento', ehData(t.vencimento)),
  ],
);

/** Valor a receber (RF52 a RF54, RN07): o que uma pessoa deve à dona do app, em parcelas. */
export const valor_a_receber = sqliteTable(
  'valor_a_receber',
  {
    id: id(),
    criado_em: criadoEm(),
    // Quem deve.
    pessoa: text('pessoa').notNull(),
    descricao: text('descricao').notNull(),
    motivo: text('motivo'),
    total_centavos: integer('total_centavos').notNull(),
    numero_parcelas: integer('numero_parcelas').notNull(),
    valor_parcela_centavos: integer('valor_parcela_centavos').notNull(),
    primeira_parcela_centavos: integer('primeira_parcela_centavos').notNull(),
    primeiro_mes: text('primeiro_mes').notNull(),
    conta_como_certo: integer('conta_como_certo').notNull().default(0),
    // O CPF de quem deve, só dígitos: a revisão reconhece o Pix por ele.
    documento: text('documento'),
    excluido_em: text('excluido_em'),
  },
  (t) => [
    check('valor_a_receber_total', sql`${t.total_centavos} > 0`),
    check('valor_a_receber_numero_parcelas', sql`${t.numero_parcelas} >= 1`),
    check('valor_a_receber_valor_parcela', sql`${t.valor_parcela_centavos} > 0`),
    check('valor_a_receber_primeira_parcela', sql`${t.primeira_parcela_centavos} > 0`),
    check('valor_a_receber_primeiro_mes', ehMes(t.primeiro_mes)),
    check('valor_a_receber_certo', simNao(t.conta_como_certo)),
    check('valor_a_receber_documento', soDigitos(t.documento)),
  ],
);

// ---- Bloco 4 · Desejos, categorias e ajustes do mês ----

// O desejo guarda o mês e as parcelas; a função da sobra monta os meses na hora (RN15).
// Comprado à vista, vira lançamento com desejo_id; parcelado, vira compra_parcelada com desejo_id (RN04).
export const desejo = sqliteTable(
  'desejo',
  {
    id: id(),
    criado_em: criadoEm(),
    descricao: text('descricao').notNull(),
    // 1 = à vista.
    numero_parcelas: integer('numero_parcelas').notNull().default(1),
    valor_parcela_centavos: integer('valor_parcela_centavos').notNull(),
    primeira_parcela_centavos: integer('primeira_parcela_centavos').notNull(),
    // O mês escolhido; no parcelado, o da 1ª parcela.
    mes: text('mes').notNull(),
    situacao: text('situacao', { enum: SITUACOES_DESEJO }).notNull().default('planejado'),
    situacao_em: text('situacao_em'),
    excluido_em: text('excluido_em'),
    // O cartão "cabe?" do chat que guardou este desejo (RF29): a mensagem da IA e a posição do evento nela. Os dois
    // juntos, ou nenhum.
    mensagem_id: integer('mensagem_id').references((): AnySQLiteColumn => mensagem.id, {
      onDelete: 'restrict',
    }),
    mensagem_posicao: integer('mensagem_posicao'),
  },
  (t) => [
    // Um cartão guarda um desejo só. Vale também para o Desfazer, que não traz de volta um segundo.
    uniqueIndex('desejo_um_por_cartao')
      .on(t.mensagem_id, t.mensagem_posicao)
      .where(sql`excluido_em IS NULL AND situacao <> 'desistiu'`),
    check('desejo_numero_parcelas', sql`${t.numero_parcelas} >= 1`),
    check('desejo_valor_parcela', sql`${t.valor_parcela_centavos} > 0`),
    check('desejo_primeira_parcela', sql`${t.primeira_parcela_centavos} > 0`),
    check('desejo_mes', ehMes(t.mes)),
    check('desejo_situacao', emLista(t.situacao, SITUACOES_DESEJO)),
    check('desejo_situacao_tem_data', sql`(${t.situacao} = 'planejado') = (${t.situacao_em} IS NULL)`),
    // À vista tem um valor só.
    check(
      'desejo_a_vista_um_valor',
      sql`${t.numero_parcelas} > 1 OR ${t.primeira_parcela_centavos} = ${t.valor_parcela_centavos}`,
    ),
  ],
);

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

/** O que a pessoa reservou do Guardado para um mês (RN16, RN18, RF47). Apagar é de vez: o registro devolve. */
export const reserva_guardado = sqliteTable(
  'reserva_guardado',
  {
    id: id(),
    criado_em: criadoEm(),
    mes: text('mes').notNull(),
    valor_centavos: integer('valor_centavos').notNull(),
    desejo_id: integer('desejo_id').references(() => desejo.id, { onDelete: 'restrict' }),
  },
  (t) => [
    check('reserva_guardado_mes', ehMes(t.mes)),
    check('reserva_guardado_valor', sql`${t.valor_centavos} > 0`),
  ],
);

/** Quanto havia guardado no começo (RF64, RN17), uma linha só. O Guardado de hoje é sempre calculado. */
export const guardado_inicial = sqliteTable(
  'guardado_inicial',
  {
    id: id(),
    criado_em: criadoEm(),
    // Pode ser negativo: quem começa no cheque especial.
    valor_centavos: integer('valor_centavos').notNull(),
    // O primeiro mês cujo resultado entra no Guardado.
    mes_inicio: text('mes_inicio').notNull(),
  },
  (t) => [
    check('guardado_inicial_uma_linha', sql`${t.id} = 1`),
    check('guardado_inicial_mes', ehMes(t.mes_inicio)),
  ],
);

// ---- Bloco 5 · Banco ----
// O banco entra em duas camadas: o bruto guarda o que a Pluggy mandou, como veio; o lançamento é a nossa leitura.
// Não há coluna para número de conta nem de cartão.

export const conexao_pluggy = sqliteTable(
  'conexao_pluggy',
  {
    id: id(),
    criado_em: criadoEm(),
    item_id_pluggy: text('item_id_pluggy').notNull().unique(),
    banco_nome: text('banco_nome').notNull(),
    // Sem CHECK: é o valor da Pluggy (UPDATED, LOGIN_ERROR, OUTDATED...), lido pelo código.
    status_pluggy: text('status_pluggy').notNull(),
    ultima_atualizacao_pluggy_em: text('ultima_atualizacao_pluggy_em'),
    autorizacao_vence_em: text('autorizacao_vence_em'),
    data_inicio: text('data_inicio').notNull(),
    // CPF ou CNPJ do titular, só dígitos: o que é conta própria (RN19).
    documento_titular: text('documento_titular'),
    excluido_em: text('excluido_em'),
  },
  (t) => [
    check('conexao_pluggy_data_inicio', ehData(t.data_inicio)),
    check('conexao_pluggy_documento_titular', soDigitos(t.documento_titular)),
  ],
);

export const conta_banco = sqliteTable(
  'conta_banco',
  {
    id: id(),
    criado_em: criadoEm(),
    conexao_id: integer('conexao_id')
      .notNull()
      .references(() => conexao_pluggy.id, { onDelete: 'restrict' }),
    conta_id_pluggy: text('conta_id_pluggy').notNull().unique(),
    tipo: text('tipo', { enum: TIPOS_CONTA_BANCO }).notNull(),
    // O nome que a Pluggy dá, sem número.
    nome: text('nome').notNull(),
    saldo_centavos: integer('saldo_centavos'),
    saldo_em: text('saldo_em'),
    // Saldo em data_inicio, para a conferência diária (saldo inicial + bruto = saldo da Pluggy).
    saldo_inicial_centavos: integer('saldo_inicial_centavos'),
    cursor_pluggy: text('cursor_pluggy'),
    excluido_em: text('excluido_em'),
  },
  (t) => [check('conta_banco_tipo', emLista(t.tipo, TIPOS_CONTA_BANCO))],
);

// Só a busca escreve no bruto, e ele nunca é apagado.
export const lancamento_bruto = sqliteTable(
  'lancamento_bruto',
  {
    id: id(),
    criado_em: criadoEm(),
    conta_banco_id: integer('conta_banco_id')
      .notNull()
      .references(() => conta_banco.id, { onDelete: 'restrict' }),
    // A busca que trouxe.
    execucao_id: integer('execucao_id')
      .notNull()
      .references(() => execucao.id, { onDelete: 'restrict' }),
    // Único: a mesma transação não é gravada duas vezes (RN20).
    transacao_id_pluggy: text('transacao_id_pluggy').notNull().unique(),
    // Como vieram: carimbo UTC e valor com sinal.
    data_hora_pluggy: text('data_hora_pluggy').notNull(),
    valor_centavos: integer('valor_centavos').notNull(),
    descricao: text('descricao').notNull(),
    documento_contraparte: text('documento_contraparte'),
    nome_contraparte: text('nome_contraparte'),
    categoria_pluggy: text('categoria_pluggy'),
    pendente: integer('pendente').notNull(),
    // O objeto inteiro da Pluggy, sem o número do cartão nem o da conta.
    dados_json: text('dados_json').notNull(),
    visto_por_ultimo_em: text('visto_por_ultimo_em').notNull(),
    sumiu_em: text('sumiu_em'),
  },
  (t) => [
    check('lancamento_bruto_pendente', simNao(t.pendente)),
    // Para a releitura dos 7 dias (RN22) e a junção por conteúdo (RN20).
    index('lancamento_bruto_conta_data').on(t.conta_banco_id, t.data_hora_pluggy),
  ],
);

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
    cartao_id: integer('cartao_id').references(() => cartao.id, { onDelete: 'restrict' }),
    conferido: integer('conferido').notNull(),
    estado: text('estado', { enum: ESTADOS_LANCAMENTO }).notNull().default('interpretado'),
    motivo_fora: text('motivo_fora', { enum: MOTIVOS_FORA }),
    juntado_com_id: integer('juntado_com_id').references((): AnySQLiteColumn => lancamento.id, {
      onDelete: 'restrict',
    }),
    entrada_id: integer('entrada_id').references(() => entrada.id, { onDelete: 'restrict' }),
    conta_fixa_id: integer('conta_fixa_id').references(() => conta_fixa.id, { onDelete: 'restrict' }),
    // Colunas da S02. Todas aceitam vazio: o código da S01 continua gravando sem elas.
    // Só no lançamento do banco; um bruto vira exatamente um lançamento.
    lancamento_bruto_id: integer('lancamento_bruto_id')
      .unique()
      .references(() => lancamento_bruto.id, { onDelete: 'restrict' }),
    conta_banco_id: integer('conta_banco_id').references(() => conta_banco.id, { onDelete: 'restrict' }),
    compra_parcelada_id: integer('compra_parcelada_id').references(() => compra_parcelada.id, {
      onDelete: 'restrict',
    }),
    numero_parcela: integer('numero_parcela'),
    // O pagamento de fatura (RN10): o cartão e o mês da fatura (= mes_caixa das compras dela).
    fatura_cartao_id: integer('fatura_cartao_id').references(() => cartao.id, { onDelete: 'restrict' }),
    fatura_mes: text('fatura_mes'),
    categoria_definida_por: text('categoria_definida_por', { enum: DEFINIDO_POR }),
    ligacao_definida_por: text('ligacao_definida_por', { enum: DEFINIDO_POR }),
    estado_definido_por: text('estado_definido_por', { enum: DEFINIDO_POR }),
    // Colunas da S03, também vazias por padrão: a parcela de uma dívida (com numero_parcela) e o desejo
    // comprado à vista. O desejo parcelado liga pela compra_parcelada.
    divida_id: integer('divida_id').references(() => divida.id, { onDelete: 'restrict' }),
    desejo_id: integer('desejo_id').references(() => desejo.id, { onDelete: 'restrict' }),
    // Colunas da S04: a conta futura paga e a parcela recebida de um valor a receber (com numero_parcela).
    conta_futura_id: integer('conta_futura_id').references(() => conta_futura.id, { onDelete: 'restrict' }),
    valor_a_receber_id: integer('valor_a_receber_id').references(() => valor_a_receber.id, {
      onDelete: 'restrict',
    }),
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
    check('lancamento_numero_parcela', sql`${t.numero_parcela} >= 1`),
    check('lancamento_fatura_mes', ehMes(t.fatura_mes)),
    // Trava de uma ligação (bloco 5, item 4).
    check(
      'lancamento_uma_ligacao',
      sql`(${t.entrada_id} IS NOT NULL) + (${t.conta_fixa_id} IS NOT NULL) + (${t.compra_parcelada_id} IS NOT NULL) + (${t.divida_id} IS NOT NULL) + (${t.desejo_id} IS NOT NULL) + (${t.fatura_cartao_id} IS NOT NULL) + (${t.conta_futura_id} IS NOT NULL) + (${t.valor_a_receber_id} IS NOT NULL) <= 1`,
    ),
    check('lancamento_entrada_entra', sql`${t.entrada_id} IS NULL OR ${t.sentido} = 'entra'`),
    check('lancamento_conta_fixa_sai', sql`${t.conta_fixa_id} IS NULL OR ${t.sentido} = 'sai'`),
    check('lancamento_parcela_sai', sql`${t.compra_parcelada_id} IS NULL OR ${t.sentido} = 'sai'`),
    check('lancamento_fatura_sai', sql`${t.fatura_cartao_id} IS NULL OR ${t.sentido} = 'sai'`),
    check('lancamento_divida_sai', sql`${t.divida_id} IS NULL OR ${t.sentido} = 'sai'`),
    check('lancamento_desejo_sai', sql`${t.desejo_id} IS NULL OR ${t.sentido} = 'sai'`),
    check('lancamento_conta_futura_sai', sql`${t.conta_futura_id} IS NULL OR ${t.sentido} = 'sai'`),
    check('lancamento_a_receber_entra', sql`${t.valor_a_receber_id} IS NULL OR ${t.sentido} = 'entra'`),
    check(
      'lancamento_ligacao_definida',
      sql`(${t.ligacao_definida_por} IS NOT NULL) = (${t.entrada_id} IS NOT NULL OR ${t.conta_fixa_id} IS NOT NULL OR ${t.compra_parcelada_id} IS NOT NULL OR ${t.divida_id} IS NOT NULL OR ${t.desejo_id} IS NOT NULL OR ${t.fatura_cartao_id} IS NOT NULL OR ${t.conta_futura_id} IS NOT NULL OR ${t.valor_a_receber_id} IS NOT NULL)`,
    ),
    check(
      'lancamento_parcela_tem_numero',
      sql`(${t.numero_parcela} IS NOT NULL) = (${t.compra_parcelada_id} IS NOT NULL OR ${t.divida_id} IS NOT NULL OR ${t.valor_a_receber_id} IS NOT NULL)`,
    ),
    check(
      'lancamento_fatura_tem_mes',
      sql`(${t.fatura_mes} IS NOT NULL) = (${t.fatura_cartao_id} IS NOT NULL)`,
    ),
    // IS em vez de =: motivo_fora vazio tem de dar falso, não NULL (NULL passaria no CHECK).
    check(
      'lancamento_fatura_fora',
      sql`(${t.motivo_fora} IS 'fatura') = (${t.fatura_cartao_id} IS NOT NULL)`,
    ),
    check(
      'lancamento_banco_tem_bruto',
      sql`(${t.origem} = 'banco') = (${t.lancamento_bruto_id} IS NOT NULL)`,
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

// ---- Bloco 6 · IA e operação ----

// A conversa do chat (RF12, RF26). O número oficial vai no resultado_json, montado pelo código, nunca no texto da IA.
export const mensagem = sqliteTable(
  'mensagem',
  {
    id: id(),
    criado_em: criadoEm(),
    papel: text('papel', { enum: PAPEIS_MENSAGEM }).notNull(),
    texto: text('texto').notNull(),
    resultado_json: text('resultado_json'),
    // A Chave-Comando do pedido (decisão 5 da S03): reenviar a mesma mensagem não lança o gasto duas vezes.
    // Só a mensagem da pessoa tem; a da IA nasce da resposta.
    chave: text('chave').unique(),
  },
  (t) => [
    check('mensagem_papel', emLista(t.papel, PAPEIS_MENSAGEM)),
    check('mensagem_chave_da_pessoa', sql`(${t.papel} = 'pessoa') = (${t.chave} IS NOT NULL)`),
  ],
);

// Perguntas da revisão e avisos de uma vez só (botão "Ok"). A chave única faz um "não" ficar guardado (RN25).
export const pergunta = sqliteTable(
  'pergunta',
  {
    id: id(),
    criado_em: criadoEm(),
    tipo: text('tipo', { enum: TIPOS_PERGUNTA }).notNull(),
    texto: text('texto').notNull(),
    // Os botões.
    opcoes_json: text('opcoes_json').notNull(),
    chave: text('chave').notNull().unique(),
    // Pergunta sobre um lançamento apagado não tem sentido.
    lancamento_id: integer('lancamento_id').references(() => lancamento.id, { onDelete: 'cascade' }),
    conta_fixa_id: integer('conta_fixa_id').references(() => conta_fixa.id, { onDelete: 'restrict' }),
    entrada_id: integer('entrada_id').references(() => entrada.id, { onDelete: 'restrict' }),
    mes: text('mes'),
    resposta: text('resposta'),
    respondida_em: text('respondida_em'),
    // "Ainda vou pagar": 5 dias depois (RN24).
    perguntar_de_novo_em: text('perguntar_de_novo_em'),
    criada_por: text('criada_por', { enum: CRIADA_POR }).notNull(),
  },
  (t) => [
    check('pergunta_tipo', emLista(t.tipo, TIPOS_PERGUNTA)),
    check('pergunta_mes', ehMes(t.mes)),
    check('pergunta_criada_por', emLista(t.criada_por, CRIADA_POR)),
    check('pergunta_respondida', sql`(${t.resposta} IS NULL) = (${t.respondida_em} IS NULL)`),
  ],
);

// A regra pelo CPF/CNPJ vem antes da regra pela descrição (RN26).
export const regra_aprendida = sqliteTable(
  'regra_aprendida',
  {
    id: id(),
    criado_em: criadoEm(),
    tipo_chave: text('tipo_chave', { enum: TIPOS_CHAVE_REGRA }).notNull(),
    // Documento só com dígitos; descrição normalizada (maiúscula, sem acento).
    chave: text('chave').notNull(),
    categoria_id: integer('categoria_id')
      .notNull()
      .references(() => categoria.id, { onDelete: 'restrict' }),
  },
  (t) => [
    check('regra_aprendida_tipo_chave', emLista(t.tipo_chave, TIPOS_CHAVE_REGRA)),
    unique('regra_aprendida_chave_unica').on(t.tipo_chave, t.chave),
  ],
);

// Uso por dia porque o limite grátis da Groq é diário (RNF04).
export const uso_ia = sqliteTable(
  'uso_ia',
  {
    id: id(),
    criado_em: criadoEm(),
    dia: text('dia').notNull(),
    modelo: text('modelo').notNull(),
    pedidos: integer('pedidos').notNull(),
    tokens_entrada: integer('tokens_entrada').notNull(),
    tokens_saida: integer('tokens_saida').notNull(),
  },
  (t) => [
    check('uso_ia_dia', ehData(t.dia)),
    check('uso_ia_pedidos', sql`${t.pedidos} >= 0`),
    check('uso_ia_tokens_entrada', sql`${t.tokens_entrada} >= 0`),
    check('uso_ia_tokens_saida', sql`${t.tokens_saida} >= 0`),
    unique('uso_ia_dia_modelo').on(t.dia, t.modelo),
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
    // A mensagem do chat que pediu a operação (quem = ia).
    mensagem_id: integer('mensagem_id').references(() => mensagem.id, { onDelete: 'restrict' }),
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
    // Sem uso desde 22/12/2026, quando o login passou a ser só com Google. As três colunas da senha ficam no banco
    // porque migração neste projeto só acrescenta (a versão anterior precisa abrir o mesmo arquivo). Ninguém lê.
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

// Sem uso desde 22/12/2026 (login só com Google): era a contagem de senhas erradas de cada aparelho. Fica no banco
// pelo mesmo motivo das colunas da senha na `configuracao`.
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
