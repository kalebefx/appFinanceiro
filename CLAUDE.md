# CLAUDE.md — appFinanceiro

Sistema de finanças pessoais com agente de IA, feito em dupla (Kalebe e um amigo). Frase do produto: **"Organiza o dinheiro de quem tem pouca margem e responde 'isso cabe?' mês a mês."**

Primeira versão deste arquivo em 12/12/2026, adiantada da etapa 15 do roteiro. A versão completa (com `docs/documentacao-inicial.md` e a skill de mentor) continua na etapa 15.

## Estado do projeto

- **Fase de planejamento.** Não há código do produto: só documentos e um protótipo descartável em HTML.
- O roteiro tem 16 etapas em `docs/engenharia.md`. A **tabela de status** no fim dele e a seção **"Onde paramos e como continuar"** são o ponto de partida de qualquer sessão.
- Em paralelo ao roteiro: identidade da marca (nome, logo, cores, voz), a partir de `docs/referencias/brief-marca.md`. O registro final vai para `docs/marca.md`.

## Onde está cada coisa

| Caminho | O que é |
| --- | --- |
| `docs/engenharia.md` | Roteiro das 16 etapas e status. Comece aqui |
| `docs/alinhamento.md` | Decisões da dupla, com data e motivo |
| `docs/requisitos.md` | Requisitos da V01 (**[K]** = Kalebe pediu, **[P]** = proposta) |
| `docs/principios.md` | Princípios do produto |
| `docs/agente.md` | Como a IA do produto se comporta e fala |
| `docs/tech-stack.md` | Stack da V01 (**✔️** decidido, **[P]** proposta) |
| `docs/regras-de-negocio.md` | Regras de negócio RN01–RN28 (etapa 8) |
| `docs/diagramas/` | Modelo de dados (`modelo-de-dados.md`) e todos os diagramas em draw.io (`.drawio` + `.png`); o `README.md` da pasta tem os links para abrir e editar no draw.io |
| `docs/api.md` e `docs/postman/` | Contrato da API, ferramentas da IA e a coleção do Postman (etapa 10) |
| `docs/seguranca-e-operacao.md` | Segurança, backup e operação do servidor (etapa 12) |
| `docs/processo.md` | Como a dupla trabalha: ritmo, Trello, Git, PR, testes (etapa 13) |
| `docs/aprendizados/` | Caderno de aprendizados da dupla (no Git) |
| `docs/cronograma.md` | Sprints e meta da V01 (31/12/2026) (etapa 14) |
| `docs/skills.md` | Skills do Claude Code já usadas no projeto |
| `docs/referencias/` | Pesquisas e o brief de marca |
| `prototipo/` | Protótipo clicável (`index.html`; `celular.html` no tamanho de celular), publicado no GitHub Pages |
| `.claude/skills/` | Skills do projeto (marketing), listadas em `skills-lock.json` |
| `referencias-prototipo/` | Vídeos de outros apps, só local (fora do Git) |

## Como trabalhar

- **Uma etapa por vez**, na ordem do roteiro. Decisões em blocos de até 4 itens curtos; cada item só fecha com um "sim" do Kalebe.
- Toda decisão vai para o documento da etapa, com a data. Etapa fechada ganha ✔️ na tabela de status e um commit próprio.
- Etapas 6 (stack), 13 (processo) e 14 (cronograma) precisam também do "ok" do amigo.
- **Nada de código do produto antes da etapa 16** (plano aprovado). Trabalho de marca no protótipo está liberado.
- Na fase de código, usar o modelo Opus.
- Os documentos marcam o que é decidido e o que é proposta. Não tratar proposta como decisão.
- Ao usar uma skill no projeto, anotar em `docs/skills.md` (só depois de usar).

## Documentação viva (pedido de Kalebe em 12/12/2026)

Manter os documentos em dia **sozinho, sem esperar pedido**, sempre que algo for decidido, mudar ou for aprendido. Ao terminar, dizer em uma linha o que foi atualizado.

| Quando | O que atualizar |
| --- | --- |
| Uma decisão é tomada ou muda | O documento da etapa (com data e motivo) e, se for de produto, `docs/alinhamento.md` |
| Um requisito nasce, muda ou sai | `docs/requisitos.md` (e a seção "Prioridade da V01") |
| Muda o design, a arquitetura ou uma regra | O design doc em `docs/superpowers/specs/` e `docs/regras-de-negocio.md` |
| Uma etapa avança ou fecha | A tabela de status e "Onde paramos" em `docs/engenharia.md`, e "Onde paramos" no `README.md` |
| Um texto fica velho por causa de uma decisão nova | Corrigir ou marcar como histórico, nunca deixar contradição |
| Uma skill é usada | `docs/skills.md` |
| Uma dificuldade, travada ou aprendizado | O caderno pessoal de Kalebe em `pessoal/aprendizados-entrevista.md` (fora do Git): história na parte 3 e "Em que pé está" na parte 5 |

Atualizar documento é automático; **commit e push continuam só quando Kalebe pedir**.

## Regras do produto que valem em tudo

- **IA interpreta, código calcula.** Número que o usuário vê vem do código, nunca da IA.
- **Nunca falha calado.** Erro de sincronização ou de cálculo aparece para a pessoa.
- **Sem culpa.** Nada de julgar gasto. A palavra "controle" está banida.
- Voz: resposta primeiro, curta, sem exclamação. Exemplo: *"Cabe. A sobra de janeiro vai de R$ 420 para R$ 320."*
- Cores lisas, **nunca degradê**. Vermelho só no tracinho da fita da sobra; âmbar = mês apertado.
- Dados reais do banco nunca entram no repositório. Chaves ficam no `.env` (fora do Git) e no Bitwarden.

## Git

- Repositório: `kalebefx/appFinanceiro`, branch `main`.
- Mensagens de commit em português, com título curto e lista do que mudou.
- **Sem a linha `Co-Authored-By` do Claude** nos commits e PRs.
- Commit só quando o Kalebe pedir.

## Idioma

Tudo em português do Brasil, simples e direto: documentos, commits e respostas.
