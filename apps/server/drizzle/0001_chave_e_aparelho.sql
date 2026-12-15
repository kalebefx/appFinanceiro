CREATE TABLE `aparelho_conhecido` (
	`id` integer PRIMARY KEY NOT NULL,
	`criado_em` text NOT NULL,
	`token_hash` text NOT NULL,
	`tentativas_erradas` integer DEFAULT 0 NOT NULL,
	`bloqueado_ate` text,
	`ultimo_uso_em` text NOT NULL,
	CONSTRAINT "aparelho_conhecido_tentativas" CHECK("aparelho_conhecido"."tentativas_erradas" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `aparelho_conhecido_token_hash_unique` ON `aparelho_conhecido` (`token_hash`);--> statement-breakpoint
ALTER TABLE `operacao` ADD `pedido_hash` text;