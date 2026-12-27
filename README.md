# Sistema financeiro com agente de IA

Sistema de finanças pessoais para quem tem pouca margem: responde "isso cabe?" mês a mês, e a IA ajuda a alimentar os dados pelo chat.

A engenharia (16 etapas) fechou em 13/12/2026. O código começa na S01, em 14/12, com a V01 até 31/12/2026. A porta de entrada é [`docs/documentacao-inicial.md`](docs/documentacao-inicial.md).

## O que tem aqui

| Pasta / arquivo | O que é |
|---|---|
| `docs/engenharia.md` | **Roteiro da engenharia em 16 etapas**, com o status de cada uma. Comece por aqui |
| `docs/alinhamento.md` | Documento de alinhamento entre nós dois, com as decisões tomadas e a data de cada uma |
| `docs/agente.md` | Como a IA se comporta: o que faz sozinha, o que sugere, como fala, modelo e custo |
| `docs/requisitos.md` | Requisitos da primeira versão. **[K]** = Kalebe pediu; **[P]** = proposta, ainda não aprovada |
| `docs/principios.md` | Princípios do produto, tirados das duas pesquisas em `docs/referencias/` |
| `docs/skills.md` | Skills do Claude Code usadas no projeto: cada uma entra só depois de usada |
| `docs/tech-stack.md` | Ferramentas e tecnologias da V01 |
| `docs/referencias/` | Pesquisas (reclamações no Reclame Aqui, abandono de apps de finanças, análise do Pierre) e o brief de marca (`brief-marca.md`) |
| `prototipo/index.html` | Protótipo clicável, com dados fictícios e sem banco nem IA de verdade |
| `CLAUDE.md` | Instruções para o Claude Code: estado do projeto e regras de trabalho |
| `.claude/skills/` | Skills do Claude Code do projeto (lista em `skills-lock.json`) |

## Como abrir o protótipo

Baixe o repositório e abra `prototipo/index.html` no navegador (dois cliques). Não precisa instalar nada. Funciona no PC e no celular.

Dicas para explorar:
- **Sino** no topo: simula a notificação da revisão diária.
- Teclas `1` a `3` trocam de tela, `/` abre o chat e `N` abre um novo desejo.
- **Restaurar exemplo**, na faixa do topo, volta os dados do começo.

## Como rodar no PC

Precisa de Node 24.22.1 ou mais novo (o `pluggy-sdk` pede; o `.npmrc` tem `engine-strict`, então o `pnpm install` recusa um Node mais velho) e pnpm 10 (`npm i -g pnpm@10`).

1. `pnpm install`
2. Copie o `.env.example` para `.env`, na raiz. No PC servem valores de mentira, por exemplo:
   ```
   PORTA=3000
   CAMINHO_BANCO=dados/dev.db
   PASTA_BACKUPS=dados/backups
   RCLONE_DESTINO=backup-de-mentira:
   RCLONE_CONFIG_BACKUP_PASSWORD=qualquer-coisa
   ```
   Sem rclone, a cópia das 3h falha e o app mostra o aviso, como deve.
3. Para entrar, ponha as quatro chaves do Google no `.env`, com `URL_DO_APP=http://localhost:5173` (passo a passo em `infra/LEIA-ME.md`, passo 9). O app não tem senha própria.
4. Se quiser a pessoa de mentira (salário, contas, alguns gastos): `pnpm --filter @appfinanceiro/server seed` (só roda num banco vazio).
5. `pnpm dev` e abra http://localhost:5173. No navegador, o modo celular (F12) mostra o app no tamanho certo.

Antes de abrir um PR, os mesmos passos do CI: `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm build` e `pnpm e2e` (na primeira vez, instale o navegador do teste com `pnpm --filter @appfinanceiro/web exec playwright install chromium`). O `pnpm e2e` sobe o servidor do teste (`apps/server/test/e2e/servidor.ts`), com o Meu Pluggy de mentira, ligado só por `E2E_PLUGGY_FALSO=1` e fora do build. Com as portas 3000 ou 5173 ocupadas, use `E2E_PORTA_API` e `E2E_PORTA_TELA`.

## Onde paramos (27/12/2026)

