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

## Onde paramos (13/12/2026)

- Começamos a engenharia em etapas, uma por vez: ver `docs/engenharia.md`.
- Etapa 1 (escopo da V01) fechada: o sistema fica no ar num servidor grátis da Oracle, é usado principalmente como app no celular (Android) e já traz os gastos do banco (Meu Pluggy). Detalhes no topo de `docs/requisitos.md`.
- Etapa 2 (requisitos da V01) fechada: nenhuma proposta pendente e cada requisito com prioridade.
- Etapa 3 (comportamento do agente) fechada: ver `docs/agente.md`. A IA começa com um modelo grátis, trocável por configuração.
- Etapa 5 (protótipo para celular) fechada: `prototipo/index.html`.
- Etapa 4 (teste dos dados do banco) fechada: `docs/referencias/teste-pluggy.md`.
- Etapa 6 (stack) fechada com o "ok" dos dois: `docs/tech-stack.md`.
- Revisão das etapas 1 a 6 feita em 12/12/2026.
- Etapa 7 (design doc) aprovada: `docs/superpowers/specs/2026-12-12-v01-design.md`. Etapa 8 (regras de negócio) fechada: RN01 a RN28 em `docs/regras-de-negocio.md`. Etapas 9 (modelo de dados), 10 (API, `docs/api.md` e `docs/postman/`) e 11 (diagramas em draw.io, `docs/diagramas/`) fechadas. Etapa 12 (segurança, dados e operação) fechada: `docs/seguranca-e-operacao.md`. Etapa 13 (processo, `docs/processo.md`) aprovada por Kalebe, falta o "ok" do amigo. Etapa 14 (cronograma, `docs/cronograma.md`) aprovada por Kalebe, falta o "ok" do amigo: **V01 até 31/12/2026**, só com o Essencial. Etapa 15 (CLAUDE.md, skill do projeto e `docs/documentacao-inicial.md`) fechada. Etapa 16 (plano de implementação) fechada: plano da S01 em `docs/superpowers/plans/`. **Engenharia concluída; a S01 começa em 14/12.**
- Em paralelo: identidade da marca (nome, logo, cores), a partir de `docs/referencias/brief-marca.md`.
- O passo a passo e o jeito de trabalhar estão em "Onde paramos e como continuar", no fim de `docs/engenharia.md`.
- O código começa na S01, seguindo o plano e a skill `.claude/skills/appfinanceiro-dev/`.
