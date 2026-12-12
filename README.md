# Sistema financeiro com agente de IA

Planejamento de um sistema de finanças pessoais para quem tem pouca margem: responde "isso cabe?" mês a mês, e a IA ajuda a alimentar os dados pelo chat.

Ainda estamos na fase de planejamento. Não há código do produto, só documentos e um protótipo descartável.

## O que tem aqui

| Pasta / arquivo | O que é |
|---|---|
| `docs/engenharia.md` | **Roteiro da engenharia em 16 etapas**, com o status de cada uma. Comece por aqui |
| `docs/alinhamento.md` | Documento de alinhamento entre nós dois, com as decisões tomadas e a data de cada uma |
| `docs/agente.md` | Como a IA se comporta: o que faz sozinha, o que sugere, como fala, modelo e custo |
| `docs/requisitos.md` | Requisitos da primeira versão. **[K]** = Kalebe pediu; **[P]** = proposta, ainda não aprovada |
| `docs/principios.md` | Princípios do produto, tirados das duas pesquisas em `docs/referencias/` |
| `docs/referencias/` | Pesquisas: reclamações de apps de finanças no Reclame Aqui e por que as pessoas abandonam esses apps |
| `prototipo/index.html` | Protótipo clicável, com dados fictícios e sem banco nem IA de verdade |

## Como abrir o protótipo

Baixe o repositório e abra `prototipo/index.html` no navegador (dois cliques). Não precisa instalar nada. Funciona no PC e no celular.

Dicas para explorar:
- **Sino** no topo: simula a notificação da revisão diária.
- Teclas `1` a `3` trocam de tela, `/` abre o chat e `N` abre um novo desejo.
- **Restaurar exemplo**, na faixa do topo, volta os dados do começo.

## Onde paramos (12/12/2026)

- Começamos a engenharia em etapas, uma por vez: ver `docs/engenharia.md`.
- Etapa 1 (escopo da V01) fechada: o sistema fica no ar num servidor grátis da Oracle, é usado principalmente como app no celular (Android) e já traz os gastos do banco (Meu Pluggy). Detalhes no topo de `docs/requisitos.md`.
- Etapa 2 (requisitos da V01) fechada: nenhuma proposta pendente e cada requisito com prioridade.
- Etapa 3 (comportamento do agente) fechada: ver `docs/agente.md`. A IA começa com um modelo grátis, trocável por configuração.
- Próxima: etapa 4, teste dos dados do banco no Meu Pluggy. O passo a passo e o jeito de trabalhar estão em "Onde paramos e como continuar", no fim de `docs/engenharia.md`.
- Nada de código do produto antes do plano aprovado (etapa 16).