- **Para continuar: `docs/continuar-s03.md`**, com o que falta até a `v1.0.0`.
- **Plano aprovado pelos dois:** `docs/superpowers/plans/2026-12-25-fim-da-v01-e-janeiro.md`, com a entrega dia a dia até 31/12 e as sprints de janeiro (S04 a S07). Kalebe aprovou em 26/12/2026. O código da S04 à S07 já foi adiantado e entrou na `main` pelo [PR 61](https://github.com/kalebefx/appFinanceiro/pull/61): ver `docs/cronograma.md`, "Depois da V01".
- O QA de janeiro, em 26/12/2026, consertou o uso do Guardado (RN16, RN18) e deu linha própria à entrada sem cadastro (RN03). Em 27/12/2026, a revisão do cartão e do banco ligou o cartão cadastrado ao do banco e consertou o que sumia, voltava ou mudava de valor (RN08, RN10, RN20, RN22); o chat passou a conferir o dia (RNF03).
- Começamos a engenharia em etapas, uma por vez: ver `docs/engenharia.md`.
- Etapa 1 (escopo da V01) fechada: o sistema fica no ar num servidor grátis da Oracle, é usado principalmente como app no celular (Android) e já traz os gastos do banco (Meu Pluggy). Detalhes no topo de `docs/requisitos.md`.
- Etapa 2 (requisitos da V01) fechada: nenhuma proposta pendente e cada requisito com prioridade.
- Etapa 3 (comportamento do agente) fechada: ver `docs/agente.md`. A IA começa com um modelo grátis, trocável por configuração.
- Etapa 5 (protótipo para celular) fechada: `prototipo/index.html`.
- Etapa 4 (teste dos dados do banco) fechada: `docs/referencias/teste-pluggy.md`.
- Etapa 6 (stack) fechada com o "ok" dos dois: `docs/tech-stack.md`.
- Revisão das etapas 1 a 6 feita em 12/12/2026.
- Etapa 7 (design doc) aprovada: `docs/superpowers/specs/2026-12-12-v01-design.md`. Etapa 8 (regras de negócio) fechada: RN01 a RN28 em `docs/regras-de-negocio.md`. Etapas 9 (modelo de dados), 10 (API, `docs/api.md` e `docs/postman/`) e 11 (diagramas em draw.io, `docs/diagramas/`) fechadas. Etapa 12 (segurança, dados e operação) fechada: `docs/seguranca-e-operacao.md`. Etapa 13 (processo, `docs/processo.md`) aprovada por Kalebe, falta o "ok" do amigo. Etapa 14 (cronograma, `docs/cronograma.md`) aprovada por Kalebe, falta o "ok" do amigo: **V01 até 31/12/2026**, só com o Essencial. Etapa 15 (CLAUDE.md, skill do projeto e `docs/documentacao-inicial.md`) fechada. Etapa 16 (plano de implementação) fechada: plano da S01 em `docs/superpowers/plans/`. **Engenharia concluída.**
- **S01 (14/12 → 20/12):** as 11 tarefas de código já estão na `main`. Já dá para entrar, cadastrar salário e contas, lançar um gasto, desfazer e ver a sobra do mês. O QA já tentou quebrar o app e as falhas achadas foram consertadas (#21); os 10 pontos que ele deixou foram decididos e consertados (#24). Detalhe no "Andamento" de `docs/cronograma.md`.
- **S02 (21/12 → 27/12, o banco entra):** plano em `docs/superpowers/plans/2026-12-14-s02-o-banco-entra.md`, aprovado por Kalebe em 15/12/2026; falta o "sim" do amigo. **Para continuar: `docs/continuar-s02.md`.** **Código pronto em 16/12/2026:** tarefas 1 a 12, QA e revisão independente na `main`; falta ligar o banco de verdade (Tarefas 0 e 13).
- **S03 (28/12 → 31/12, chat e Seu ano):** plano em `docs/superpowers/plans/2026-12-16-s03-chat-e-seu-ano.md`, aprovado pelos dois. **Código pronto em 22/12/2026** ([PR 56](https://github.com/kalebefx/appFinanceiro/pull/56)): login só com Google, Chat, Seu ano, desejos e dívidas, com testes de ponta a ponta e o QA final feito e consertado. Falta a entrega: servidores no ar, banco de verdade e uso no celular.
- Em paralelo: identidade da marca (nome, logo, cores), a partir de `docs/referencias/brief-marca.md`.
- O passo a passo e o jeito de trabalhar estão em "Onde paramos e como continuar", no fim de `docs/engenharia.md`.
- O código segue o plano da sprint e a skill `.claude/skills/appfinanceiro-dev/`.
