# Roteiro da engenharia (V01)

Criado em 12/12/2026. É a lista de etapas antes de escrever código do produto, no método da skill **superpowers** (entender → design aprovado → plano → código) e no formato de documentação do **Orion** (regras com ID, modelo de dados, contrato da API, processo e cronograma).

Como usar:

- Uma etapa por vez, na ordem. Cada etapa só fecha com o "ok" de Kalebe, e o resultado vai para o arquivo indicado.
- A tabela de status no fim é o ponto de partida de qualquer sessão nova.
- Etapas que mudam o trabalho dos dois (stack, processo, cronograma) precisam também do "ok" do amigo.
- Nenhum código do produto antes da etapa 16 aprovada. O código será escrito com o Opus.

---

## Fase 1 · Produto: o que vamos fazer

### 1. Escopo da V01 ✔️ (12/12/2026)
- **Saída:** seção "Escopo da V01" em `docs/requisitos.md`.
- **Pronto quando:** está claro o que entra, o que fica fora e o que é "deu certo".

### 2. Requisitos da V01 ✔️ (12/12/2026)
- Passar um a um os itens **[P]** (aprovar, mudar ou tirar).
- Tirar da lista o que não é da V01 e dar prioridade a cada requisito (Must, Should, Could).
- Resolver o "Em aberto" que for de produto (valor do dia a dia).
- Acrescentar o que a V01 nova exige: login, servidor no ar, revisão no celular.
- **Saída:** `docs/requisitos.md` com cada requisito marcado como decidido e com prioridade.
- **Pronto quando:** não sobra nenhum [P] na V01.

### 3. Comportamento do agente de IA ✔️ (12/12/2026)
- O que ele pode fazer sozinho, o que só sugere e o que nunca faz.
- Quando pergunta e quando lança direto; como aprende ("João S." = lanchonete).
- O que é mandado para a IA e o que fica só no servidor (privacidade).
- Tom de voz, erro ("não entendi") e Desfazer.
- Modelo de IA, limite de custo por mês e o que acontece quando o limite chega.
- **Saída:** `docs/agente.md`.
- **Pronto quando:** dá para escrever as conversas de exemplo sem dúvida sobre o que a IA faria.

### 4. Teste dos dados do banco (Meu Pluggy) ✔️ (12/12/2026)
- Conectar uma conta real e ver, sem guardar no repositório, se chegam: compras de fatura aberta, parcelas, nome no Pix, transferência entre contas próprias, pagamento de fatura e estorno.
- Ver a cada quanto tempo atualiza e como avisa quando a autorização vence.
- **Saída:** `docs/referencias/teste-pluggy.md` (só a conclusão, sem dados reais).
- **Pronto quando:** sabemos o que o banco entrega e o que a IA vai ter que completar.
- **Por que agora:** é a maior aposta da V01. Se os dados não vierem como esperado, isso muda requisitos e regras antes de qualquer código.

### 5. Protótipo para celular ✔️ (12/12/2026)
- Ajustar `prototipo/index.html` para o celular primeiro, só com as telas da V01: entrar, ligar o banco, chat com a revisão, "Seu ano", cadastros e conta.
- **Saída:** protótipo aprovado.
- **Pronto quando:** Kalebe navegou no celular e aprovou cada tela.

---

## Fase 2 · Técnica: como vamos fazer

### 6. Stack ✔️ (12/12/2026)
- Escolher juntos, com 2 ou 3 opções comparadas para cada parte:
  - linguagem (TypeScript na tela e no servidor, decidido em 12/12/2026);
  - banco de dados;
  - app Android (PWA, Kotlin ou multiplataforma);
  - modelo e SDK da IA;
  - servidor (Oracle Always Free): HTTPS, domínio e backup fora da Oracle;
  - notificação no celular.
- Critério (12/12/2026): o que o projeto precisa e o que funciona melhor com IA escrevendo o código; currículo e o que cada um já sabe não entram.
- Ferramentas da squad (quadro, diagramas, reuniões, senhas) e ambiente de desenvolvimento.
- **Saída:** `docs/tech-stack.md`, com o motivo de cada escolha e o que foi descartado.
- **Pronto quando:** Kalebe e o amigo concordaram.

