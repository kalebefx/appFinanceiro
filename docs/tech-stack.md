# appFinanceiro — Tech Stack

Etapa 6 do `docs/engenharia.md`, no formato do `tech-stack.md` do Orion. Começou em 12/12/2026. Cada escolha só fecha com o "ok" de Kalebe e do amigo. Uma decisão nova ou uma troca de ferramenta entra na tabela **Decisões**, no fim, com a data e as alternativas.

Marcas: **✔️** = decidido · **[P]** = proposta do Claude, esperando "sim".

## O que o app pede da stack
- Roda num servidor grátis da Oracle, **um por pessoa**, com uma pessoa só usando. Pouca carga, mas pouca memória também.
- Uma tarefa por dia busca os lançamentos no Meu Pluggy, mesmo com o PC desligado.
- Chat com IA que chama funções do sistema (sobra do mês, "cabe?", lançar). Os números vêm sempre do código, nunca da IA (RNF03).
- Notificação no celular que abre direto no chat (RF27).
- Funciona no navegador do PC e do celular (RNF01).
- Dinheiro exato, backup diário fora da Oracle, migração de dados sem perder nada (RF39, RNF09).
- Feito em dupla, como uma squad, com boa parte do código escrita por IA ("vibe code").

**Critério de Kalebe (12/12/2026):** a escolha leva em conta só o que o projeto precisa e o que funciona melhor com IA escrevendo o código. Currículo e o que cada um já sabe não entram.

## Gestão e planejamento (a squad)

