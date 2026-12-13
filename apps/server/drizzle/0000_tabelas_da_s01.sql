CREATE TABLE `ajuste_sobra` (
	`id` integer PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`desde_mes` text NOT NULL,
	`dia_a_dia_centavos` integer NOT NULL,
	`folga_pct_centesimos` integer DEFAULT 500 NOT NULL,
	`folga_minima_centavos` integer DEFAULT 5000 NOT NULL,
	CONSTRAINT "ajuste_sobra_desde_mes" CHECK("ajuste_sobra"."desde_mes" GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]'),
	CONSTRAINT "ajuste_sobra_dia_a_dia" CHECK("ajuste_sobra"."dia_a_dia_centavos" >= 0),
	CONSTRAINT "ajuste_sobra_folga_pct" CHECK("ajuste_sobra"."folga_pct_centesimos" >= 0),
	CONSTRAINT "ajuste_sobra_folga_minima" CHECK("ajuste_sobra"."folga_minima_centavos" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ajuste_sobra_desde_mes_unique` ON `ajuste_sobra` (`desde_mes`);--> statement-breakpoint
CREATE TABLE `categoria` (
	`id` integer PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`nome` text NOT NULL,
	`tipo` text NOT NULL,
	`codigo` text,
	`ordem` integer NOT NULL,
	`excluido_em` text,
	CONSTRAINT "categoria_tipo" CHECK("categoria"."tipo" IN ('gasto', 'entrada')),
	CONSTRAINT "categoria_ordem" CHECK("categoria"."ordem" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `categoria_codigo_unique` ON `categoria` (`codigo`);--> statement-breakpoint
CREATE UNIQUE INDEX `categoria_nome_ativa` ON `categoria` (`nome`) WHERE excluido_em IS NULL;--> statement-breakpoint
CREATE TABLE `configuracao` (
	`id` integer PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`senha_hash` text,
	`tentativas_erradas` integer DEFAULT 0 NOT NULL,
	`bloqueado_ate` text,
	`horario_notificacao` text DEFAULT '08:00' NOT NULL,
	`tema` text DEFAULT 'sistema' NOT NULL,
	CONSTRAINT "configuracao_uma_linha" CHECK("configuracao"."id" = 1),
	CONSTRAINT "configuracao_tentativas" CHECK("configuracao"."tentativas_erradas" >= 0),
	CONSTRAINT "configuracao_horario" CHECK("configuracao"."horario_notificacao" GLOB '[0-2][0-9]:[0-5][0-9]'),
	CONSTRAINT "configuracao_tema" CHECK("configuracao"."tema" IN ('claro', 'escuro', 'sistema'))
);
--> statement-breakpoint
CREATE TABLE `conta_fixa` (
	`id` integer PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`nome` text NOT NULL,
	`tipo` text NOT NULL,
	`valor_centavos` integer NOT NULL,
	`valor_varia` integer NOT NULL,
	`dia_vencimento` integer NOT NULL,
	`documento` text,
	`nome_extrato` text,
	`excluido_em` text,
	CONSTRAINT "conta_fixa_tipo" CHECK("conta_fixa"."tipo" IN ('moradia', 'internet_telefone', 'assinaturas', 'educacao', 'transporte', 'saude', 'outro')),
	CONSTRAINT "conta_fixa_valor" CHECK("conta_fixa"."valor_centavos" > 0),
	CONSTRAINT "conta_fixa_valor_varia" CHECK("conta_fixa"."valor_varia" IN (0, 1)),
	CONSTRAINT "conta_fixa_dia_vencimento" CHECK("conta_fixa"."dia_vencimento" BETWEEN 1 AND 31),
	CONSTRAINT "conta_fixa_documento" CHECK("conta_fixa"."documento" NOT GLOB '*[^0-9]*')
);
--> statement-breakpoint
CREATE TABLE `conta_fixa_status` (
	`id` integer PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`conta_fixa_id` integer NOT NULL,
	`status` text NOT NULL,
	`desde_mes` text NOT NULL,
	FOREIGN KEY (`conta_fixa_id`) REFERENCES `conta_fixa`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "conta_fixa_status_status" CHECK("conta_fixa_status"."status" IN ('ativa', 'pausada')),
	CONSTRAINT "conta_fixa_status_desde_mes" CHECK("conta_fixa_status"."desde_mes" GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `conta_fixa_status_conta_mes` ON `conta_fixa_status` (`conta_fixa_id`,`desde_mes`);--> statement-breakpoint
CREATE TABLE `entrada` (
	`id` integer PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`nome` text NOT NULL,
	`tipo` text NOT NULL,
	`valor_centavos` integer NOT NULL,
	`certeza` text NOT NULL,
	`recorrente` integer NOT NULL,
	`dia_inicio` integer,
	`dia_fim` integer,
	`mes` text,
	`documento` text,
	`nome_extrato` text,
	`excluido_em` text,
	CONSTRAINT "entrada_tipo" CHECK("entrada"."tipo" IN ('salario', 'freela', 'extra', 'outro')),
	CONSTRAINT "entrada_valor" CHECK("entrada"."valor_centavos" > 0),
	CONSTRAINT "entrada_certeza" CHECK("entrada"."certeza" IN ('certa', 'incerta')),
	CONSTRAINT "entrada_recorrente" CHECK("entrada"."recorrente" IN (0, 1)),
	CONSTRAINT "entrada_dia_inicio" CHECK("entrada"."dia_inicio" BETWEEN 1 AND 31),
	CONSTRAINT "entrada_dia_fim" CHECK("entrada"."dia_fim" BETWEEN 1 AND 31),
	CONSTRAINT "entrada_mes" CHECK("entrada"."mes" GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]'),
	CONSTRAINT "entrada_documento" CHECK("entrada"."documento" NOT GLOB '*[^0-9]*'),
	CONSTRAINT "entrada_janela_ou_mes" CHECK(("entrada"."recorrente" = 1 AND "entrada"."mes" IS NULL AND "entrada"."dia_inicio" IS NOT NULL AND "entrada"."dia_fim" IS NOT NULL)
        OR ("entrada"."recorrente" = 0 AND "entrada"."mes" IS NOT NULL)),
	CONSTRAINT "entrada_janela_inteira" CHECK(("entrada"."dia_inicio" IS NULL) = ("entrada"."dia_fim" IS NULL))
);
--> statement-breakpoint
CREATE TABLE `excecao_mes` (
	`id` integer PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`entrada_id` integer NOT NULL,
	`mes` text NOT NULL,
	`tipo` text NOT NULL,
	`data_nova` text,
	FOREIGN KEY (`entrada_id`) REFERENCES `entrada`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "excecao_mes_mes" CHECK("excecao_mes"."mes" GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]'),
	CONSTRAINT "excecao_mes_tipo" CHECK("excecao_mes"."tipo" IN ('nao_vai_vir', 'data_nova')),
	CONSTRAINT "excecao_mes_data_nova" CHECK("excecao_mes"."data_nova" GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
	CONSTRAINT "excecao_mes_data_nova_so_no_tipo" CHECK(("excecao_mes"."tipo" = 'data_nova') = ("excecao_mes"."data_nova" IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `excecao_mes_entrada_mes` ON `excecao_mes` (`entrada_id`,`mes`);--> statement-breakpoint
CREATE TABLE `execucao` (
	`id` integer PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`rotina` text NOT NULL,
	`gatilho` text NOT NULL,
	`inicio_em` text NOT NULL,
	`fim_em` text,
	`resultado` text NOT NULL,
	`erro` text,
	`novos` integer,
	CONSTRAINT "execucao_rotina" CHECK("execucao"."rotina" IN ('busca', 'revisao', 'notificacao', 'backup')),
	CONSTRAINT "execucao_gatilho" CHECK("execucao"."gatilho" IN ('agenda', 'pessoa')),
	CONSTRAINT "execucao_resultado" CHECK("execucao"."resultado" IN ('rodando', 'ok', 'sem_novidade', 'falhou')),
	CONSTRAINT "execucao_rodando_sem_fim" CHECK(("execucao"."resultado" = 'rodando') = ("execucao"."fim_em" IS NULL)),
	CONSTRAINT "execucao_falha_tem_erro" CHECK("execucao"."resultado" <> 'falhou' OR "execucao"."erro" IS NOT NULL),
	CONSTRAINT "execucao_novos" CHECK("execucao"."novos" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `execucao_uma_rodando` ON `execucao` (`rotina`) WHERE resultado = 'rodando';--> statement-breakpoint
CREATE TABLE `lancamento` (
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
	`categoria_definida_por` text,
	`ligacao_definida_por` text,
	`estado_definido_por` text,
	FOREIGN KEY (`categoria_id`) REFERENCES `categoria`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`juntado_com_id`) REFERENCES `lancamento`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`entrada_id`) REFERENCES `entrada`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`conta_fixa_id`) REFERENCES `conta_fixa`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "lancamento_origem" CHECK("lancamento"."origem" IN ('banco', 'chat', 'tela')),
	CONSTRAINT "lancamento_sentido" CHECK("lancamento"."sentido" IN ('entra', 'sai')),
	CONSTRAINT "lancamento_valor" CHECK("lancamento"."valor_centavos" > 0),
	CONSTRAINT "lancamento_data" CHECK("lancamento"."data" GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
	CONSTRAINT "lancamento_mes_caixa" CHECK("lancamento"."mes_caixa" GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]'),
	CONSTRAINT "lancamento_conferido" CHECK("lancamento"."conferido" IN (0, 1)),
	CONSTRAINT "lancamento_estado" CHECK("lancamento"."estado" IN ('interpretado', 'fora_da_conta', 'juntado', 'sumiu')),
	CONSTRAINT "lancamento_motivo_fora" CHECK("lancamento"."motivo_fora" IN ('transferencia', 'fatura', 'pessoa')),
	CONSTRAINT "lancamento_forma_pagamento" CHECK("lancamento"."forma_pagamento" IN ('pix', 'debito', 'dinheiro', 'cartao', 'outro')),
	CONSTRAINT "lancamento_categoria_definida_por" CHECK("lancamento"."categoria_definida_por" IN ('pessoa', 'regra', 'pluggy', 'ia')),
	CONSTRAINT "lancamento_ligacao_definida_por" CHECK("lancamento"."ligacao_definida_por" IN ('pessoa', 'regra', 'pluggy', 'ia')),
	CONSTRAINT "lancamento_estado_definido_por" CHECK("lancamento"."estado_definido_por" IN ('pessoa', 'regra', 'pluggy', 'ia')),
	CONSTRAINT "lancamento_uma_ligacao" CHECK(("lancamento"."entrada_id" IS NOT NULL) + ("lancamento"."conta_fixa_id" IS NOT NULL) <= 1),
	CONSTRAINT "lancamento_entrada_entra" CHECK("lancamento"."entrada_id" IS NULL OR "lancamento"."sentido" = 'entra'),
	CONSTRAINT "lancamento_conta_fixa_sai" CHECK("lancamento"."conta_fixa_id" IS NULL OR "lancamento"."sentido" = 'sai'),
	CONSTRAINT "lancamento_ligacao_definida" CHECK(("lancamento"."ligacao_definida_por" IS NOT NULL) = ("lancamento"."entrada_id" IS NOT NULL OR "lancamento"."conta_fixa_id" IS NOT NULL)),
	CONSTRAINT "lancamento_categoria_definida" CHECK(("lancamento"."categoria_definida_por" IS NOT NULL) = ("lancamento"."categoria_id" IS NOT NULL)),
	CONSTRAINT "lancamento_fora_tem_motivo" CHECK(("lancamento"."estado" = 'fora_da_conta') = ("lancamento"."motivo_fora" IS NOT NULL)),
	CONSTRAINT "lancamento_juntado_tem_par" CHECK(("lancamento"."estado" = 'juntado') = ("lancamento"."juntado_com_id" IS NOT NULL)),
	CONSTRAINT "lancamento_juntado_outro" CHECK("lancamento"."juntado_com_id" <> "lancamento"."id"),
	CONSTRAINT "lancamento_sumiu_banco" CHECK("lancamento"."estado" <> 'sumiu' OR "lancamento"."origem" = 'banco'),
	CONSTRAINT "lancamento_cartao" CHECK(("lancamento"."forma_pagamento" IS 'cartao') = ("lancamento"."cartao_id" IS NOT NULL)),
	CONSTRAINT "lancamento_saida_tem_forma" CHECK("lancamento"."sentido" <> 'sai' OR "lancamento"."forma_pagamento" IS NOT NULL)
);
--> statement-breakpoint
CREATE INDEX `lancamento_mes_estado` ON `lancamento` (`mes_caixa`,`estado`);--> statement-breakpoint
CREATE INDEX `lancamento_cartao_mes` ON `lancamento` (`cartao_id`,`mes_caixa`);--> statement-breakpoint
CREATE INDEX `lancamento_conferido` ON `lancamento` (`conferido`);--> statement-breakpoint
CREATE TABLE `operacao` (
	`id` integer PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`chave_comando` text NOT NULL,
	`comando` text NOT NULL,
	`quem` text NOT NULL,
	`descricao` text NOT NULL,
	`resposta_json` text,
	`mensagem_id` integer,
	`desfaz_operacao_id` integer,
	FOREIGN KEY (`desfaz_operacao_id`) REFERENCES `operacao`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "operacao_quem" CHECK("operacao"."quem" IN ('pessoa', 'ia', 'busca'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `operacao_chave_comando_unique` ON `operacao` (`chave_comando`);--> statement-breakpoint
CREATE UNIQUE INDEX `operacao_desfaz_operacao_id_unique` ON `operacao` (`desfaz_operacao_id`);--> statement-breakpoint
CREATE TABLE `operacao_item` (
	`id` integer PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`operacao_id` integer NOT NULL,
	`tabela` text NOT NULL,
	`registro_id` integer NOT NULL,
	`versao` integer NOT NULL,
	`antes_json` text,
	`depois_json` text,
	FOREIGN KEY (`operacao_id`) REFERENCES `operacao`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "operacao_item_versao" CHECK("operacao_item"."versao" >= 1),
	CONSTRAINT "operacao_item_algum_lado" CHECK("operacao_item"."antes_json" IS NOT NULL OR "operacao_item"."depois_json" IS NOT NULL)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `operacao_item_versao_unica` ON `operacao_item` (`tabela`,`registro_id`,`versao`);--> statement-breakpoint
CREATE TABLE `sessao` (
	`id` integer PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`token_hash` text NOT NULL,
	`aparelho` text,
	`ultimo_uso_em` text NOT NULL,
	`expira_em` text NOT NULL,
	`push_assinatura_json` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sessao_token_hash_unique` ON `sessao` (`token_hash`);--> statement-breakpoint
-- Semente (escrita à mão): as 8 categorias de gasto do protótipo, com o codigo fixo (RNF12), e a linha única da configuracao.
INSERT INTO `categoria` (`criado_em`, `nome`, `tipo`, `codigo`, `ordem`) VALUES
	(strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), 'Alimentação', 'gasto', 'alimentacao', 1),
	(strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), 'Transporte', 'gasto', 'transporte', 2),
	(strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), 'Casa', 'gasto', 'casa', 3),
	(strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), 'Saúde', 'gasto', 'saude', 4),
	(strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), 'Estudos', 'gasto', 'estudos', 5),
	(strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), 'Lazer', 'gasto', 'lazer', 6),
	(strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), 'Compras', 'gasto', 'compras', 7),
	(strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), 'Outro', 'gasto', 'outro', 8);
--> statement-breakpoint
INSERT INTO `configuracao` (`id`, `criado_em`, `horario_notificacao`, `tema`) VALUES
	(1, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), '08:00', 'sistema');