### 7. Design doc (superpowers) ✔️ (12/12/2026)
- Juntar intenção, objetivos, o que não fazer, restrições, opções consideradas e decisões.
- Um leitor de fora (subagente) confere se dá para construir a partir dele.
- **Saída:** `docs/superpowers/specs/AAAA-MM-DD-v01-design.md`.
- **Pronto quando:** aprovado por Kalebe.

### 8. Regras de negócio
- Cada regra com ID (RN01, RN02...) e, mais tarde, um teste com o ID no nome.
- Assuntos:
  - cálculo da sobra do mês;
  - entrada incerta e valor a receber;
  - fatura do cartão (fechamento e vencimento);
  - parcelas e dívidas com juros;
  - "cabe?" e desejo parcelado;
  - não contar duas vezes;
  - ligar o lançamento do banco à conta fixa;
  - Desfazer.
- **Saída:** `docs/regras-de-negocio.md`.
- **Pronto quando:** cada regra tem pelo menos um exemplo com números.

### 9. Modelo de dados
- Tabelas, ligações, restrições e o que acontece ao excluir.
- **Saída:** `docs/diagramas/modelo-de-dados.md` (as tabelas e as decisões) e `docs/diagramas/modelo-de-dados.drawio`, com o PNG exportado para o GitHub mostrar. Diagrama em draw.io, não em Mermaid (Kalebe, 12/12/2026).
- **Pronto quando:** cobre todos os requisitos Must.

### 10. Contrato da API e ferramentas da IA
- Endpoints e formato de erro.
- As "ferramentas" que a IA chama (lançar, corrigir, consultar, simular), que usam as mesmas regras das telas.
- Coleção do Postman com todas as rotas, versionada em `docs/postman/` (como no Orion).
- **Saída:** `docs/api.md` e `docs/postman/`.
- **Pronto quando:** cada tela e cada ação da IA tem o endpoint ou a ferramenta dela.

### 11. Diagramas
- Fluxo da revisão diária, fluxo do chat lançando um gasto e camadas do backend.
- **Saída:** `docs/diagramas/` (`.drawio` + `.png`, com links para abrir e editar no draw.io em `docs/diagramas/README.md`).

### 12. Segurança, dados e operação ✔️ (13/12/2026)
- Login e sessão, HTTPS e segredos fora do código.
- Backup diário fora da Oracle, com teste de restauração.
- O que fazer se a Oracle desligar o servidor.
- Logs, aviso de falha (nunca falhar calado) e apagar os próprios dados.
- **Saída:** `docs/seguranca-e-operacao.md`.
- **Pronto quando:** cada risco tem uma resposta.

---

## Fase 3 · Como vamos trabalhar

### 13. Processo
- Uma branch por card, PR com revisão do outro, Conventional Commits em português.
- Definição de Pronto para começar (DoR) e para terminar (DoD).
- Tipos de teste, CI no GitHub Actions e ambientes (dev no navegador, produção na Oracle).
- Caderno de aprendizados: `docs/aprendizados/`, um arquivo por assunto (como no Orion).
- **Saída:** `docs/processo.md` e `docs/aprendizados/`.

### 14. Cronograma
- Sprints semanais, uma fatia completa por sprint e o mais arriscado primeiro (banco e cálculo).
- Divisão do trabalho entre os dois e data prevista da V01.
- **Saída:** `docs/cronograma.md` (e, se quiserem, um quadro no Trello).

### 15. CLAUDE.md e skill do projeto ✔️ (13/12/2026)
- Resumo do estado do projeto para qualquer sessão.
- Skill do projeto (`appfinanceiro-dev`): como o código é feito, do card ao PR. *(Mudou em 13/12/2026: no lugar da skill de mentor no estilo da `orion-mentor`.)*
- Documento de entrada: `docs/documentacao-inicial.md`, com o resumo do projeto e a lista de todos os documentos (como no Orion).
- **Saída:** `CLAUDE.md`, `docs/documentacao-inicial.md` e `.claude/skills/`.

### 16. Plano de implementação (superpowers: writing-plans) ✔️ (13/12/2026)
- Um plano por sprint, com tarefas pequenas, cada uma com o teste dela.
- **Saída:** `docs/superpowers/plans/`.
- **Pronto quando:** aprovado. Depois disso começa o código.

