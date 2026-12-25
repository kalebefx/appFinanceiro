-- Banco de janeiro (plano do fim da V01, card 4.2): conta futura, valor a receber, reserva e valor inicial do Guardado.
-- As quatro de uma vez: a lancamento é reconstruída uma vez só, para ganhar as duas ligações e as travas delas.
-- A cópia leva só as colunas que já existiam (o gerador punha as novas também, e a leitura falharia).
-- As chaves estrangeiras ficam desligadas pelo abrirBanco durante a migração, como na 0003.
CREATE TABLE `conta_futura` (
	`id` integer PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`descricao` text NOT NULL,
	`valor_centavos` integer NOT NULL,
	`vencimento` text NOT NULL,
	`categoria_id` integer,
	`excluido_em` text,
	FOREIGN KEY (`categoria_id`) REFERENCES `categoria`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "conta_futura_valor" CHECK("conta_futura"."valor_centavos" > 0),
	CONSTRAINT "conta_futura_vencimento" CHECK("conta_futura"."vencimento" GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]')
);
--> statement-breakpoint
CREATE TABLE `guardado_inicial` (
	`id` integer PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`valor_centavos` integer NOT NULL,
	`mes_inicio` text NOT NULL,
	CONSTRAINT "guardado_inicial_uma_linha" CHECK("guardado_inicial"."id" = 1),
	CONSTRAINT "guardado_inicial_mes" CHECK("guardado_inicial"."mes_inicio" GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]')
);
--> statement-breakpoint
CREATE TABLE `reserva_guardado` (
	`id` integer PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`mes` text NOT NULL,
	`valor_centavos` integer NOT NULL,
	`desejo_id` integer,
	FOREIGN KEY (`desejo_id`) REFERENCES `desejo`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "reserva_guardado_mes" CHECK("reserva_guardado"."mes" GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]'),
	CONSTRAINT "reserva_guardado_valor" CHECK("reserva_guardado"."valor_centavos" > 0)
);
--> statement-breakpoint
CREATE TABLE `valor_a_receber` (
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
	`conta_como_certo` integer DEFAULT 0 NOT NULL,
	`documento` text,
	`excluido_em` text,
	CONSTRAINT "valor_a_receber_total" CHECK("valor_a_receber"."total_centavos" > 0),
	CONSTRAINT "valor_a_receber_numero_parcelas" CHECK("valor_a_receber"."numero_parcelas" >= 1),
	CONSTRAINT "valor_a_receber_valor_parcela" CHECK("valor_a_receber"."valor_parcela_centavos" > 0),
	CONSTRAINT "valor_a_receber_primeira_parcela" CHECK("valor_a_receber"."primeira_parcela_centavos" > 0),
	CONSTRAINT "valor_a_receber_primeiro_mes" CHECK("valor_a_receber"."primeiro_mes" GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]'),
	CONSTRAINT "valor_a_receber_certo" CHECK("valor_a_receber"."conta_como_certo" IN (0, 1)),
	CONSTRAINT "valor_a_receber_documento" CHECK("valor_a_receber"."documento" NOT GLOB '*[^0-9]*')
);
--> statement-breakpoint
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
	`divida_id` integer,
	`desejo_id` integer,
	`conta_futura_id` integer,
	`valor_a_receber_id` integer,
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
	FOREIGN KEY (`conta_futura_id`) REFERENCES `conta_futura`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`valor_a_receber_id`) REFERENCES `valor_a_receber`(`id`) ON UPDATE no action ON DELETE restrict,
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
	CONSTRAINT "lancamento_uma_ligacao" CHECK(("__new_lancamento"."entrada_id" IS NOT NULL) + ("__new_lancamento"."conta_fixa_id" IS NOT NULL) + ("__new_lancamento"."compra_parcelada_id" IS NOT NULL) + ("__new_lancamento"."divida_id" IS NOT NULL) + ("__new_lancamento"."desejo_id" IS NOT NULL) + ("__new_lancamento"."fatura_cartao_id" IS NOT NULL) + ("__new_lancamento"."conta_futura_id" IS NOT NULL) + ("__new_lancamento"."valor_a_receber_id" IS NOT NULL) <= 1),
	CONSTRAINT "lancamento_entrada_entra" CHECK("__new_lancamento"."entrada_id" IS NULL OR "__new_lancamento"."sentido" = 'entra'),
	CONSTRAINT "lancamento_conta_fixa_sai" CHECK("__new_lancamento"."conta_fixa_id" IS NULL OR "__new_lancamento"."sentido" = 'sai'),
	CONSTRAINT "lancamento_parcela_sai" CHECK("__new_lancamento"."compra_parcelada_id" IS NULL OR "__new_lancamento"."sentido" = 'sai'),
	CONSTRAINT "lancamento_fatura_sai" CHECK("__new_lancamento"."fatura_cartao_id" IS NULL OR "__new_lancamento"."sentido" = 'sai'),
	CONSTRAINT "lancamento_divida_sai" CHECK("__new_lancamento"."divida_id" IS NULL OR "__new_lancamento"."sentido" = 'sai'),
	CONSTRAINT "lancamento_desejo_sai" CHECK("__new_lancamento"."desejo_id" IS NULL OR "__new_lancamento"."sentido" = 'sai'),
	CONSTRAINT "lancamento_conta_futura_sai" CHECK("__new_lancamento"."conta_futura_id" IS NULL OR "__new_lancamento"."sentido" = 'sai'),
	CONSTRAINT "lancamento_a_receber_entra" CHECK("__new_lancamento"."valor_a_receber_id" IS NULL OR "__new_lancamento"."sentido" = 'entra'),
	CONSTRAINT "lancamento_ligacao_definida" CHECK(("__new_lancamento"."ligacao_definida_por" IS NOT NULL) = ("__new_lancamento"."entrada_id" IS NOT NULL OR "__new_lancamento"."conta_fixa_id" IS NOT NULL OR "__new_lancamento"."compra_parcelada_id" IS NOT NULL OR "__new_lancamento"."divida_id" IS NOT NULL OR "__new_lancamento"."desejo_id" IS NOT NULL OR "__new_lancamento"."fatura_cartao_id" IS NOT NULL OR "__new_lancamento"."conta_futura_id" IS NOT NULL OR "__new_lancamento"."valor_a_receber_id" IS NOT NULL)),
	CONSTRAINT "lancamento_parcela_tem_numero" CHECK(("__new_lancamento"."numero_parcela" IS NOT NULL) = ("__new_lancamento"."compra_parcelada_id" IS NOT NULL OR "__new_lancamento"."divida_id" IS NOT NULL OR "__new_lancamento"."valor_a_receber_id" IS NOT NULL)),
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
INSERT INTO `__new_lancamento`("id", "criado_em", "origem", "sentido", "valor_centavos", "data", "mes_caixa", "descricao", "categoria_id", "forma_pagamento", "cartao_id", "conferido", "estado", "motivo_fora", "juntado_com_id", "entrada_id", "conta_fixa_id", "lancamento_bruto_id", "conta_banco_id", "compra_parcelada_id", "numero_parcela", "fatura_cartao_id", "fatura_mes", "categoria_definida_por", "ligacao_definida_por", "estado_definido_por", "divida_id", "desejo_id") SELECT "id", "criado_em", "origem", "sentido", "valor_centavos", "data", "mes_caixa", "descricao", "categoria_id", "forma_pagamento", "cartao_id", "conferido", "estado", "motivo_fora", "juntado_com_id", "entrada_id", "conta_fixa_id", "lancamento_bruto_id", "conta_banco_id", "compra_parcelada_id", "numero_parcela", "fatura_cartao_id", "fatura_mes", "categoria_definida_por", "ligacao_definida_por", "estado_definido_por", "divida_id", "desejo_id" FROM `lancamento`;--> statement-breakpoint
DROP TABLE `lancamento`;--> statement-breakpoint
ALTER TABLE `__new_lancamento` RENAME TO `lancamento`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `lancamento_lancamento_bruto_id_unique` ON `lancamento` (`lancamento_bruto_id`);--> statement-breakpoint
CREATE INDEX `lancamento_mes_estado` ON `lancamento` (`mes_caixa`,`estado`);--> statement-breakpoint
CREATE INDEX `lancamento_cartao_mes` ON `lancamento` (`cartao_id`,`mes_caixa`);--> statement-breakpoint
CREATE INDEX `lancamento_conferido` ON `lancamento` (`conferido`);