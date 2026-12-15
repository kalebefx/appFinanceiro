-- Migração da S02: o cartão e as parcelas, o banco e a revisão (docs/diagramas/modelo-de-dados.md, blocos 3, 5 e 6).
-- Só acrescenta tabelas e colunas que aceitam vazio, para servir também ao código da S01 (docs/processo.md, bloco 4).
-- A lancamento é reconstruída para trocar as travas (CHECK); a cópia leva só as colunas da S01, e as novas nascem vazias.
-- O migrator roda tudo dentro de uma transação, onde o PRAGMA foreign_keys não muda nada: quem desliga as chaves
-- estrangeiras durante a migração, e confere com foreign_key_check no fim, é o abrirBanco (src/db/abrir.ts).
CREATE TABLE `cartao` (
	`id` integer PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`apelido` text NOT NULL,
	`dia_fechamento` integer NOT NULL,
	`dia_vencimento` integer NOT NULL,
	`limite_centavos` integer,
	`conta_banco_id` integer,
	`excluido_em` text,
	FOREIGN KEY (`conta_banco_id`) REFERENCES `conta_banco`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "cartao_dia_fechamento" CHECK("cartao"."dia_fechamento" BETWEEN 1 AND 31),
	CONSTRAINT "cartao_dia_vencimento" CHECK("cartao"."dia_vencimento" BETWEEN 1 AND 31),
	CONSTRAINT "cartao_limite" CHECK("cartao"."limite_centavos" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cartao_conta_banco_id_unique` ON `cartao` (`conta_banco_id`);--> statement-breakpoint
CREATE TABLE `compra_parcelada` (
	`id` integer PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`descricao` text NOT NULL,
	`cartao_id` integer,
	`categoria_id` integer,
	`numero_parcelas` integer NOT NULL,
	`valor_parcela_centavos` integer NOT NULL,
	`primeira_parcela_centavos` integer NOT NULL,
	`primeiro_mes` text NOT NULL,
	`excluido_em` text,
	FOREIGN KEY (`cartao_id`) REFERENCES `cartao`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`categoria_id`) REFERENCES `categoria`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "compra_parcelada_numero_parcelas" CHECK("compra_parcelada"."numero_parcelas" >= 2),
	CONSTRAINT "compra_parcelada_valor_parcela" CHECK("compra_parcelada"."valor_parcela_centavos" > 0),
	CONSTRAINT "compra_parcelada_primeira_parcela" CHECK("compra_parcelada"."primeira_parcela_centavos" > 0),
	CONSTRAINT "compra_parcelada_primeiro_mes" CHECK("compra_parcelada"."primeiro_mes" GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]')
);
--> statement-breakpoint
CREATE TABLE `conexao_pluggy` (
	`id` integer PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`item_id_pluggy` text NOT NULL,
	`banco_nome` text NOT NULL,
	`status_pluggy` text NOT NULL,
	`ultima_atualizacao_pluggy_em` text,
	`autorizacao_vence_em` text,
	`data_inicio` text NOT NULL,
	`documento_titular` text,
	`excluido_em` text,
	CONSTRAINT "conexao_pluggy_data_inicio" CHECK("conexao_pluggy"."data_inicio" GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
	CONSTRAINT "conexao_pluggy_documento_titular" CHECK("conexao_pluggy"."documento_titular" NOT GLOB '*[^0-9]*')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `conexao_pluggy_item_id_pluggy_unique` ON `conexao_pluggy` (`item_id_pluggy`);--> statement-breakpoint
CREATE TABLE `conta_banco` (
	`id` integer PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`conexao_id` integer NOT NULL,
	`conta_id_pluggy` text NOT NULL,
	`tipo` text NOT NULL,
	`nome` text NOT NULL,
	`saldo_centavos` integer,
	`saldo_em` text,
	`saldo_inicial_centavos` integer,
	`cursor_pluggy` text,
	`excluido_em` text,
	FOREIGN KEY (`conexao_id`) REFERENCES `conexao_pluggy`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "conta_banco_tipo" CHECK("conta_banco"."tipo" IN ('conta', 'cartao'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `conta_banco_conta_id_pluggy_unique` ON `conta_banco` (`conta_id_pluggy`);--> statement-breakpoint
CREATE TABLE `lancamento_bruto` (
	`id` integer PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`conta_banco_id` integer NOT NULL,
	`execucao_id` integer NOT NULL,
	`transacao_id_pluggy` text NOT NULL,
	`data_hora_pluggy` text NOT NULL,
	`valor_centavos` integer NOT NULL,
	`descricao` text NOT NULL,
	`documento_contraparte` text,
	`nome_contraparte` text,
	`categoria_pluggy` text,
	`pendente` integer NOT NULL,
	`dados_json` text NOT NULL,
	`visto_por_ultimo_em` text NOT NULL,
	`sumiu_em` text,
	FOREIGN KEY (`conta_banco_id`) REFERENCES `conta_banco`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`execucao_id`) REFERENCES `execucao`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "lancamento_bruto_pendente" CHECK("lancamento_bruto"."pendente" IN (0, 1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `lancamento_bruto_transacao_id_pluggy_unique` ON `lancamento_bruto` (`transacao_id_pluggy`);--> statement-breakpoint
CREATE INDEX `lancamento_bruto_conta_data` ON `lancamento_bruto` (`conta_banco_id`,`data_hora_pluggy`);--> statement-breakpoint
CREATE TABLE `pergunta` (
	`id` integer PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`tipo` text NOT NULL,
	`texto` text NOT NULL,
	`opcoes_json` text NOT NULL,
	`chave` text NOT NULL,
	`lancamento_id` integer,
	`conta_fixa_id` integer,
	`entrada_id` integer,
	`mes` text,
	`resposta` text,
	`respondida_em` text,
	`perguntar_de_novo_em` text,
	`criada_por` text NOT NULL,
	FOREIGN KEY (`lancamento_id`) REFERENCES `lancamento`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`conta_fixa_id`) REFERENCES `conta_fixa`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`entrada_id`) REFERENCES `entrada`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "pergunta_tipo" CHECK("pergunta"."tipo" IN ('categoria', 'ligacao', 'juntar', 'fixa_nova', 'fixa_sumiu', 'fixa_voltou', 'entrada_atrasada', 'transferencia_propria', 'aviso')),
	CONSTRAINT "pergunta_mes" CHECK("pergunta"."mes" GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]'),
	CONSTRAINT "pergunta_criada_por" CHECK("pergunta"."criada_por" IN ('busca', 'ia')),
	CONSTRAINT "pergunta_respondida" CHECK(("pergunta"."resposta" IS NULL) = ("pergunta"."respondida_em" IS NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `pergunta_chave_unique` ON `pergunta` (`chave`);--> statement-breakpoint
CREATE TABLE `regra_aprendida` (
	`id` integer PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`tipo_chave` text NOT NULL,
	`chave` text NOT NULL,
	`categoria_id` integer NOT NULL,
	FOREIGN KEY (`categoria_id`) REFERENCES `categoria`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "regra_aprendida_tipo_chave" CHECK("regra_aprendida"."tipo_chave" IN ('documento', 'descricao'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `regra_aprendida_chave_unica` ON `regra_aprendida` (`tipo_chave`,`chave`);--> statement-breakpoint
CREATE TABLE `uso_ia` (
	`id` integer PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`dia` text NOT NULL,
	`modelo` text NOT NULL,
	`pedidos` integer NOT NULL,
	`tokens_entrada` integer NOT NULL,
	`tokens_saida` integer NOT NULL,
	CONSTRAINT "uso_ia_dia" CHECK("uso_ia"."dia" GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
	CONSTRAINT "uso_ia_pedidos" CHECK("uso_ia"."pedidos" >= 0),
	CONSTRAINT "uso_ia_tokens_entrada" CHECK("uso_ia"."tokens_entrada" >= 0),
	CONSTRAINT "uso_ia_tokens_saida" CHECK("uso_ia"."tokens_saida" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uso_ia_dia_modelo` ON `uso_ia` (`dia`,`modelo`);--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_lancamento` (
	`id` integer PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`origem` text NOT NULL,
	`sentido` text NOT NULL,
	`valor_centavos` integer NOT NULL,
	`data` text NOT NULL,
	`mes_caixa` text NOT NULL,
	`descricao` text NOT NULL,
	`categoria_id` integer,
	`forma_pagamento` text,
	`cartao_id` integer,
	`conferido` integer NOT NULL,
	`estado` text DEFAULT 'interpretado' NOT NULL,
	`motivo_fora` text,
	`juntado_com_id` integer,
	`entrada_id` integer,
	`conta_fixa_id` integer,
	`lancamento_bruto_id` integer,
	`conta_banco_id` integer,
	`compra_parcelada_id` integer,
	`numero_parcela` integer,
	`fatura_cartao_id` integer,
	`fatura_mes` text,
	`categoria_definida_por` text,
	`ligacao_definida_por` text,
	`estado_definido_por` text,
	FOREIGN KEY (`categoria_id`) REFERENCES `categoria`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`cartao_id`) REFERENCES `cartao`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`juntado_com_id`) REFERENCES `lancamento`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`entrada_id`) REFERENCES `entrada`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`conta_fixa_id`) REFERENCES `conta_fixa`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`lancamento_bruto_id`) REFERENCES `lancamento_bruto`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`conta_banco_id`) REFERENCES `conta_banco`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`compra_parcelada_id`) REFERENCES `compra_parcelada`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`fatura_cartao_id`) REFERENCES `cartao`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "lancamento_origem" CHECK("origem" IN ('banco', 'chat', 'tela')),
	CONSTRAINT "lancamento_sentido" CHECK("sentido" IN ('entra', 'sai')),
	CONSTRAINT "lancamento_valor" CHECK("valor_centavos" > 0),
	CONSTRAINT "lancamento_data" CHECK("data" GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
	CONSTRAINT "lancamento_mes_caixa" CHECK("mes_caixa" GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]'),
	CONSTRAINT "lancamento_conferido" CHECK("conferido" IN (0, 1)),
	CONSTRAINT "lancamento_estado" CHECK("estado" IN ('interpretado', 'fora_da_conta', 'juntado', 'sumiu')),
	CONSTRAINT "lancamento_motivo_fora" CHECK("motivo_fora" IN ('transferencia', 'fatura', 'pessoa')),
	CONSTRAINT "lancamento_forma_pagamento" CHECK("forma_pagamento" IN ('pix', 'debito', 'dinheiro', 'cartao', 'outro')),
	CONSTRAINT "lancamento_categoria_definida_por" CHECK("categoria_definida_por" IN ('pessoa', 'regra', 'pluggy', 'ia')),
	CONSTRAINT "lancamento_ligacao_definida_por" CHECK("ligacao_definida_por" IN ('pessoa', 'regra', 'pluggy', 'ia')),
	CONSTRAINT "lancamento_estado_definido_por" CHECK("estado_definido_por" IN ('pessoa', 'regra', 'pluggy', 'ia')),
	CONSTRAINT "lancamento_numero_parcela" CHECK("numero_parcela" >= 1),
	CONSTRAINT "lancamento_fatura_mes" CHECK("fatura_mes" GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]'),
	CONSTRAINT "lancamento_uma_ligacao" CHECK(("entrada_id" IS NOT NULL) + ("conta_fixa_id" IS NOT NULL) + ("compra_parcelada_id" IS NOT NULL) + ("fatura_cartao_id" IS NOT NULL) <= 1),
	CONSTRAINT "lancamento_entrada_entra" CHECK("entrada_id" IS NULL OR "sentido" = 'entra'),
	CONSTRAINT "lancamento_conta_fixa_sai" CHECK("conta_fixa_id" IS NULL OR "sentido" = 'sai'),
	CONSTRAINT "lancamento_parcela_sai" CHECK("compra_parcelada_id" IS NULL OR "sentido" = 'sai'),
	CONSTRAINT "lancamento_fatura_sai" CHECK("fatura_cartao_id" IS NULL OR "sentido" = 'sai'),
	CONSTRAINT "lancamento_ligacao_definida" CHECK(("ligacao_definida_por" IS NOT NULL) = ("entrada_id" IS NOT NULL OR "conta_fixa_id" IS NOT NULL OR "compra_parcelada_id" IS NOT NULL OR "fatura_cartao_id" IS NOT NULL)),
	CONSTRAINT "lancamento_parcela_tem_numero" CHECK(("numero_parcela" IS NOT NULL) = ("compra_parcelada_id" IS NOT NULL)),
	CONSTRAINT "lancamento_fatura_tem_mes" CHECK(("fatura_mes" IS NOT NULL) = ("fatura_cartao_id" IS NOT NULL)),
	CONSTRAINT "lancamento_fatura_fora" CHECK(("motivo_fora" IS 'fatura') = ("fatura_cartao_id" IS NOT NULL)),
	CONSTRAINT "lancamento_banco_tem_bruto" CHECK(("origem" = 'banco') = ("lancamento_bruto_id" IS NOT NULL)),
	CONSTRAINT "lancamento_categoria_definida" CHECK(("categoria_definida_por" IS NOT NULL) = ("categoria_id" IS NOT NULL)),
	CONSTRAINT "lancamento_fora_tem_motivo" CHECK(("estado" = 'fora_da_conta') = ("motivo_fora" IS NOT NULL)),
	CONSTRAINT "lancamento_juntado_tem_par" CHECK(("estado" = 'juntado') = ("juntado_com_id" IS NOT NULL)),
	CONSTRAINT "lancamento_juntado_outro" CHECK("juntado_com_id" <> "id"),
	CONSTRAINT "lancamento_sumiu_banco" CHECK("estado" <> 'sumiu' OR "origem" = 'banco'),
	CONSTRAINT "lancamento_cartao" CHECK(("forma_pagamento" IS 'cartao') = ("cartao_id" IS NOT NULL)),
	CONSTRAINT "lancamento_saida_tem_forma" CHECK("sentido" <> 'sai' OR "forma_pagamento" IS NOT NULL)
);
--> statement-breakpoint
INSERT INTO `__new_lancamento`("id", "criado_em", "origem", "sentido", "valor_centavos", "data", "mes_caixa", "descricao", "categoria_id", "forma_pagamento", "cartao_id", "conferido", "estado", "motivo_fora", "juntado_com_id", "entrada_id", "conta_fixa_id", "categoria_definida_por", "ligacao_definida_por", "estado_definido_por") SELECT "id", "criado_em", "origem", "sentido", "valor_centavos", "data", "mes_caixa", "descricao", "categoria_id", "forma_pagamento", "cartao_id", "conferido", "estado", "motivo_fora", "juntado_com_id", "entrada_id", "conta_fixa_id", "categoria_definida_por", "ligacao_definida_por", "estado_definido_por" FROM `lancamento`;--> statement-breakpoint
DROP TABLE `lancamento`;--> statement-breakpoint
ALTER TABLE `__new_lancamento` RENAME TO `lancamento`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `lancamento_lancamento_bruto_id_unique` ON `lancamento` (`lancamento_bruto_id`);--> statement-breakpoint
CREATE INDEX `lancamento_mes_estado` ON `lancamento` (`mes_caixa`,`estado`);--> statement-breakpoint
CREATE INDEX `lancamento_cartao_mes` ON `lancamento` (`cartao_id`,`mes_caixa`);--> statement-breakpoint
CREATE INDEX `lancamento_conferido` ON `lancamento` (`conferido`);