---

## Status

| # | Etapa | Status |
|---|---|---|
| 1 | Escopo da V01 | ✔️ 12/12/2026 |
| 2 | Requisitos da V01 | ✔️ 12/12/2026 |
| 3 | Comportamento do agente | ✔️ 12/12/2026 |
| 4 | Teste do Meu Pluggy | ✔️ 12/12/2026 (conta corrente; cartão a confirmar quando houver um cartão com uso) |
| 5 | Protótipo para celular | ✔️ 12/12/2026 |
| 6 | Stack | ✔️ 12/12/2026 |
| 7 | Design doc | ✔️ 12/12/2026 |
| 8 | Regras de negócio | ✔️ 12/12/2026 (RN01–RN28; leitura detalhada de Kalebe pendente) |
| 9 | Modelo de dados | ✔️ 12/12/2026 |
| 10 | API e ferramentas da IA | ✔️ 12/12/2026 |
| 11 | Diagramas | ✔️ 12/12/2026 |
| 12 | Segurança, dados e operação | ✔️ 13/12/2026 |
| 13 | Processo | Aprovada por Kalebe em 13/12/2026; falta o "ok" do amigo |
| 14 | Cronograma | Aprovada por Kalebe em 13/12/2026; falta o "ok" do amigo |
| 15 | CLAUDE.md e skill do projeto | ✔️ (13/12/2026) |
| 16 | Plano de implementação | ✔️ 13/12/2026 (um plano por sprint; o da S03 é proposta de 16/12/2026) |

---

## Onde paramos e como continuar (27/12/2026)

