# CLAUDE.md — appFinanceiro

Contexto do projeto para qualquer sessão, de Kalebe ou do amigo. Versão completa da etapa 15, em 13/12/2026.

## Como trabalhar neste projeto

- **Siga sempre a skill do projeto** [`.claude/skills/appfinanceiro-dev/SKILL.md`](.claude/skills/appfinanceiro-dev/SKILL.md): como o código é feito, do card ao PR. Vale em toda sessão de código, mesmo quando não for ativada sozinha.
- **A documentação manda, o código obedece.** A fonte da verdade é `docs/`. Se o código divergir, aponte e siga a documentação.
- **Siga o cronograma e o processo:** a sprint atual em `docs/cronograma.md`; DoR, DoD, Git e testes em `docs/processo.md`.
- **Regras de negócio têm ID (RN01–RN28).** Todo código de regra cita a RN, e toda RN tem teste.
- **Trello:** quadro [appFinanceiro](https://trello.com/b/MjpKm2yC/appfinanceiro), cards com prefixo `[S01]`. Mover cards só com pedido.
- **Na fase de código, usar o modelo Opus.**
- **Commit, push, PR e tag só com pedido** de quem está na sessão. Sem a linha `Co-Authored-By` do Claude.
- Os documentos marcam o que é decidido e o que é proposta. Não tratar proposta como decisão.

## O que é o appFinanceiro

Finanças pessoais com um agente de IA, feito em dupla (Kalebe e um amigo). Frase do produto: **"Organiza o dinheiro de quem tem pouca margem e responde 'isso cabe?' mês a mês."**

Cada pessoa tem o próprio servidor (Oracle Always Free), com o próprio Meu Pluggy: os lançamentos do banco chegam sozinhos uma vez por dia, a revisão do dia avisa no celular o que precisa de resposta, e o chat lança gastos e responde "cabe?". Os números saem sempre do código, nunca da IA.

## Estado atual

- **Engenharia:** etapas 1 a 12, 15 e 16 fechadas; 13 e 14 aprovadas por Kalebe, faltando o "ok" do amigo. O plano da sprint atual fica em `docs/superpowers/plans/`. A tabela de status e o "Onde paramos" ficam **só** em `docs/engenharia.md`.
- **Sprint atual:** S03 (chat, Seu ano e entrega), com o **código pronto em 22/12/2026**, antes da data, pelo plano `docs/superpowers/plans/2026-12-16-s03-chat-e-seu-ano.md`. Falta a entrega (servidores, chaves, celular e a `v1.0.0`): `docs/continuar-s03.md`. Da S02 falta ligar o banco de verdade (`docs/continuar-s02.md`). O código da S04 à S07 foi adiantado e entrou na `main` em 26/12/2026 (PR 61), menos a fatura prevista (RF17). **Meta da V01: 31/12/2026**, só com o Essencial. Sprints e cortes ficam **só** em `docs/cronograma.md`.
- Em paralelo: identidade da marca (nome, logo, cores, voz), a partir de `docs/referencias/brief-marca.md`. O registro final vai para `docs/marca.md`.

## Documentos

Lista completa, com o "para quê" de cada um, em [`docs/documentacao-inicial.md`](docs/documentacao-inicial.md).

| Caminho | O que é |
| --- | --- |
| `docs/documentacao-inicial.md` | Documento de entrada: produto, regra de engenharia e todos os documentos |
| `docs/engenharia.md` | Roteiro das 16 etapas, status e "Onde paramos" |
| `docs/cronograma.md` | Sprints S00–S03 e meta da V01 (31/12/2026) |
| `docs/processo.md` | Ritmo da dupla, Trello, DoR, DoD, Git, PR, ambientes, CI e testes |
| `docs/requisitos.md` | RF e RNF da V01 (**[K]** = Kalebe pediu, **[P]** = proposta) e a "Prioridade da V01" |
| `docs/regras-de-negocio.md` | RN01–RN28, com exemplos e casos difíceis |
| `docs/superpowers/specs/2026-12-12-v01-design.md` | Design doc da V01 (arquitetura na seção 5.7) |
| `docs/superpowers/plans/` | Plano de implementação de cada sprint (etapa 16) |
| `docs/diagramas/` | Modelo de dados (`modelo-de-dados.md`) e os diagramas em draw.io (`.drawio` + `.png`); o `README.md` da pasta tem os links para abrir e editar no draw.io |
| `docs/api.md` e `docs/postman/` | Contrato da API, ferramentas da IA e a coleção do Postman |
| `docs/seguranca-e-operacao.md` | Segurança, backup, operação e a lista única de avisos de falha |
| `docs/tech-stack.md` | Ferramentas (**✔️** decidido, **[P]** proposta) e registro de decisões |
| `docs/agente.md` | Como a IA do produto se comporta e fala |
| `docs/alinhamento.md` | Decisões da dupla, com data e motivo |
| `docs/principios.md` | Princípios do produto |
| `docs/aprendizados/` | Caderno de aprendizados da dupla |
| `docs/skills.md` | Skills do Claude Code já usadas no projeto |
| `docs/referencias/` | Pesquisas e o brief de marca |
| `prototipo/` | Protótipo clicável (`index.html`; `celular.html` no tamanho de celular), no GitHub Pages |
| `.claude/skills/` | `appfinanceiro-dev` (como o código é feito) e as skills de marketing listadas em `skills-lock.json` |
| `referencias-prototipo/` | Vídeos de outros apps, só local (fora do Git) |

## Stack

- **Monorepo pnpm em TypeScript:** `apps/web` (React + Vite, PWA), `apps/server` (Node + Hono), `packages/core` (a conta da sobra, o "cabe?" e o Guardado, numa função pura usada no servidor e na tela).
- **Servidor:** Zod, SQLite + Drizzle, AI SDK + Groq, SDK do Meu Pluggy, Web Push.
- **Testes:** Vitest (unidade e integração com SQLite em memória), Playwright (ponta a ponta), Postman.
- **DevOps:** GitHub Actions (CI e publicação), Oracle Always Free ARM, Caddy, DuckDNS, rclone + Google Drive (backup), UptimeRobot.
- **Equipe:** Trello, Discord, Bitwarden, draw.io, GitHub.
- **Comandos** (Node 24.22.1 ou mais novo e pnpm 10; instalar o pnpm com `npm i -g pnpm@10`):
  - `pnpm install`: instala tudo.
  - `pnpm dev`: sobe a tela (http://localhost:5173) e o servidor (porta 3000) juntos; o Vite manda `/api` para o servidor.
  - `pnpm test`, `pnpm typecheck`, `pnpm lint` (ESLint + Prettier), `pnpm formatar`, `pnpm build`: os mesmos passos do CI.

## Regras do produto que valem em tudo

- **IA interpreta, código calcula.** Número que a pessoa vê vem do `packages/core`, nunca da IA.
- **Nunca falha calado.** Erro de sincronização ou de cálculo aparece para a pessoa.
- **Sem culpa.** Nada de julgar gasto. A palavra "controle" está banida.
- Voz: resposta primeiro, curta, sem exclamação. Exemplo: *"Cabe. A sobra de janeiro vai de R$ 420 para R$ 320."*
- Cores lisas, **nunca degradê**. Vermelho só no tracinho da fita da sobra; âmbar = mês apertado.
- Dados reais do banco nunca entram no repositório. Chaves ficam no `.env` (fora do Git) e no Bitwarden.

## Documentação viva (pedido de Kalebe em 12/12/2026)

Manter os documentos em dia **sozinho, sem esperar pedido**, sempre que algo for decidido, mudar ou for aprendido. Ao terminar, dizer em uma linha o que foi atualizado.

| Quando | O que atualizar |
| --- | --- |
| Uma decisão é tomada ou muda | O documento da etapa (com data e motivo) e, se for de produto, `docs/alinhamento.md` |
| Um requisito nasce, muda ou sai | `docs/requisitos.md` (e a seção "Prioridade da V01") |
| Muda o design, a arquitetura ou uma regra | O design doc em `docs/superpowers/specs/` e `docs/regras-de-negocio.md` |
| Uma etapa avança ou fecha | A tabela de status e "Onde paramos" em `docs/engenharia.md`, e "Onde paramos" no `README.md` |
| Uma sprint avança, um card é cortado ou a data muda | `docs/cronograma.md` |
| O código muda uma rota, uma tabela ou uma regra | `docs/api.md` (e a coleção do Postman), `docs/diagramas/modelo-de-dados.md`, `docs/regras-de-negocio.md` |
| Um texto fica velho por causa de uma decisão nova | Corrigir ou marcar como histórico, nunca deixar contradição |
| Uma skill é usada | `docs/skills.md` |
| Um erro de verdade aparece numa revisão | `docs/aprendizados/erros-que-cometemos.md` |
| Uma dificuldade, travada ou aprendizado de Kalebe | O caderno pessoal em `pessoal/aprendizados-entrevista.md` (fora do Git): história na parte 3 e "Em que pé está" na parte 5 |

Atualizar documento é automático; **commit e push continuam só com pedido**. Os documentos não registram quem escreveu o código.

## "Fechei por hoje"

Além da regra comum dos projetos (`../CLAUDE.md`):

1. **Acompanhamento do projeto:** "Onde paramos" em `docs/engenharia.md` e no `README.md`, e os cortes da sprint em `docs/cronograma.md`.
2. **Painel:** id `appfinanceiro`, progresso por contagem de sprints (0/3 em 13/12/2026).

## Git

- Repositório: `kalebefx/appFinanceiro`, branch `main`. A partir da S01, a `main` só recebe PR com aprovação do outro e CI verde.
- Uma branch por card (`feat/s01-lancar-gasto`), Conventional Commits em português, merge por *squash*.
- **Sem a linha `Co-Authored-By` do Claude** nos commits e PRs.

## Idioma

Tudo em português do Brasil, simples e direto: documentos, código de domínio, commits e respostas.
