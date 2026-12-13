# Erros que cometemos

Os erros apontados nos PRs e nas revisões, por semana: o que estava errado, o certo e por quê. Entra antes do merge (`docs/processo.md`, bloco 5).

## S01 (14/12 → 20/12/2026)

| Onde | Errado | Certo | Por quê |
| --- | --- | --- | --- |
| PR #2 (`dinheiro.ts`, `datas.ts`) | `'2026-02-01T00:00:00+00:00'` virava 31/01; `diasNoMes('2026-13')` respondia 31; `formatarReais(1990.5)` escrevia "R$ 19,90.5"; `' R$ 19,90'` era recusado | Meia-noite UTC em qualquer escrita é "sem horário" (RN27); mês fora de 01–12 e centavo não inteiro dão erro; espaço antes do "R$" é aceito | Entrada estranha não pode virar número errado calado. Cada caso ganhou um teste antes da correção |
| PRs #5, #6 e #7 | O PR #6 foi aberto em cima da branch do #5; o merge do #5 apagou a branch, e o GitHub fechou o #6 sozinho | Quando um card vira dois PRs, abrir o segundo só depois do merge do primeiro, ou não apagar a branch do primeiro até o segundo mudar de base | PR fechado sem merge some da fila; o commit teve de ser reaplicado num PR novo (#7) |
| PR #3 | O `prettier --check` acusava todos os arquivos no Windows, mas passava no CI | `.gitattributes` com `* text=auto eol=lf` | O `core.autocrlf` do Windows trocava as quebras de linha ao baixar os arquivos |
| PR #8 | O `pnpm install` falhava no Windows ao recompilar o `better-sqlite3` (pedia o Visual Studio) | Não liberar o script de instalação dele (`ignoredBuiltDependencies`): o pacote já traz o binário pronto | Script liberado sem necessidade quebra a instalação em máquina sem compilador |
