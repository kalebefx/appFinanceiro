-- Banco da S03: dívida, desejo e mensagem do chat (plano da S03, Tarefa 2).
-- A execucao, a lancamento e a operacao são reconstruídas para trocar as travas (CHECK) e a chave estrangeira
-- da operacao.mensagem_id. A cópia leva só as colunas que já existiam; divida_id e desejo_id nascem vazios.
-- As chaves estrangeiras ficam desligadas pelo abrirBanco durante a migração (o PRAGMA daqui não vale dentro
-- da transação): sem isso, apagar a operacao antiga apagaria em cascata o operacao_item, e a lancamento
-- antiga levaria as perguntas junto.
CREATE TABLE `desejo` (
	`id` integer PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`descricao` text NOT NULL,
	`numero_parcelas` integer DEFAULT 1 NOT NULL,
	`valor_parcela_centavos` integer NOT NULL,
	`primeira_parcela_centavos` integer NOT NULL,
	`mes` text NOT NULL,
	`situacao` text DEFAULT 'planejado' NOT NULL,
	`situacao_em` text,
	`excluido_em` text,
	CONSTRAINT "desejo_numero_parcelas" CHECK("desejo"."numero_parcelas" >= 1),
	CONSTRAINT "desejo_valor_parcela" CHECK("desejo"."valor_parcela_centavos" > 0),
	CONSTRAINT "desejo_primeira_parcela" CHECK("desejo"."primeira_parcela_centavos" > 0),
	CONSTRAINT "desejo_mes" CHECK("desejo"."mes" GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]'),
	CONSTRAINT "desejo_situacao" CHECK("desejo"."situacao" IN ('planejado', 'comprado', 'desistiu')),
	CONSTRAINT "desejo_situacao_tem_data" CHECK(("desejo"."situacao" = 'planejado') = ("desejo"."situacao_em" IS NULL)),
	CONSTRAINT "desejo_a_vista_um_valor" CHECK("desejo"."numero_parcelas" > 1 OR "desejo"."primeira_parcela_centavos" = "desejo"."valor_parcela_centavos")
);
--> statement-breakpoint
CREATE TABLE `divida` (
	`id` integer PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`pessoa` text NOT NULL,
	`descricao` text NOT NULL,
	`motivo` text,
	`total_centavos` integer NOT NULL,
	`numero_parcelas` integer NOT NULL,
	`valor_parcela_centavos` integer NOT NULL,
	`primeira_parcela_centavos` integer NOT NULL,
	`primeiro_mes` text NOT NULL,
	`juros_mes_centesimos` integer,
	`excluido_em` text,
	CONSTRAINT "divida_total" CHECK("divida"."total_centavos" > 0),
	CONSTRAINT "divida_numero_parcelas" CHECK("divida"."numero_parcelas" >= 1),
	CONSTRAINT "divida_valor_parcela" CHECK("divida"."valor_parcela_centavos" > 0),
	CONSTRAINT "divida_primeira_parcela" CHECK("divida"."primeira_parcela_centavos" > 0),
	CONSTRAINT "divida_primeiro_mes" CHECK("divida"."primeiro_mes" GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]'),
	CONSTRAINT "divida_juros" CHECK("divida"."juros_mes_centesimos" >= 0)
);
--> statement-breakpoint
CREATE TABLE `mensagem` (
	`id` integer PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`papel` text NOT NULL,
	`texto` text NOT NULL,
	`resultado_json` text,
	`chave` text,
	CONSTRAINT "mensagem_papel" CHECK("mensagem"."papel" IN ('pessoa', 'ia')),
	CONSTRAINT "mensagem_chave_da_pessoa" CHECK(("mensagem"."papel" = 'pessoa') = ("mensagem"."chave" IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `mensagem_chave_unique` ON `mensagem` (`chave`);--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_execucao` (
	`id` integer PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`rotina` text NOT NULL,
	`gatilho` text NOT NULL,
	`inicio_em` text NOT NULL,
	`fim_em` text,
	`resultado` text NOT NULL,
	`erro` text,
	`novos` integer,
	CONSTRAINT "execucao_rotina" CHECK("__new_execucao"."rotina" IN ('busca', 'revisao', 'notificacao', 'backup', 'restauracao')),
	CONSTRAINT "execucao_gatilho" CHECK("__new_execucao"."gatilho" IN ('agenda', 'pessoa')),
	CONSTRAINT "execucao_resultado" CHECK("__new_execucao"."resultado" IN ('rodando', 'ok', 'sem_novidade', 'falhou')),
	CONSTRAINT "execucao_rodando_sem_fim" CHECK(("__new_execucao"."resultado" = 'rodando') = ("__new_execucao"."fim_em" IS NULL)),
	CONSTRAINT "execucao_falha_tem_erro" CHECK("__new_execucao"."resultado" <> 'falhou' OR "__new_execucao"."erro" IS NOT NULL),
	CONSTRAINT "execucao_novos" CHECK("__new_execucao"."novos" >= 0)
);
--> statement-breakpoint
INSERT INTO `__new_execucao`("id", "criado_em", "rotina", "gatilho", "inicio_em", "fim_em", "resultado", "erro", "novos") SELECT "id", "criado_em", "rotina", "gatilho", "inicio_em", "fim_em", "resultado", "erro", "novos" FROM `execucao`;--> statement-breakpoint
DROP TABLE `execucao`;--> statement-breakpoint
ALTER TABLE `__new_execucao` RENAME TO `execucao`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `execucao_uma_rodando` ON `execucao` (`rotina`) WHERE resultado = 'rodando';--> statement-breakpoint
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
	`divida_id` integer,
	`desejo_id` integer,
	FOREIGN KEY (`categoria_id`) REFERENCES `categoria`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`cartao_id`) REFERENCES `cartao`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`juntado_com_id`) REFERENCES `lancamento`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`entrada_id`) REFERENCES `entrada`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`conta_fixa_id`) REFERENCES `conta_fixa`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`lancamento_bruto_id`) REFERENCES `lancamento_bruto`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`conta_banco_id`) REFERENCES `conta_banco`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`compra_parcelada_id`) REFERENCES `compra_parcelada`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`fatura_cartao_id`) REFERENCES `cartao`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`divida_id`) REFERENCES `divida`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`desejo_id`) REFERENCES `desejo`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "lancamento_origem" CHECK("__new_lancamento"."origem" IN ('banco', 'chat', 'tela')),
	CONSTRAINT "lancamento_sentido" CHECK("__new_lancamento"."sentido" IN ('entra', 'sai')),
	CONSTRAINT "lancamento_valor" CHECK("__new_lancamento"."valor_centavos" > 0),
	CONSTRAINT "lancamento_data" CHECK("__new_lancamento"."data" GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
	CONSTRAINT "lancamento_mes_caixa" CHECK("__new_lancamento"."mes_caixa" GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]'),
	CONSTRAINT "lancamento_conferido" CHECK("__new_lancamento"."conferido" IN (0, 1)),
	CONSTRAINT "lancamento_estado" CHECK("__new_lancamento"."estado" IN ('interpretado', 'fora_da_conta', 'juntado', 'sumiu')),
	CONSTRAINT "lancamento_motivo_fora" CHECK("__new_lancamento"."motivo_fora" IN ('transferencia', 'fatura', 'pessoa')),
	CONSTRAINT "lancamento_forma_pagamento" CHECK("__new_lancamento"."forma_pagamento" IN ('pix', 'debito', 'dinheiro', 'cartao', 'outro')),
	CONSTRAINT "lancamento_categoria_definida_por" CHECK("__new_lancamento"."categoria_definida_por" IN ('pessoa', 'regra', 'pluggy', 'ia')),
	CONSTRAINT "lancamento_ligacao_definida_por" CHECK("__new_lancamento"."ligacao_definida_por" IN ('pessoa', 'regra', 'pluggy', 'ia')),
	CONSTRAINT "lancamento_estado_definido_por" CHECK("__new_lancamento"."estado_definido_por" IN ('pessoa', 'regra', 'pluggy', 'ia')),
	CONSTRAINT "lancamento_numero_parcela" CHECK("__new_lancamento"."numero_parcela" >= 1),
	CONSTRAINT "lancamento_fatura_mes" CHECK("__new_lancamento"."fatura_mes" GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]'),
	CONSTRAINT "lancamento_uma_ligacao" CHECK(("__new_lancamento"."entrada_id" IS NOT NULL) + ("__new_lancamento"."conta_fixa_id" IS NOT NULL) + ("__new_lancamento"."compra_parcelada_id" IS NOT NULL) + ("__new_lancamento"."divida_id" IS NOT NULL) + ("__new_lancamento"."desejo_id" IS NOT NULL) + ("__new_lancamento"."fatura_cartao_id" IS NOT NULL) <= 1),
	CONSTRAINT "lancamento_entrada_entra" CHECK("__new_lancamento"."entrada_id" IS NULL OR "__new_lancamento"."sentido" = 'entra'),
	CONSTRAINT "lancamento_conta_fixa_sai" CHECK("__new_lancamento"."conta_fixa_id" IS NULL OR "__new_lancamento"."sentido" = 'sai'),
	CONSTRAINT "lancamento_parcela_sai" CHECK("__new_lancamento"."compra_parcelada_id" IS NULL OR "__new_lancamento"."sentido" = 'sai'),
	CONSTRAINT "lancamento_fatura_sai" CHECK("__new_lancamento"."fatura_cartao_id" IS NULL OR "__new_lancamento"."sentido" = 'sai'),
	CONSTRAINT "lancamento_divida_sai" CHECK("__new_lancamento"."divida_id" IS NULL OR "__new_lancamento"."sentido" = 'sai'),
	CONSTRAINT "lancamento_desejo_sai" CHECK("__new_lancamento"."desejo_id" IS NULL OR "__new_lancamento"."sentido" = 'sai'),
	CONSTRAINT "lancamento_ligacao_definida" CHECK(("__new_lancamento"."ligacao_definida_por" IS NOT NULL) = ("__new_lancamento"."entrada_id" IS NOT NULL OR "__new_lancamento"."conta_fixa_id" IS NOT NULL OR "__new_lancamento"."compra_parcelada_id" IS NOT NULL OR "__new_lancamento"."divida_id" IS NOT NULL OR "__new_lancamento"."desejo_id" IS NOT NULL OR "__new_lancamento"."fatura_cartao_id" IS NOT NULL)),
	CONSTRAINT "lancamento_parcela_tem_numero" CHECK(("__new_lancamento"."numero_parcela" IS NOT NULL) = ("__new_lancamento"."compra_parcelada_id" IS NOT NULL OR "__new_lancamento"."divida_id" IS NOT NULL)),
	CONSTRAINT "lancamento_fatura_tem_mes" CHECK(("__new_lancamento"."fatura_mes" IS NOT NULL) = ("__new_lancamento"."fatura_cartao_id" IS NOT NULL)),
	CONSTRAINT "lancamento_fatura_fora" CHECK(("__new_lancamento"."motivo_fora" IS 'fatura') = ("__new_lancamento"."fatura_cartao_id" IS NOT NULL)),
	CONSTRAINT "lancamento_banco_tem_bruto" CHECK(("__new_lancamento"."origem" = 'banco') = ("__new_lancamento"."lancamento_bruto_id" IS NOT NULL)),
	CONSTRAINT "lancamento_categoria_definida" CHECK(("__new_lancamento"."categoria_definida_por" IS NOT NULL) = ("__new_lancamento"."categoria_id" IS NOT NULL)),
	CONSTRAINT "lancamento_fora_tem_motivo" CHECK(("__new_lancamento"."estado" = 'fora_da_conta') = ("__new_lancamento"."motivo_fora" IS NOT NULL)),
	CONSTRAINT "lancamento_juntado_tem_par" CHECK(("__new_lancamento"."estado" = 'juntado') = ("__new_lancamento"."juntado_com_id" IS NOT NULL)),
	CONSTRAINT "lancamento_juntado_outro" CHECK("__new_lancamento"."juntado_com_id" <> "__new_lancamento"."id"),
	CONSTRAINT "lancamento_sumiu_banco" CHECK("__new_lancamento"."estado" <> 'sumiu' OR "__new_lancamento"."origem" = 'banco'),
	CONSTRAINT "lancamento_cartao" CHECK(("__new_lancamento"."forma_pagamento" IS 'cartao') = ("__new_lancamento"."cartao_id" IS NOT NULL)),
	CONSTRAINT "lancamento_saida_tem_forma" CHECK("__new_lancamento"."sentido" <> 'sai' OR "__new_lancamento"."forma_pagamento" IS NOT NULL)
);
--> statement-breakpoint
INSERT INTO `__new_lancamento`("id", "criado_em", "origem", "sentido", "valor_centavos", "data", "mes_caixa", "descricao", "categoria_id", "forma_pagamento", "cartao_id", "conferido", "estado", "motivo_fora", "juntado_com_id", "entrada_id", "conta_fixa_id", "lancamento_bruto_id", "conta_banco_id", "compra_parcelada_id", "numero_parcela", "fatura_cartao_id", "fatura_mes", "categoria_definida_por", "ligacao_definida_por", "estado_definido_por") SELECT "id", "criado_em", "origem", "sentido", "valor_centavos", "data", "mes_caixa", "descricao", "categoria_id", "forma_pagamento", "cartao_id", "conferido", "estado", "motivo_fora", "juntado_com_id", "entrada_id", "conta_fixa_id", "lancamento_bruto_id", "conta_banco_id", "compra_parcelada_id", "numero_parcela", "fatura_cartao_id", "fatura_mes", "categoria_definida_por", "ligacao_definida_por", "estado_definido_por" FROM `lancamento`;--> statement-breakpoint
DROP TABLE `lancamento`;--> statement-breakpoint
ALTER TABLE `__new_lancamento` RENAME TO `lancamento`;--> statement-breakpoint
CREATE UNIQUE INDEX `lancamento_lancamento_bruto_id_unique` ON `lancamento` (`lancamento_bruto_id`);--> statement-breakpoint
CREATE INDEX `lancamento_mes_estado` ON `lancamento` (`mes_caixa`,`estado`);--> statement-breakpoint
CREATE INDEX `lancamento_cartao_mes` ON `lancamento` (`cartao_id`,`mes_caixa`);--> statement-breakpoint
CREATE INDEX `lancamento_conferido` ON `lancamento` (`conferido`);--> statement-breakpoint
ALTER TABLE `compra_parcelada` ADD `desejo_id` integer REFERENCES `desejo`(`id`) ON UPDATE no action ON DELETE restrict;--> statement-breakpoint
CREATE UNIQUE INDEX `compra_parcelada_desejo_id_unique` ON `compra_parcelada` (`desejo_id`);--> statement-breakpoint
CREATE TABLE `__new_operacao` (
	`id` integer PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`chave_comando` text NOT NULL,
	`comando` text NOT NULL,
	`quem` text NOT NULL,
	`descricao` text NOT NULL,
	`resposta_json` text,
	`pedido_hash` text,
	`mensagem_id` integer,
	`desfaz_operacao_id` integer,
	FOREIGN KEY (`mensagem_id`) REFERENCES `mensagem`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`desfaz_operacao_id`) REFERENCES `operacao`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "operacao_quem" CHECK("__new_operacao"."quem" IN ('pessoa', 'ia', 'busca'))
);
--> statement-breakpoint
INSERT INTO `__new_operacao`("id", "criado_em", "chave_comando", "comando", "quem", "descricao", "resposta_json", "pedido_hash", "mensagem_id", "desfaz_operacao_id") SELECT "id", "criado_em", "chave_comando", "comando", "quem", "descricao", "resposta_json", "pedido_hash", "mensagem_id", "desfaz_operacao_id" FROM `operacao`;--> statement-breakpoint
DROP TABLE `operacao`;--> statement-breakpoint
ALTER TABLE `__new_operacao` RENAME TO `operacao`;--> statement-breakpoint
CREATE UNIQUE INDEX `operacao_chave_comando_unique` ON `operacao` (`chave_comando`);--> statement-breakpoint
CREATE UNIQUE INDEX `operacao_desfaz_operacao_id_unique` ON `operacao` (`desfaz_operacao_id`);