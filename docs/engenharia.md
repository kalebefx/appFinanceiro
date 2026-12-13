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

### 12. Segurança, dados e operação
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

### 15. CLAUDE.md e skill de mentor
- Resumo do estado do projeto para qualquer sessão.
- Skill de mentor no estilo da `orion-mentor`: explica o porquê, faz junto e não age sem ser chamada.
- Documento de entrada: `docs/documentacao-inicial.md`, com o resumo do projeto e a lista de todos os documentos (como no Orion).
- **Saída:** `CLAUDE.md`, `docs/documentacao-inicial.md` e `.claude/skills/`.

### 16. Plano de implementação (superpowers: writing-plans)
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
| 9 | Modelo de dados | Feita (blocos 1–3 aprovados; 4–6 aguardando leitura de Kalebe) |
| 10 | API e ferramentas da IA | Feita (bloco 1 aprovado; 2–8 aguardando leitura de Kalebe) |
| 11 | Diagramas | Feita (bloco 1 aprovado; desenhos aguardando leitura de Kalebe) |
| 12 | Segurança, dados e operação | — |
| 13 | Processo | — |
| 14 | Cronograma | — |
| 15 | CLAUDE.md e skill de mentor | — |
| 16 | Plano de implementação | — |

---

## Onde paramos e como continuar (12/12/2026)

**Feito:** etapas 1 a 8.
- Escopo e requisitos: `docs/requisitos.md`. Comportamento da IA: `docs/agente.md`. Teste do banco: `docs/referencias/teste-pluggy.md`. Protótipo: `prototipo/index.html` (decisões em `docs/alinhamento.md`, "Etapa 5"). Stack: `docs/tech-stack.md`.
- Revisão das etapas 1 a 6 em 12/12/2026, com um leitor de fora: 9 decisões novas (seção "Revisão antes do design doc" no fim de `docs/requisitos.md`) e textos antigos corrigidos.
- Design doc da V01 aprovado: `docs/superpowers/specs/2026-12-12-v01-design.md`. Na etapa 7 entraram também: o código classifica antes da IA, conta fixa nova (RF67) e conta fixa ativa ou pausada (RF68).
- Depois da aprovação, o design ganhou as regras da sobra (folga, Guardado, mês atual) e a arquitetura por dentro (seção 5.7), conferidas por um revisor de fora.
- Etapa 8 (regras de negócio) fechada em 12/12/2026: RN01 a RN28 em `docs/regras-de-negocio.md`. RN01 a RN06 aprovadas uma a uma; RN07 a RN28 escritas pelo Claude de uma vez e aprovadas por Kalebe em bloco, com a leitura detalhada para depois (o que ele mudar entra no documento com a data).
- **Em andamento: etapa 9 (modelo de dados)**, em `docs/diagramas/modelo-de-dados.md`. Blocos de 4: (1) combinados para todas as tabelas, aprovado em 12/12/2026; (2) entradas e contas fixas, aprovado em 12/12/2026; (3) cartão, parcelas, dívidas, a receber e contas futuras, aprovado em 12/12/2026; (4) desejos, categorias e ajustes; (5) banco; (6) IA e operação. Os blocos 4 a 6, a lista das 27 tabelas e o diagrama (`modelo-de-dados.drawio` e `.png`) foram feitos em 12/12/2026 por três agentes (organizador, executor e revisor), a pedido de Kalebe, e estão **aguardando a leitura dele**, junto com a seção "Pontos para Kalebe decidir" do documento. Com o "sim", a etapa 9 ganha ✔️.
- Etapa 10 (API e ferramentas da IA) feita em 12/12/2026: `docs/api.md` (8 blocos, 57 rotas e 10 ferramentas da IA) e `docs/postman/` (coleção com 97 requisições, gerada do `api.md`, e um ambiente local sem segredo). Bloco 1 aprovado por Kalebe; blocos 2 a 8 escritos de uma vez, a pedido dele, e **aguardando a leitura dele**, junto com os "Pontos para Kalebe decidir".
- Etapa 11 (diagramas), em draw.io. Bloco 1 aprovado em 12/12/2026: (1) revisão diária em raias (Pluggy, servidor, IA, pessoa e celular), com as falhas em âmbar; (2) chat lançando um gasto, em sequência, com a chave do comando, o cartão do número e o Desfazer; (3) camadas do servidor, com os caminhos proibidos marcados; (4) `.drawio` + `.png` no padrão do modelo de dados e um `docs/diagramas/README.md`. Kalebe ainda lê as etapas 9 e 10. Os três diagramas foram feitos em 12/12/2026 (`revisao-diaria`, `chat-lancando-gasto`, `camadas-do-servidor`) e estão **aguardando a leitura de Kalebe**; o README da pasta tem os links para abrir cada um no draw.io direto do GitHub.
- **Próxima: etapa 12 (segurança, dados e operação).**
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
