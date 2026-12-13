# Erros que cometemos

Os erros apontados nos PRs e nas revisões, por semana: o que estava errado, o certo e por quê. Entra antes do merge (`docs/processo.md`, bloco 5).

## S01 (14/12 → 20/12/2026)

| Onde | Errado | Certo | Por quê |
| --- | --- | --- | --- |
| PR #2 (`dinheiro.ts`, `datas.ts`) | `'2026-02-01T00:00:00+00:00'` virava 31/01; `diasNoMes('2026-13')` respondia 31; `formatarReais(1990.5)` escrevia "R$ 19,90.5"; `' R$ 19,90'` era recusado | Meia-noite UTC em qualquer escrita é "sem horário" (RN27); mês fora de 01–12 e centavo não inteiro dão erro; espaço antes do "R$" é aceito | Entrada estranha não pode virar número errado calado. Cada caso ganhou um teste antes da correção |
| PRs #5, #6 e #7 | O PR #6 foi aberto em cima da branch do #5; o merge do #5 apagou a branch, e o GitHub fechou o #6 sozinho | Quando um card vira dois PRs, abrir o segundo só depois do merge do primeiro, ou não apagar a branch do primeiro até o segundo mudar de base | PR fechado sem merge some da fila; o commit teve de ser reaplicado num PR novo (#7) |
| PR #3 | O `prettier --check` acusava todos os arquivos no Windows, mas passava no CI | `.gitattributes` com `* text=auto eol=lf` | O `core.autocrlf` do Windows trocava as quebras de linha ao baixar os arquivos |
| PR #8 | O `pnpm install` falhava no Windows ao recompilar o `better-sqlite3` (pedia o Visual Studio) | Não liberar o script de instalação dele (`ignoredBuiltDependencies`): o pacote já traz o binário pronto | Script liberado sem necessidade quebra a instalação em máquina sem compilador |
| Revisão do dia (`desfazer.ts`) | Desfazer a criação de uma categoria já usada num gasto dava "Algo deu errado do nosso lado" (o banco recusava apagar) | Conferir o erro de chave estrangeira e responder `CONFLITO`: "Isso já está em uso. Desfaça antes o que usa este item." | Erro que a pessoa não consegue resolver tentando de novo não pode virar erro interno |
| Revisão do dia (`executar.ts`) | Apagar uma entrada levava junto, em cascata, as exceções dela sem anotar; o Desfazer devolvia a entrada sem as exceções | O `Registro` apaga e anota os filhos em cascata antes da linha-mãe | O que o banco apaga sozinho fica fora do registro de operações, e a sobra muda calada |
| Revisão do dia (`apps/server/package.json`) | O build do servidor deixaria o `@appfinanceiro/core` fora do pacote quando o servidor passasse a usá-lo, e o Node não abre os `.ts` dele em produção | `noExternal` do tsup para o `@appfinanceiro/core` | Os testes rodam com `tsx`; só a publicação mostraria o erro |
| Revisão do dia (`calcular.ts`) | No detalhe de um mês fechado, entrada e conta fixa que não aconteceram apareciam como "atrasado" e "previsto", sem contar no total | Mês fechado mostra só o que aconteceu | O detalhe tem de bater com o total; uma entrada nova aparecia "atrasada" em meses em que nem existia |
| Revisão do dia (`erros.ts`) | Erro inesperado virava 500 sem nada no log | Código curto na mensagem e no log (`journalctl`) | Nunca falhar calado vale também para quem cuida do servidor |
| Revisão da Tarefa 7 (`desfazer.ts`) | Desfazer a exclusão de uma categoria, com outra ativa de mesmo nome criada depois, dava "Algo deu errado do nosso lado" (o índice único recusava voltar) | Conferir o erro de valor repetido e responder `CONFLITO`: "Já existe outro item igual a este. Mude ou exclua o outro antes de desfazer." | Mesmo caso da chave estrangeira: o banco recusa, e a pessoa precisa saber o que fazer |
| Revisão da Tarefa 7 (`categorias.ts`) | Uma das 8 categorias de começo, sem gasto, era apagada de vez, e com ela o `codigo` que traduz a categoria da Pluggy | Categoria com `codigo` só ganha `excluido_em` | A busca do banco (S02) depende desse `codigo`; apagar quebraria a tradução sem aviso |
