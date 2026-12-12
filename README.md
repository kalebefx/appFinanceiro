# Sistema financeiro com agente de IA

Planejamento de um sistema de finanças pessoais para quem tem pouca margem: responde "isso cabe?" mês a mês, e a IA ajuda a alimentar os dados pelo chat.

Ainda estamos na fase de planejamento. Não há código do produto, só documentos e um protótipo descartável.

## O que tem aqui

| Pasta / arquivo | O que é |
|---|---|
| `docs/alinhamento.md` | Documento de alinhamento entre nós dois, com as decisões tomadas e a data de cada uma |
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

## Onde paramos (11/12/2026)

- Os requisitos da v1 estão em `docs/requisitos.md`. Os **[K]** estão decididos; os **[P]** e a lista "Em aberto" no fim do arquivo ainda precisam de conversa entre nós dois.
- A v1 foi enxugada para o núcleo: **meses** (com "isso cabe?", desejos e saída quando um mês aperta), **chat** (lançar e perguntar), **revisão** e **cadastros**. Dashboard, retrospectiva, "Seus dados" e o resto estão em "Depois da v1" no fim de `docs/requisitos.md`.
- Ficou de fora da v1: lançamento rápido em gaveta (botão +, teclado numérico) e as ideias criativas listadas em `docs/alinhamento.md`.
- As regras de trabalho do documento de alinhamento continuam valendo: nada de código do produto antes do design doc aprovado e do plano.

## Próximos passos

1. Fechar os requisitos.
2. Escrever o design doc.
3. Escolher a stack.
4. Fazer o plano de desenvolvimento.
