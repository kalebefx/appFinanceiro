-- O cartão "cabe?" do chat que guardou o desejo (S03, QA de uso): um cartão guarda um desejo só.
-- Só colunas novas e vazias: a versão anterior do código continua funcionando com este banco.
ALTER TABLE `desejo` ADD `mensagem_id` integer REFERENCES `mensagem`(`id`) ON UPDATE no action ON DELETE restrict;--> statement-breakpoint
ALTER TABLE `desejo` ADD `mensagem_posicao` integer;--> statement-breakpoint
CREATE UNIQUE INDEX `desejo_um_por_cartao` ON `desejo` (`mensagem_id`,`mensagem_posicao`) WHERE excluido_em IS NULL AND situacao <> 'desistiu';