| Ferramenta | Para quê | Motivo | Status |
| --- | --- | --- | --- |
| **Trello** | Quadro das sprints, um card por entrega | Já usado no Orion; visual e grátis. O fluxo fica no `processo.md` (etapa 13) | ✔️ |
| **draw.io** | Todos os diagramas, inclusive o modelo de dados (desde 12/12/2026) | Grátis e profissional. O `.drawio` fica no repositório, junto com o PNG exportado para o GitHub mostrar | ✔️ |
| ~~Mermaid~~ | ~~Modelo de dados~~ | Trocado pelo draw.io em 12/12/2026, a pedido de Kalebe: um padrão só para todos os diagramas. Falta o "ok" do amigo | — |
| **Discord** | Reuniões (voz e tela compartilhada), chat do dia a dia e avisos do GitHub | Uma sala que fica sempre aberta para os dois, grátis, com canais (#geral, #daily, #prs) e bot do GitHub | ✔️ |
| **GitHub** | Código, Pull Requests, revisão, Actions e Pages | Já em uso | ✔️ |
| **Protótipos em HTML** (`prototipo/`) | As telas antes do código | Substituem o Figma, como no Orion. Publicados no GitHub Pages | ✔️ |
| **Bitwarden** | Guardar e dividir senhas e chaves (Oracle, Groq, Meu Pluggy) | Grátis; nada de chave em mensagem ou no Git | ✔️ |

## Linguagem ✔️

**TypeScript na tela e no servidor** (12/12/2026).

| | TypeScript (Node) | Go | Java (Spring) | Python | Kotlin |
|---|---|---|---|---|---|
| Linguagens no projeto | **1** (tela e servidor) | 2 | 2 | 2 | 1 no Android, mas o PC precisa de outra tela |
| A conta da sobra igual no chat e na tela (RNF03) | **A mesma função roda nos dois lados** | Duas cópias ou tudo no servidor | Duas cópias ou tudo no servidor | Duas cópias ou tudo no servidor | Dá, com Kotlin Multiplatform |
| Biblioteca do Meu Pluggy | **Oficial** | Não tem | Não tem | Oficial | Não tem |
| IA escrevendo o código | Muito bem, e os tipos pegam os erros dela | Muito bem | Bem, muito código repetido | Erros só aparecem rodando | Bem, mas o projeto Android (Gradle) trava muito |
| Memória no servidor | ~60–120 MB | ~20–40 MB | ~250–500 MB | ~60–120 MB | ~250–500 MB |

**Go ficou em segundo:** ganha em memória e em colocar no ar, mas obriga a ter duas linguagens, duas cópias dos tipos e um cliente do Meu Pluggy escrito à mão. **Kotlin** só valeria se o app fosse só Android; não roda no PC e cada mudança vira um APK novo.

**Web hoje, app depois:** o PWA já se instala no Android como app (ícone, tela cheia, notificação). Para a Play Store, o mesmo código é empacotado (TWA ou Capacitor). Se um dia a tela virar nativa (React Native), continua TypeScript.

**Cuidados:** tipos no modo estrito e sem `any`; dinheiro como inteiro em centavos; poucas dependências, com versões fixas; na V01 a IA não roda código: usa só as funções e as consultas do sistema (RNF03, revisado em 12/12/2026).

## Front-end ✔️

| Ferramenta | Para quê | Motivo |
| --- | --- | --- |
| **React + Vite** | Telas | É o que a IA mais sabe escrever; já usado no Orion |
| **PWA** (manifest + service worker) | Instalar no Android como app e receber notificação | Um código só para celular e PC |
| **TanStack Query** | Chamadas ao servidor e cache | Já usado no Orion |
| **Vitest + Testing Library** | Testes da tela | Integrado ao Vite |
| **ESLint + Prettier** | Padrão de código | Roda no CI |

## Back-end ✔️

| Ferramenta | Para quê | Motivo |
| --- | --- | --- |
| **Node.js LTS + Hono** | Servidor e API | Leve, com tipos que a tela reaproveita |
| **Zod** | Validar o que chega (formulário, chat e IA) | Os mesmos esquemas na tela, no servidor e nas ferramentas da IA |
| **SQLite + Drizzle** | Banco e migrações | Uma pessoa por servidor: o banco é um arquivo, o backup é copiar esse arquivo. O Drizzle transforma as tabelas em tipos e versiona as mudanças |
| **AI SDK (Vercel) + Groq** | Chat com a IA chamando as funções do sistema | Chat aparecendo enquanto é escrito; trocar de modelo é uma linha (RNF04) |
| **Meu Pluggy (SDK oficial em Node)** | Buscar os lançamentos uma vez por dia | Oficial |
| **Web Push** | Notificação da revisão do dia | Padrão do navegador, sem conta no Firebase |
| **Vitest** | Testes das regras de negócio | Cada RN com teste, como no Orion |
| **Postman** | Testar a API durante o desenvolvimento | Já usado no Orion; coleção versionada no repositório |

## DevOps ✔️

| Ferramenta | Para quê |
| --- | --- |
| **Oracle Always Free** (máquina ARM) | Um servidor por pessoa. Conta em "Pay As You Go" com alerta de orçamento de US$ 1, para a Oracle não recolher a máquina parada (etapa 12, 13/12/2026) |
| **Caddy** | HTTPS automático na frente do servidor |
| **GitHub Actions** | CI: tipos, lint e testes em todo push e PR. Publicação: merge na `main` vai para o servidor de Kalebe, a tag da Review vai para o do amigo, com volta automática se o `/saude` falhar (etapa 13, `docs/processo.md`) |
| **rclone + Google Drive** | Backup diário criptografado do arquivo do banco, fora da Oracle |
| **UptimeRobot** | Aviso se o servidor cair (RNF11): confere `GET /api/v1/saude` a cada 5 minutos |

## Ambiente e estrutura ✔️

| Ferramenta | Para quê | Motivo |
| --- | --- | --- |
| **Domínio grátis no DuckDNS** ✔️ (um por pessoa, ex.: `kalebe-financeiro.duckdns.org`) | Endereço com HTTPS para o servidor de cada um | Sem HTTPS não dá para instalar como app nem receber notificação. Grátis e funciona com o Caddy. Um `.com.br` (cerca de R$ 40 por ano) fica para depois, se quiserem |
| **Um repositório só** ✔️ (pnpm, com `apps/web`, `apps/server` e `packages/core`) | Organizar o código num repositório só | O `packages/core` guarda a conta da sobra, o "cabe?", os tipos e os esquemas do Zod, usados pela tela, pelo servidor e pela IA |
| **Claude Code, Git + GitHub, Postman e Node LTS** ✔️ | Ambiente de desenvolvimento dos dois | O mesmo ambiente nas duas máquinas; versões fixas no repositório. O Node é o que roda o TypeScript no PC |
| **Playwright** ✔️ | Testes de ponta a ponta dos fluxos principais (entrar, lançar pelo chat, "cabe?", revisão) | Com IA escrevendo código, pega quando uma mudança quebra um fluxo que já funcionava |

## Decisões

| Data | Decisão | Alternativas consideradas |
| --- | --- | --- |
| 12/12/2026 | TypeScript na tela e no servidor | Go, Java + Spring, Python, Kotlin |
| 12/12/2026 | Critério da stack: o que o projeto precisa e vibe code; currículo não entra | Pesar carreira e o que cada um sabe |
| 12/12/2026 | Squad: Trello, draw.io + Mermaid, Discord, Bitwarden, GitHub | Jira e GitHub Projects (quadro); Google Meet (reunião sem chat fixo); Notion (a documentação mora no repositório) |
| 12/12/2026 | Front: React + Vite como PWA, TanStack Query, Vitest | App nativo em Kotlin; Svelte |
| 12/12/2026 | Back: Node + Hono, Zod, SQLite + Drizzle, AI SDK + Groq, Web Push | Express ou Fastify; PostgreSQL (mais pesado para um usuário por servidor); Firebase para a notificação |
| 12/12/2026 | Domínio grátis no DuckDNS, um por pessoa | Tailscale (só os próprios aparelhos enxergam, mas o celular precisa ficar com a VPN ligada); domínio `.com.br` pago; IP puro (sem HTTPS fácil, sem PWA nem notificação) |
| 12/12/2026 | Modelo de dados em draw.io, no lugar do Mermaid (Kalebe; falta o "ok" do amigo) | Mermaid: o GitHub desenha sozinho e a mudança aparece no diff, mas seriam dois padrões de diagrama |
| 12/12/2026 | Um repositório só (tela, servidor e `packages/core`) | Um repositório para a tela e outro para o servidor (mais trabalho para manter os tipos e a conta da sobra iguais) |
| 12/12/2026 | Ambiente: Claude Code, Git + GitHub, Postman e Node LTS | VS Code como editor principal |
| 12/12/2026 | Playwright para os testes de ponta a ponta, rodando no GitHub Actions | Só roteiro manual de teste, como no Orion |
| 12/12/2026 | DevOps: Oracle ARM, Caddy, GitHub Actions, backup com rclone para o Google Drive, UptimeRobot | Nginx + Certbot (HTTPS dá mais trabalho); backup dentro da própria Oracle |
| 13/12/2026 | Versões da S01: Node 24, pnpm 10, TypeScript 6.0 e happy-dom nos testes da tela | TypeScript 7 (o typescript-eslint ainda não aceita); jsdom (a versão atual pede Node 24.15 ou mais, e a máquina tem o 24.14). Versões fixas, sem `^` (`.npmrc` com `save-exact`) |
| 13/12/2026 | Na tela: TanStack Query com a persistência no `localStorage` (últimos dados sem internet), `vite-plugin-pwa` (manifesto e service worker que guarda só a tela, nunca a API) e a fonte Figtree servida pelo próprio app (funciona sem internet) | Guardar o cache na mão; service worker escrito à mão; fonte do Google Fonts (não abre sem internet) |
| 13/12/2026 | Login e sessão gravam direto na tabela `sessao`, fora da camada de comandos (na época também a senha, que saiu em 22/12/2026) | Pela camada de comandos (o hash da senha iria para o histórico e dava para "desfazer" uma troca de senha) |

## Conferências (12/12/2026)

**Groq e os dados**
- **Não treina com os dados.** O contrato de serviço do Groq (Services Agreement, seção 4.2) proíbe usar o que entra e o que sai da IA para treinar modelos, a não ser que o cliente autorize. Atende o item do `agente.md` (com dados reais, só fornecedor que não treine).
- **Guarda pouco.** Por padrão não guarda as conversas. Só guarda por até 30 dias quando investiga erro ou abuso.
- **Dá para zerar isso.** A opção "Zero Data Retention" fica em Data Controls (https://console.groq.com/settings/data-controls). **Ligar antes de usar dados reais.**
- **Dois cuidados:** os termos não dizem nada à parte sobre a conta grátis (vale o mesmo contrato, mas não está escrito); e modelos em "beta" ficam fora do acordo de dados, então **não usar modelo beta com dados reais**.
- Fontes: https://console.groq.com/docs/your-data e https://console.groq.com/docs/legal/services-agreement

**Bibliotecas** (versões no npm em 12/12/2026, todas atualizadas no último mês)

| Biblioteca | Versão | Observação |
| --- | --- | --- |
| `pluggy-sdk` (oficial) | 0.98 | Já usa o endereço novo de lançamentos (`fetchAllTransactions`, com `/v2/transactions`). O antigo está marcado como desativado. Pede Node 24.22.1 ou mais novo (desde a 0.94.3); com o `engine-strict` do `.npmrc`, o Node de cada máquina tem de estar nessa versão (15/12/2026, Tarefa 5 da S02). O CI usa o Node 24 mais novo |
| `ai` + `@ai-sdk/groq` | 7.1 / 4.0 | Oficiais da Vercel |
| `hono` + `@hono/node-server` | 5.0 / 2.1 | |
| `drizzle-orm` | 0.45 | Ainda antes da versão 1.0: fixar a versão |
| `better-sqlite3` | 13.2 | Parte nativa: precisa compilar no servidor ARM se não houver versão pronta. Alternativa: o SQLite que já vem no Node (`node:sqlite`) |
| `web-push` | 4.0 | Fixado em 4.0.0 (16/12/2026, Tarefa 11 da S02). Não traz os tipos: `@types/web-push` 3.6.4, que cobre o que o servidor usa (`sendNotification`, `WebPushError`) |
| `zod` | 4.6 | |

**Memória:** o Node vazio usa cerca de 31 MB (medido no Node 24). Com servidor, banco e IA, a estimativa de 60–120 MB continua de pé. Cabe com folga nos 12 GB do servidor grátis. Medir de novo com o app rodando (etapa 12).

## Fechamento
- **Etapa 6 fechada em 12/12/2026**, com o "ok" de Kalebe e do amigo.
