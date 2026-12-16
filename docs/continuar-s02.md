# Continuar a S02 — passagem para o Rafael (16/12/2026)

Leia este documento inteiro antes de abrir o Claude Code. Ele diz onde a S02 parou, o que falta e como continuar na sua conta.

## 1. Antes de tudo, no seu PC

1. **Atualize o Node para 24.22.1 ou mais novo.** O `pluggy-sdk` exige, e o `.npmrc` tem `engine-strict`: com Node mais velho o `pnpm install` recusa.
2. `git switch main && git pull`.
3. `pnpm install`.
4. Rode `pnpm typecheck && pnpm lint && pnpm test && pnpm build && pnpm e2e` para ver a `main` verde.
5. Abra o Claude Code na pasta do projeto, com o modelo Opus e esforço alto. Ele segue sozinho o `CLAUDE.md` e a skill `.claude/skills/appfinanceiro-dev/`.

## 2. Onde a S02 está

Plano: `docs/superpowers/plans/2026-12-14-s02-o-banco-entra.md`. Cada tarefa = um PR, merge por squash com CI verde.

| Tarefa | O que é | Estado |
| --- | --- | --- |
| 1 | Tabelas do banco, do cartão e da revisão | ✔ `main` (#27) |
| 2 | `core`: mês da fatura e parcelas | ✔ `main` (#26) |
| 3 | `core`: a sobra com cartão, parcelas, fatura e "a conferir" | ✔ `main` (#28) |
| 4 | Cadastro de cartões e parcelados, gasto no cartão | ✔ `main` (#30) |
| 5 | Cliente do Meu Pluggy, ligar e desligar o banco | ✔ `main` (#29) |
| 6 | Esteira 1: bruto, repetidos, o que sumiu | ✔ `main` (#31) |
| 7 | Esteira 2: cartão, transferência, fatura, parcela | ✔ `main` (#35) |
| 8 | Esteira 3: regras, baixa automática, lançado à mão, saldo, rota `/conferir` | ✔ `main` (#33) |
| 12A | Telas: 4 abas, Lançamentos, Cartões, Parcelados, Banco, Novo com cartão | ✔ `main` (#34) |
| **9** | **Agendador da busca, "Atualizar agora" e avisos** | **PR #36 em rascunho**: código e testes escritos, falta verificar |
| **10** | **Revisão do dia: IA em lote e perguntas** | **PR #37 em rascunho (WIP)**: começada, **sem testes** |
| 11 | Notificação no celular | não começada |
| 12B | Telas: revisão do dia, avisos, "Atualizar agora", horário, notificações, `sw.ts` | não começada |
| 13 | Ligar o banco no servidor do Kalebe | do Kalebe, no fim |

As decisões tomadas em cada tarefa estão na descrição de cada PR e registradas nos documentos com a data (`docs/regras-de-negocio.md`, `docs/diagramas/modelo-de-dados.md`, `docs/api.md`).

## 3. O que fazer, nesta ordem

### Tarefa 9 — PR #36 (`feat/s02-agendador`)
1. `git switch feat/s02-agendador && git pull && git merge origin/main`.
2. Rode a verificação completa (item 1.4). Corrija o que quebrar.
3. No Claude Code: `/code-review high` no diff e corrija o que for real.
4. Tire do rascunho, CI verde, merge.

### Tarefa 10 — PR #37 (`feat/s02-revisao-ia`)
Começada: `revisao/ia-lote.ts`, `revisao/montar.ts`, `revisao/classificador.ts`, `comandos/perguntas.ts`, `comandos/revisao.ts`, `rotas/revisao.ts`, `rotas/perguntas.ts`, `rotas/operacoes.ts`, `/juntar` em `rotas/lancamentos.ts`.
Falta:
- os testes listados na Tarefa 10 do plano (IA falsa, nunca a de verdade);
- `env.ts` e `.env.example` com a chave da IA (só o nome; sem chave, a revisão funciona sem IA);
- `docs/api.md`, Postman e `docs/agente.md` no que mudar;
- verificação completa e `/code-review high`.

Não pode falhar: a IA classifica em lote **sem ferramentas** e **nunca escreve número**; texto do banco é dado, nunca instrução; saída fora do esquema Zod não grava nada e vira "IA pausada" sem tom de erro; freio de uso pela tabela `uso_ia`.
A rota `/conferir` já está na `main` (Tarefa 8): não refaça.

### Tarefa 11 — Notificação no celular
Pelo plano. Mexe em `rotinas/agendador.ts` e `env.ts`: comece **depois** que a 9 e a 10 entrarem.

### Tarefa 12B — Telas que faltam
Pelo plano (Tarefa 12, a parte que não está no #34): revisão do dia na aba Chat, avisos do `GET /estado` no topo, "Atualizar agora", horário da revisão, "Ligar as notificações", `sw.ts`/`push.ts`, e o e2e `s02.spec.ts`. Comece **depois** da 9, 10 e 11. Compare cada tela com `prototipo/celular.html`, claro e escuro.

### Fim da sprint
- QA: tentar quebrar a S02, como foi feito na S01 (#21).
- Uma revisão independente da sprint inteira (`docs/processo.md`).
- Atualizar "Onde paramos" (`docs/engenharia.md`, `README.md`) e o "Andamento" da S02 em `docs/cronograma.md`.

## 4. Pontos abertos para conferir com dados reais (Tarefa 13 / Tarefa 0)

- Nomes das categorias da Pluggy usados na esteira (`Same person transfer`, `Credit card payment`).
- O nome do banco: o conector vem como "MeuPluggy" em todo item; o nome sai da conta.
- Se o saldo da Pluggy já desconta as compras pendentes (senão, aviso de saldo à toa).
- O teste com um cartão de crédito com uso (Tarefa 0) ainda não foi feito.

## 5. Avisos

- Os testes de ponta a ponta falharam uma vez no CI e passaram ao rodar de novo, sem mudança (PR #33). Se voltar a acontecer, investigar: pode ser instabilidade no teste.
- Regras de sempre: sem a linha `Co-Authored-By` nos commits, sem chave ou dado real no repositório, documentos sem dizer quem escreveu o código.
- Falta o seu "sim" nas 8 decisões do plano da S02 (seção "Decisões que este plano pede") e nas etapas 13 e 14.
