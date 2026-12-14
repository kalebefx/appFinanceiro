# Processo de trabalho (etapa 13)

Como a dupla planeja, escreve, revisa e publica o código, a partir da primeira sprint. Base: o `processo.md` do Orion, adaptado para duas pessoas.

Blocos: (1) ritmo da dupla; (2) pronto para começar e pronto para terminar; (3) Git e GitHub; (4) ambientes, CI e testes; (5) caderno de aprendizados.

**Esta etapa precisa do "ok" de Kalebe e do amigo.** Kalebe aprova bloco a bloco; o amigo lê o documento inteiro no fim.

## Bloco 1 · Ritmo da dupla (aprovado por Kalebe em 13/12/2026; falta o "ok" do amigo)

1. **Encontros da semana, no Discord.**

   | Encontro | Quando | Duração | Saída |
   | --- | --- | --- | --- |
   | Planning | Segunda, em chamada | 20 min | Os cards da semana e a meta escrita |
   | Daily | Todo dia trabalhado, por escrito no #daily | 2 min | Três linhas: o que fiz, o que vou fazer, o que travou |
   | Review | Domingo, em chamada | 20 min | Cada um mostra o que está no ar; o que não terminou volta para o topo do Backlog |
   | Retrospectiva | A cada 4 semanas | 30 min | Começar, Parar e Continuar, com no máximo 3 ações |

   *Por quê:* a daily por escrito não exige os dois online na mesma hora; chamada só onde conversar rende mais que escrever.