**Plano aprovado pelos dois:** [fim da V01 e as sprints de janeiro](superpowers/plans/2026-12-25-fim-da-v01-e-janeiro.md), escrito em 25/12/2026 a pedido do amigo. Traz a entrega dia a dia até 31/12, o aviso da entrada atrasada que falta no Essencial (RF06) e as sprints S04 a S07. O amigo aprovou em 25/12/2026, e Kalebe, em 26/12/2026. **O código das sprints S04 a S07 já foi adiantado** e entrou na `main` pelo [PR 61](https://github.com/kalebefx/appFinanceiro/pull/61); ficaram de fora a fatura prevista (RF17) e os consertos do uso real. Detalhes no `docs/cronograma.md`, "Depois da V01".

O QA de janeiro, em 26/12/2026, consertou o uso do Guardado (RN16, RN18) e deu linha própria à entrada sem cadastro (RN03). Em 27/12/2026, a revisão do cartão e do banco ligou o cartão cadastrado ao do banco e consertou o que sumia, voltava ou mudava de valor (RN08, RN10, RN20, RN22); o chat passou a conferir o dia (RNF03).

**Para continuar agora: [`docs/continuar-s03.md`](continuar-s03.md)**, com o que está pronto, o que falta até a `v1.0.0` e quem faz cada parte.

**Feito:** etapas 1 a 12.
- Escopo e requisitos: `docs/requisitos.md`. Comportamento da IA: `docs/agente.md`. Teste do banco: `docs/referencias/teste-pluggy.md`. Protótipo: `prototipo/index.html` (decisões em `docs/alinhamento.md`, "Etapa 5"). Stack: `docs/tech-stack.md`.
- Revisão das etapas 1 a 6 em 12/12/2026, com um leitor de fora: 9 decisões novas (seção "Revisão antes do design doc" no fim de `docs/requisitos.md`) e textos antigos corrigidos.
- Design doc da V01 aprovado: `docs/superpowers/specs/2026-12-12-v01-design.md`. Na etapa 7 entraram também: o código classifica antes da IA, conta fixa nova (RF67) e conta fixa ativa ou pausada (RF68).
- Depois da aprovação, o design ganhou as regras da sobra (folga, Guardado, mês atual) e a arquitetura por dentro (seção 5.7), conferidas por um revisor de fora.
- Etapa 8 (regras de negócio) fechada em 12/12/2026: RN01 a RN28 em `docs/regras-de-negocio.md`. RN01 a RN06 aprovadas uma a uma; RN07 a RN28 escritas pelo Claude de uma vez e aprovadas por Kalebe em bloco, com a leitura detalhada para depois (o que ele mudar entra no documento com a data).
- Etapa 9 (modelo de dados) fechada em 12/12/2026: 27 tabelas em `docs/diagramas/modelo-de-dados.md` e o diagrama `modelo-de-dados.drawio`. Blocos 1 a 3 aprovados um a um; blocos 4 a 6 e os pontos em aberto aprovados com a etapa (onde havia proposta, vale a proposta).
- Etapa 10 (API e ferramentas da IA) fechada em 12/12/2026: `docs/api.md` (57 rotas e 10 ferramentas da IA; a 58ª, `GET /api/v1/saude`, entrou na etapa 12) e `docs/postman/` (97 requisições). Aprovada inteira por Kalebe. Fica como tarefa conferir o endereço de renovação da autorização no Meu Pluggy (RF59).
- Etapa 11 (diagramas) fechada em 12/12/2026: revisão diária, chat lançando um gasto e camadas do servidor, em draw.io; links para abrir e editar em `docs/diagramas/README.md`.
- Etapa 12 (segurança, dados e operação) fechada em 13/12/2026: `docs/seguranca-e-operacao.md`, com 5 blocos aprovados (acesso e segredos; backup e restauração; se a Oracle desligar; logs, avisos e apagar os dados; IA e texto vindo do banco), a lista única de avisos de falha e a tabela "Cada risco e a sua resposta". Entrou a rota `GET /api/v1/saude`.
- Etapa 13 (processo) aprovada por Kalebe em 13/12/2026: `docs/processo.md` (5 blocos: ritmo da dupla, DoR e DoD, Git e GitHub, ambientes, CI e testes, caderno de aprendizados) e `docs/aprendizados/README.md`. **Falta o "ok" do amigo**, que lê o documento inteiro; depois disso ganha ✔️.
- Etapa 14 (cronograma) aprovada por Kalebe em 13/12/2026: `docs/cronograma.md`. **Meta da V01: 31/12/2026**, só com o Essencial, em 3 sprints (S01 14–20/12, S02 21–27/12, S03 28–31/12); o Importante fica para janeiro. **Falta o "ok" do amigo.**
- **Etapa 15 fechada em 13/12/2026:** a skill `.claude/skills/appfinanceiro-dev/` (como o código é feito, do card ao PR, no lugar de uma skill de mentor), o `CLAUDE.md` completo e o documento de entrada `docs/documentacao-inicial.md`. O appFinanceiro entrou no painel Constância (id `appfinanceiro`, 0/3 sprints).
- **Etapa 16 fechada (plano de implementação).** Bloco 1 aprovado em 13/12/2026: um plano por sprint, escrito no começo dela (o da S02 no Planning de 21/12, o da S03 no de 28/12); a S01 começa pelo mais arriscado (o `core` e a máquina da Oracle, que Kalebe cria na segunda); uma tarefa do plano = um card = um PR; execução na própria sessão, com `/code-review` em cada card e um revisor separado no fim da sprint. Plano da S01 aprovado em 13/12/2026: `docs/superpowers/plans/2026-12-13-s01-esqueleto-e-sobra.md` (12 tarefas; a 0 é a conta da Oracle, com Kalebe).
- **Engenharia concluída. S01 em andamento (14/12 → 20/12):** em 13/12/2026 as 11 tarefas de código da S01 entraram na `main` (o detalhe está no "Andamento" de `docs/cronograma.md`). QA feito (#21): 7 falhas consertadas, cada uma com teste. Os 10 pontos que o QA deixou foram decididos pelo amigo em 14/12/2026, consertados e aprovados por Kalebe em 15/12/2026 (#24; detalhe em `docs/alinhamento.md`). Falta: a tarefa 0 (Oracle e rclone, Kalebe), conferir no celular e a Review de 20/12. Falta o "ok" do amigo nas etapas 13 e 14.
- **Plano da S02 escrito em 14/12/2026**, antes do Planning de 21/12, a pedido do amigo: `docs/superpowers/plans/2026-12-14-s02-o-banco-entra.md` (14 tarefas; a 0 é o teste do cartão com uso e as chaves, e a 13 é ligar o banco no servidor de Kalebe). Kalebe aprovou em 15/12/2026, com as 8 decisões; falta o "sim" do amigo da seção "Decisões que este plano pede".
- **S02 com o código pronto em 16/12/2026:** as tarefas 1 a 12 do plano, o QA e a revisão independente estão na `main` (#26 a #43; detalhe no "Andamento" da S02 em `docs/cronograma.md`). Falta o que depende do banco de verdade: a Tarefa 0 (cartão com uso) e a 13 (ligar o banco no servidor de Kalebe), e conferir os pontos "a confirmar" (`docs/continuar-s02.md`). Para rodar no PC é preciso Node 24.22.1 ou mais novo.
- **S03, backend quase pronto em 18/12/2026:** plano aprovado pelos dois; tarefas 1 a 5, 7 e 10 na `main` (#47 a #53; detalhe no "Andamento" da S03 em `docs/cronograma.md`). O servidor da Oracle tem limite em 27/12.
- **S03 em 22/12/2026:** entraram o chat no servidor inteiro (Tarefa 8), o login com Google no servidor, os dados que as telas precisam e a ligação das telas com o servidor. No mesmo dia ficaram prontas as telas (Entrar, 6 e 9) e o ponta a ponta (11), no [PR 56](https://github.com/kalebefx/appFinanceiro/pull/56). Falta a entrega (12), que é da dupla.
- **QA final da S03 em 22/12/2026:** segurança e uso, com os consertos no mesmo PR (resumo em `docs/cronograma.md`; causa de cada falha em `docs/aprendizados/erros-que-cometemos.md`). A publicação agora pede quatro *Secrets* por servidor, com o `SSH_IDENTIDADE` novo.
- **Plano da S03 escrito em 16/12/2026**, antes do Planning de 28/12, a pedido do amigo: `docs/superpowers/plans/2026-12-16-s03-chat-e-seu-ano.md` (13 tarefas; a 0 confere os limites da Groq e a 12 põe o servidor do amigo no ar). O amigo aprovou em 16/12/2026, com as 8 decisões, e Kalebe em 18/12/2026.
- **Para quem chega agora:** rodar o app no PC pelo "Como rodar no PC" do `README.md`; pegar um card do Trello e seguir a skill `.claude/skills/appfinanceiro-dev/`.
- **Lembretes com data:** em 27/12/2026, conferir se o acesso à Pluggy continua depois do trial do Dashboard. Antes da sprint do cartão, testar com um cartão com uso.
- Histórico das decisões e dos motivos: `docs/alinhamento.md`.

**Resumo da V01 em uma linha:** app Android (no PC também funciona), cada pessoa com o próprio servidor grátis na Oracle e o próprio Meu Pluggy; o banco traz os gastos, a IA organiza e conversa, e a tela "Seu ano" responde "cabe?" mês a mês.

**Etapa 4, teste dos dados do banco (Meu Pluggy): feita em 12/12/2026** com a conta corrente do Inter. Resultado em `docs/referencias/teste-pluggy.md`. O cartão não pôde ser testado (Kalebe não usa cartão de crédito); o cartão continua na V01, e as regras de cartão da etapa 8 seguem a documentação da Pluggy, marcadas "a confirmar com dados reais" até alguém testar com um cartão com uso.
Para repetir o teste (por exemplo, com um cartão), seguir "Como se chega aos dados" em `docs/referencias/teste-pluggy.md`. O script descartável fica fora do Git, no PC de Kalebe; ele não mostra nenhum dado real.

**Como estamos trabalhando com o Claude Code:**
- Uma etapa por vez, na ordem desta lista. Dentro da etapa, as decisões vêm em blocos de 4 itens curtos, e cada item só fecha com um "sim".
- Toda decisão vai para o arquivo da etapa, com a data. A etapa fechada ganha ✔️ na tabela de status e um commit próprio.
- Nada de código do produto antes da etapa 16. Na fase de código, usar o modelo Opus.
- Commits sem a linha de coautoria do Claude.
- As etapas 6 (stack), 13 (processo) e 14 (cronograma) precisam do "ok" dos dois. Na stack, TypeScript já foi escolhido.
