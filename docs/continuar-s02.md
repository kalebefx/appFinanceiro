# Continuar a S02 — passagem (atualizada em 16/12/2026)

Leia antes de abrir o Claude Code. O **código da S02 está pronto e na `main`**; o que falta depende do banco de verdade.

## 1. Antes de tudo, no seu PC

1. **Atualize o Node para 24.22.1 ou mais novo.** O `pluggy-sdk` exige, e o `.npmrc` tem `engine-strict`: com Node mais velho o `pnpm install` recusa.
2. `git switch main && git pull && pnpm install`.
3. `pnpm typecheck && pnpm lint && pnpm test && pnpm build && pnpm e2e`. Se a porta 3000 ou 5173 estiver ocupada, use `E2E_PORTA_API` e `E2E_PORTA_TELA`.
4. Abra o Claude Code na pasta do projeto, com o modelo Opus e esforço alto. Ele segue o `CLAUDE.md` e a skill `.claude/skills/appfinanceiro-dev/`.

## 2. O que já está na `main`

Plano: `docs/superpowers/plans/2026-12-14-s02-o-banco-entra.md`. As decisões de cada tarefa estão na descrição do PR e nos documentos, com a data.

| Tarefa | O que é | PR |
| --- | --- | --- |
| 1 | Tabelas do banco, do cartão e da revisão | #27 |
| 2 e 3 | `core`: mês da fatura, parcelas e a sobra com cartão, fatura e "a conferir" | #26, #28 |
| 4 | Cadastro de cartões e parcelados, gasto no cartão | #30 |
| 5 | Cliente do Meu Pluggy, ligar e desligar o banco | #29 |
| 6 a 8 | A busca no banco: bruto, repetidos, sumiu, cartão, transferência, fatura, parcelas, regras, baixa automática, saldo | #31, #35, #33 |
| 9 | Agendador da busca, "Atualizar agora" e avisos | #36 |
| 10 | Revisão do dia com IA em lote e perguntas | #37 |
| 11 | Notificação no celular | #39 |
| 12 | Telas: abas, revisão no Chat, lançamentos, cartões, banco, avisos, notificações | #34, #40 |
| QA | Falhas achadas e consertadas, e2e completo com o Meu Pluggy de mentira | #42 |
| Revisão | Revisão independente da sprint, com os consertos | #41, #43 |

## 3. O que falta

1. **Tarefa 0:** testar com um cartão de crédito com uso (as regras de cartão estão "a confirmar com dados reais").
2. **Tarefa 13 (Kalebe, guiado pelo plano):** a máquina da Oracle, as chaves no `.env` do servidor (Pluggy, Groq, VAPID; nunca no repositório) e ligar o banco de verdade. Em 27/12, conferir se o acesso à Pluggy continua depois do trial.
3. **Conferir com dados reais:**
   - os nomes das categorias da Pluggy usados na esteira (`Same person transfer`, `Credit card payment`); se o crédito do pagamento da fatura vier sem `Credit card payment`, ele conta como entrada e o livre sobe o valor da fatura;
   - o nome do banco (o conector vem como "MeuPluggy"; o nome sai da conta);
   - se o saldo da Pluggy já desconta as compras pendentes (senão, aviso de saldo à toa);
   - a revisão com a Groq de verdade (tempo e tokens).
4. **Review da S02:** a tag `v0.2.0` depois da Tarefa 13 e da conferência no celular.
5. Falta o seu "sim" nas 8 decisões do plano da S02 ("Decisões que este plano pede") e nas etapas 13 e 14.

## 4. Avisos

- Os testes de ponta a ponta falharam uma vez no CI e passaram ao rodar de novo, sem mudança (PR #33). Se voltar a acontecer, investigar.
- Rodar todos os testes juntos pode faltar memória no PC: rode um pacote por vez (`pnpm --filter <pacote> test`).
- Regras de sempre: sem a linha `Co-Authored-By` nos commits, sem chave ou dado real no repositório, documentos sem dizer quem escreveu o código.