2. **Quadro no Trello** ([appFinanceiro](https://trello.com/b/MjpKm2yC/appfinanceiro), no formato do quadro do Orion). Listas: 📌 Referência › 📋 Product Backlog › 🎯 Sprint Backlog (a semana) › 🔧 Em andamento › 👀 Em revisão › ✅ Concluído › 🧊 Depois da V01. No máximo 1 card em andamento por pessoa.
   *Por quê:* com dois, começar muita coisa ao mesmo tempo é o jeito mais rápido de não terminar nenhuma.
3. **Como é um card.** A semana no título (`[S01] Lançar gasto pelo formulário`), um dono, a prioridade (Essencial, Importante ou Desejável), os RF e RN que atende, os critérios de aceite e o prazo no domingo da semana.
   *Por quê:* quem pega o card sabe o que fazer e como provar que terminou, sem precisar perguntar.
4. **Quem decide o quê.** Escopo e prioridade só mudam na Planning, com os dois. Na revisão de PR, só se bloqueia por bug, regra de negócio quebrada ou documento desatualizado; gosto pessoal vira comentário. Empate: vale o que está escrito nos documentos; se nada estiver escrito, vale o mais simples.
   *Por quê:* com dois, um impasse trava tudo. Combinar antes evita a discussão no meio do PR.

## Bloco 2 · Pronto para começar e pronto para terminar (aprovado por Kalebe em 13/12/2026; falta o "ok" do amigo)

1. **Pronto para começar (DoR).** Um card só entra na semana quando:
   - [ ] cita os RF e as RN;
   - [ ] tem critérios de aceite verificáveis;
   - [ ] tem a rota no `docs/api.md` e as tabelas no `docs/diagramas/modelo-de-dados.md`, se mexe no servidor;
   - [ ] tem a tela no protótipo (`prototipo/`), se mexe na tela;
   - [ ] cabe na semana; se não cabe, é dividido.

   *Por quê:* card vago vira pergunta no meio da semana, e com dois isso trava os dois.
2. **Pronto para terminar (DoD).** Um card só vai para Concluído quando:
   - [ ] está na `main`, por um PR revisado pelo outro;
   - [ ] o CI está verde;
   - [ ] cada RN do card tem teste automático;
   - [ ] a rota está na coleção do Postman (`docs/postman/`);
   - [ ] a tela segue o protótipo e foi testada no celular, no claro e no escuro;
   - [ ] está no ar (depois que o servidor existir);
   - [ ] os documentos afetados foram atualizados.

   *Por quê:* "funciona na minha máquina" não é pronto.
3. **Regras do produto dentro do DoD.** Em todo PR, o revisor confere:
   - [ ] todo número na tela vem do `packages/core`, nunca de conta feita na tela ou pela IA;
   - [ ] todo erro aparece para a pessoa; nada falha calado;
   - [ ] o texto segue a voz: sem culpa, sem a palavra "controle", sem exclamação, resposta primeiro;
   - [ ] cores lisas, sem degradê.

   *Por quê:* são as regras que fazem o app ser este app, e é fácil quebrar uma sem querer, principalmente com código escrito por IA.
4. **O que não ficou pronto e os bugs.** Card não vai "quase pronto" para Concluído: na Review, volta ao topo do Backlog, dividido se preciso. A meta da semana pode ser cortada; o DoD, nunca. Bug que mostra número errado ou perde dado passa na frente de tudo, na mesma semana; os outros viram card normal.
   *Por quê:* num app de dinheiro, número errado é a pior falha. O resto pode esperar a fila.

## Bloco 3 · Git e GitHub (aprovado por Kalebe em 13/12/2026; falta o "ok" do amigo)

1. **Branches.** A `main` está sempre funcionando: o GitHub só aceita mudança nela por PR, com a aprovação do outro e o CI verde. Uma branch por card: `feat/s01-lancar-gasto`, `fix/s03-sobra-negativa`, `docs/s02-regras-cartao`. Merge por *squash*, e a branch é apagada depois. A proteção da `main` liga na primeira sprint; até lá, a documentação segue direto na `main`.
   *Por quê:* a `main` é a versão que sempre pode ir para o ar, e o histórico fica com um commit por card.
2. **Commits.** Conventional Commits em português, com a regra quando houver:

   ```
   feat(lancamento): lança gasto pelo formulário
   fix(sobra): conta entrada atrasada (RN05)
   test(cartao): cobre fatura paga pela metade (RN09)
   docs(api): inclui rota de saúde
   refactor(core): separa a conta do Guardado
   ci: roda os testes de ponta a ponta
   chore: atualiza dependências
   ```

   Sem a linha `Co-Authored-By` do Claude.
   *Por quê:* o histórico fica legível, e dá para achar o commit de cada regra.
3. **Pull Request.** Modelo fixo em `.github/pull_request_template.md`:

   ```
   ## O que muda
   ## RF e RN
   ## Como testar
   ## Checklist
   - [ ] CI verde
   - [ ] Teste para cada RN do card
   - [ ] Rota no Postman / tela igual ao protótipo, no celular, claro e escuro
   - [ ] Número vem do packages/core
   - [ ] Nenhum erro calado
   - [ ] Voz: sem culpa, sem "controle", sem exclamação
   - [ ] Cores lisas, sem degradê
   - [ ] Documentos atualizados
   ```

   PR pequeno (até umas 400 linhas mudadas), revisado em até 1 dia. Quem abre o PR responde por cada linha, mesmo as escritas por IA, e precisa saber explicá-las.
   *Por quê:* PR grande não é revisado, só aprovado. E num projeto com muito código de IA, a revisão é onde alguém de fato lê o que foi escrito.
4. **Versões.** Versão semântica, com tag no GitHub e notas do que mudou. Cada Review que põe algo novo no ar gera um `v0.N.0`; `v1.0.0` é a V01 completa (data no `docs/cronograma.md`, etapa 14).
   *Por quê:* se algo quebrar no ar, dá para voltar à versão anterior pelo nome, e as notas viram o resumo de cada semana.

## Bloco 4 · Ambientes, CI e testes (aprovado por Kalebe em 13/12/2026; falta o "ok" do amigo)

1. **Ambientes.**

   | Onde | Como roda | Dados |
   | --- | --- | --- |
   | No PC (dev) | `pnpm dev` sobe a tela e o servidor juntos, com um SQLite local | Uma pessoa de mentira, criada por um *seed* |
   | Servidor de Kalebe | Oracle | Os dados reais dele; recebe cada versão primeiro |
   | Servidor do amigo | Oracle | Os dados reais dele; recebe a versão depois que ela passa pelo de Kalebe |

   *Por quê:* cada um tem o seu servidor, então o de Kalebe vira o ambiente de teste de graça. Se uma versão tiver problema, só um dos dois sente.
2. **CI e publicação.** Em todo PR, o GitHub Actions confere os tipos e roda o lint, o Vitest, o Playwright e o build. Merge na `main` publica sozinho no servidor de Kalebe; a tag da Review (`v0.N.0`) publica no do amigo. Depois de publicar, o deploy confere o `GET /api/v1/saude` e, se falhar, volta sozinho para a versão anterior (o backup antes da migração já está decidido em `docs/seguranca-e-operacao.md`). A volta troca só o código, não o banco: por isso **toda migração precisa funcionar também com a versão anterior do código** (só acrescentar tabela ou coluna que aceita vazio ou tem padrão; apagar ou renomear fica para uma publicação seguinte, quando nada mais usa). O checklist do PR pergunta isso (revisão de 13/12/2026).
   *Por quê:* publicar não depende de lembrar passos, e uma versão quebrada não fica no ar.
3. **Tipos de teste.**

   | Tipo | Ferramenta | O que cobre |
   | --- | --- | --- |
   | Unidade | Vitest | `packages/core` e as regras. Os exemplos e os casos difíceis de cada RN em `docs/regras-de-negocio.md` viram testes |
   | Integração | Vitest + SQLite em memória | Rotas e comandos com banco de verdade: chave do comando, Desfazer, transação |
   | Ponta a ponta | Playwright | Entrar, lançar pelo formulário, lançar pelo chat, "cabe?" e revisão do dia |
   | API à mão | Postman | A coleção em `docs/postman/` |

   Meta: 100% das RN com teste. Não há meta de porcentagem de linhas.
   *Por quê:* as RN já vêm com exemplos escritos, que são meio teste pronto; a porcentagem de linhas mede quantidade, não se o que importa está coberto.
4. **Dados nos testes.** Nunca dados reais. A IA nos testes automáticos é falsa (respostas gravadas), e a Pluggy também (respostas no formato real, montadas à mão). A pessoa de mentira do *seed* tem salário, contas fixas, cartão, parcelado e uma dívida, para cobrir os casos. Na S01 (`pnpm --filter @appfinanceiro/server seed`, só num banco vazio e fora do build do servidor), ela tem o que já existe: salário, freela incerto, aluguel, luz que varia, academia, dia a dia de R$ 1.000 e alguns gastos; cartão, parcelado e dívida entram com as tabelas deles.
   *Por quê:* teste que depende de IA ou de banco de verdade falha por motivo que não é bug, e aí ninguém confia mais nele.

## Bloco 5 · Caderno de aprendizados (aprovado por Kalebe em 13/12/2026; falta o "ok" do amigo)

O caderno da dupla fica no Git, em `docs/aprendizados/`, no formato do Orion. O caderno pessoal de Kalebe (`pessoal/aprendizados-entrevista.md`) continua separado e fora do Git.

1. **Estrutura.** Um `README.md` com o índice e a lista "🔁 Estudar mais", e um arquivo por assunto. Na etapa 16 começam quatro: `glossario.md`, `erros-que-cometemos.md`, `regras-gerais.md` (checklists do tipo "toda rota precisa de…") e `ferramentas.md`. Os outros nascem quando o assunto aparece: `typescript.md`, `react.md`, `hono-e-api.md`, `sqlite-e-drizzle.md`, `testes.md`, `ia-no-produto.md`.
   *Por quê:* arquivo vazio criado "para depois" vira lixo; cada um nasce quando há o que escrever.
2. **Um caderno para os dois.** `erros-que-cometemos.md` é uma tabela por semana (errado, certo, por quê), com uma coluna "quem". Glossário e checklists são comuns.
   *Por quê:* o erro de um é a aula do outro, e a coluna "quem" mostra que tipo de erro cada um repete.
3. **Quando escrever.** Todo comentário de PR que apontou um erro de verdade vira uma linha em `erros-que-cometemos.md`, escrita por quem abriu o PR, antes do merge. Na retrospectiva, a dupla relê o caderno e atualiza o "🔁 Estudar mais".
   *Por quê:* se depender de lembrar, ninguém escreve. Preso ao PR e à retro, o caderno anda sozinho.
4. **Código de IA que não foi entendido.** Antes do merge, quem abriu o PR explica o trecho com as próprias palavras, em poucas linhas, no arquivo do assunto.
   *Por quê:* é a outra metade do "quem abre o PR responde por cada linha": o app fica pronto e os dois aprendem de verdade.
