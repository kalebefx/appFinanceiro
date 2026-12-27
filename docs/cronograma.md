# Cronograma da V01 (etapa 14)

| Campo | Valor |
| --- | --- |
| Início da S01 | **14/12/2026** (segunda), assim que a etapa 16 for aprovada |
| Meta da V01 (`v1.0.0`) | **31/12/2026**, pedido de Kalebe em 13/12/2026 |
| Formato | 3 sprints: S01 e S02 semanais (segunda a domingo) e S03 curta (28/12 a 31/12) |
| Escopo até 31/12 | O **Essencial** de `docs/requisitos.md`. O Importante só entra se sobrar tempo |
| Versão | 1.0 |
| Atualizado em | 13/12/2026 |

O cronograma fixa **o que** fica pronto em cada semana, não quantas horas cada um trabalha (como no Orion). Cada entrega abaixo é um card no Trello, no quadro [appFinanceiro](https://trello.com/b/MjpKm2yC/appfinanceiro), com o prefixo da sprint (`[S00]` a `[S03]`) e os critérios de aceite na descrição. Montado em 13/12/2026 no formato do quadro do Orion: 4 cards de referência, a S00 e a S01 no Sprint Backlog, a S02, a S03 e a release no Product Backlog, e o Importante e o "Se der tempo" em "Depois da V01". As regras de trabalho estão em `docs/processo.md`.

**Esta etapa precisa do "ok" de Kalebe e do amigo.** Kalebe aprovou em 13/12/2026; falta o amigo.

## Decisões (13/12/2026)

1. **Meta de 31/12/2026, só com o Essencial.** Kalebe aprovou a moldura com início em 21/12 e previsão em 21/02/2027, e no mesmo dia trocou a meta para o último dia de 2026. Com isso, a S01 começa em 14/12 e a V01 tem 3 sprints, com natal e ano-novo no meio. Pela regra da "Prioridade da V01" (`docs/requisitos.md`), o Importante e o "Se der tempo" ficam para depois de 31/12, a não ser que sobre tempo.
   *Por quê:* 18 dias não cabem o Essencial e o Importante. Cortar antes, de forma combinada, é melhor do que descobrir no dia 31 o que ficou de fora.
2. **O mais arriscado primeiro.** A S01 põe o esqueleto no ar (servidor, login, deploy, backup) e a conta da sobra; a S02 traz o banco e o cartão; a S03, o chat, o Seu ano e a entrega.
   *Por quê:* o banco e o cálculo são o que mais pode dar errado; com o servidor e o deploy prontos na S01, toda sprint seguinte termina no ar. O aviso da Pluggy de 27/12 cai na S02, antes do chat ser construído em cima dela.
3. **Divisão por fatia, não por camada.** Cada card é uma fatia completa (core, rota e tela), e na Planning cada um escolhe os seus. O `packages/core` e a esteira do banco têm revisão redobrada do outro.
   *Por quê:* "um faz o servidor, o outro a tela" deixa um esperando o outro. Por fatia, os dois aprendem o sistema inteiro.
4. **Quem usa primeiro.** Kalebe usa desde que o banco funcionar (fim da S02) e é a cobaia de cada versão; o amigo recebe a versão pela tag da Review, e em 31/12 os dois estão usando. Substitui a ordem antiga do `docs/alinhamento.md` ("o amigo aplica primeiro, depois Kalebe").
   *Por quê:* quem recebe as versões primeiro acha os problemas, e faz sentido ser quem está mais perto do código toda semana.

## Visão geral

| Sprint | Período | Marco no fim |
| --- | --- | --- |
| Etapas 15 e 16 | 13/12 → 14/12 | `CLAUDE.md` completo, skill do projeto e plano de implementação aprovado; "ok" do amigo nas etapas 13 e 14 · **Etapas 15 e 16 fechadas em 13/12**; falta o "ok" do amigo |
| S01 | 14/12 → 20/12 | Esqueleto no ar: login no celular, lançar à mão e ver a sobra certa · `v0.1.0` |
| S02 | 21/12 → 27/12 | O banco entra: busca diária, cartão, revisão do dia com notificação · `v0.2.0` |
| S03 | 28/12 → 31/12 | Chat, "cabe?", Seu ano, desejos e dívidas; servidor do amigo no ar · **`v1.0.0`** |
| Depois da V01 | Janeiro de 2027 | O Importante e o "Se der tempo" (`v1.1.0` em diante) |

## S01 · 14/12 → 20/12 · Esqueleto no ar e a conta da sobra

**Meta:** entrar pelo celular, lançar à mão e ver a sobra do mês certa.

Plano detalhado (12 tarefas, aprovado em 13/12/2026): `docs/superpowers/plans/2026-12-13-s01-esqueleto-e-sobra.md`. Ajustes de escopo do plano: a notificação do backup que falhou vai para a S02 (com o Web Push); compra no cartão e pausar conta fixa ficam fora da S01.

**Andamento (13/12/2026):** as 11 tarefas de código da S01 estão na `main`: repositório e CI; `core` com dinheiro, datas e a conta da sobra; banco com Drizzle; camada de comandos com Desfazer; login com sessão, bloqueio e `/saude` (#14); cadastros (#16); telas do PWA (#15); backup diário e `/estado` (#17); lançamentos, baixas e meses, com o teste de ponta a ponta (entrar → salário → gasto de R$ 40 → Desfazer) no CI (#19); scripts da Oracle e publicação automática (pulada até o servidor existir). Revisões com correções no Desfazer, no build e no detalhe do mês (#12, #13). QA feito (#21): 7 falhas consertadas, cada uma com teste. **Em 14/12/2026 o amigo decidiu os 10 pontos do QA** ("sem teto de valor, o resto pode consertar"), consertados e aprovados por Kalebe em 15/12/2026 (#24): valor sem teto de produto (só o limite técnico de R$ 90 bilhões), data futura contando no mês dela, datas a até 10 anos de hoje, a mesma chave com outro pedido dando `CONFLITO`, bloqueio do login por aparelho, "voltar" fechando a folha Novo, conta fixa vencida com selo, "Tentar de novo" sem apagar o guardado e o `PATCH` com `sentido` explicando. Continuam como proposta a folga até 100%, o pedido até 100 KB e o caso novo da RN06. Falta: a tarefa 0 (máquina na Oracle e rclone, com Kalebe, `infra/LEIA-ME.md`), conferir no celular, e a Review de 20/12. Em aberto para decidir: se a baixa à mão limita a distância entre a data e o mês da previsão (a RN06 fala em 7 dias, mas para a baixa automática do banco).

- Repositório: monorepo pnpm (`apps/web`, `apps/server`, `packages/core`), TypeScript, ESLint e Prettier, Vitest, CI no GitHub Actions, modelo de PR e proteção da `main` (`docs/processo.md`, blocos 3 e 4).
- Servidor de Kalebe na Oracle: conta em "Pay As You Go" com alerta de US$ 1, script de instalação, Caddy e DuckDNS, firewall, usuário sem root (`docs/seguranca-e-operacao.md`, blocos 1 e 3).
- Login e sessão (RNF13), `GET /api/v1/saude` com UptimeRobot, publicação automática com volta se falhar.
- Backup diário criptografado no Drive, com aviso de falha (RF39).
- Banco de dados com Drizzle (blocos 1 e 2 do modelo) e a camada de comandos: chave do comando, registro de operações e Desfazer (RNF05).
- `packages/core`: a sobra do mês, com os testes das RN da sobra.
- Cadastros: entradas (RF01–RF03, RF05, RF06), contas fixas (RF07, RF08), lançamento à mão e categorias (RF10, RF11), valor do dia a dia informado à mão (RF63).
- Tela Meses no PWA, no claro e no escuro.

## S02 · 21/12 → 27/12 · O banco entra

**Meta:** os lançamentos do banco chegam sozinhos, sem contar duas vezes, e a revisão do dia avisa no celular. Natal no meio: semana mais curta.

Plano detalhado (14 tarefas, escrito em 14/12/2026 a pedido do amigo; Kalebe aprovou em 15/12/2026; **falta o "sim" do amigo**, no Planning de 21/12 ou antes): `docs/superpowers/plans/2026-12-14-s02-o-banco-entra.md`. Ele traz 8 decisões para a dupla aprovar (chaves opcionais, ligar o banco pelo id do item, 2 notificações por dia, entre outras) e a ordem de corte dentro da sprint, se atrasar.

- Antes de começar: testar com um cartão de crédito com uso (pendência da etapa 4).
- Conexão com o Meu Pluggy, várias conexões e data de início (RF45, RF65), horário da busca (RF66).
- Esteira da busca, passos 1 a 6: bruto, mês de caixa, transferência entre contas próprias (RF41), fatura sem contar de novo (RF42), repetidos (RF43), regras aprendidas e baixa de conta fixa e de entrada (RF04, RF09).
- Cartões e compras parceladas (RF14, RF16), com as regras de cartão "a confirmar com dados reais".
- Revisão do dia: classificação da IA em lote (sem ferramentas), perguntas com botões (RF28), notificação só quando há algo (RF27, RF46).
- Última atualização e avisos ao abrir (RF44, RNF11), autorização perto de vencer (RF59).
- **27/12:** conferir se o acesso à Pluggy continua depois do trial.
- Kalebe começa a usar com os dados reais.

**Andamento (16/12/2026, código pronto):** as tarefas 1 a 12 do plano estão na `main` (#26 a #40): tabelas, cartões e parcelados, a sobra com cartão, parcelas e fatura, o Meu Pluggy, a busca no banco completa (bruto, repetidos, sumiu, cartão, transferência, fatura, parcelas, regras, baixa automática e saldo), o agendador com "Atualizar agora", a revisão do dia com IA em lote, a notificação no celular e as telas. QA (#42) e revisão independente da sprint (#41, #43) feitos, com as falhas consertadas e testadas. **Falta:** a Tarefa 0 (teste com cartão com uso), a Tarefa 13 (ligar o banco no servidor de Kalebe, com a máquina da Oracle) e conferir com dados reais os pontos marcados "a confirmar" (`docs/continuar-s02.md`). O `pluggy-sdk` pede **Node 24.22.1 ou mais novo**.

## S03 · 28/12 → 31/12 · Chat, Seu ano e entrega

**Meta:** conversar com a IA para lançar e perguntar "cabe?", planejar o ano, e os dois usando.

Plano detalhado (13 tarefas, escrito em 16/12/2026 a pedido do amigo; o amigo aprovou no mesmo dia e Kalebe em 18/12/2026, ao mandar começar o backend): `docs/superpowers/plans/2026-12-16-s03-chat-e-seu-ano.md`. Ele traz 8 decisões (o Guardado e a restauração pelo app ficam para janeiro, o limite da IA vira configuração, entre outras) e a ordem de corte dentro da sprint. A primeira tarefa de código conserta o estorno no cartão, que hoje conta como entrada (RN08).

**Andamento (18/12/2026):** o backend da S03 começou antes do Planning, como na S02. Já na `main`: tarefas 1 (estorno no cartão, #47), 2 (banco, #48), 3 (dívidas e desejos na sobra, #49), 4 ("cabe?" no core, #51), 5 (desejos, dívidas e "cabe?" no servidor, #53, com revisão independente e 5 correções), 7 (busca, somas e uso da IA, #50) e 10 (teste semanal de restauração, #52). **Falta do backend:** a Tarefa 8 (chat no servidor). Combinado com Kalebe: as telas (tarefas 6, 9 e 11) esperam a marca, decidida antes do front; o servidor da Oracle fica para o mais tarde possível, com limite em **27/12**, dia de conferir o acesso à Pluggy depois do trial; o teste com cartão de crédito (Tarefa 0 da S02) fica para o último dia de backend.

**Mudança de 22/12/2026 (Kalebe):** entra na sprint o **login com Google**, no lugar da senha (RNF13), e as telas ficam o mais para o fim possível. Ordem: chat no servidor e login com Google; depois as telas (6, 9 e a Entrar), o ponta a ponta (11) e a entrega (12). O visual escolhido é a versão 4.2.

**Andamento (22/12/2026):** prontos o chat no servidor (Tarefa 8), o login com Google no servidor, os dados que as telas precisam (parcelas pagas, desejo que cabe, sair de todos os aparelhos) e a camada das telas sem visual. A revisão independente do backend não achou nada grave; os 5 pontos do chat foram consertados, cada um com teste. As frases do chat ainda não rodaram com a chave real da Groq. O que falta e quem faz: `docs/continuar-s03.md`.

**Código pronto em 22/12/2026 ([PR 56](https://github.com/kalebefx/appFinanceiro/pull/56)):** as telas no visual 4.2 (Entrar com Google, Chat, Seu ano com desejos, Dívidas e Conta), a senha fora do código e o ponta a ponta da S03 (Tarefas 6, 9 e 11). Sem corte no Essencial. **Falta a Tarefa 12**, que é da dupla: servidores no ar, banco de verdade, ensaio de restauração na mão, uso no celular e a tag `v1.0.0`.

**QA final em 22/12/2026:** dois agentes tentaram quebrar o app, um na segurança e outro no uso. O de segurança não entrou sem login e achou o valor da IA sem conferência, a porta aberta em todas as redes e o backup sem conferir a criptografia. O de uso achou o desejo guardado duas vezes, a falta de tela para corrigir salário, conta fixa e dia a dia, e a letra grande quebrando as telas. Tudo isso foi consertado, cada um com teste. O que ficou anotado: `docs/continuar-s03.md`, seção 3.

**Pendências do QA em 23/12/2026:** número de cartão mascarado nos formulários, uma linha de log por pedido e o comando de apagar os dados (#57); rascunho dos formulários e a linha do cadastro excluído no "Linha a linha" (#58); e o log do servidor guardado por 30 dias, com limite de 200 MB. Combinado com Kalebe: o que depende dele fica para o fim da sprint, menos a conferência da Pluggy, em 27/12.

- Login com Google, só com o e-mail do dono (RNF13).
- Chat em fluxo com as ferramentas: lançar, corrigir, apagar com confirmação, buscar, "cabe?" (RF12, RF26, RF29, RF56, RF62), freio de uso e IA pausada.
- Seu ano: os próximos 12 meses, desejos e "Mudar de mês" (RF21–RF25).
- Dívidas saindo da sobra (RF18, RF20).
- Testes de ponta a ponta no Playwright: entrar, lançar pelo formulário, lançar pelo chat, "cabe?" e revisão.
- Teste semanal de restauração ligado e o primeiro ensaio completo na mão.
- Servidor do amigo no ar, com o Meu Pluggy dele.
- **31/12: tag `v1.0.0`.**

**Conferência de 25/12/2026:** tipos, lint, testes, build e ponta a ponta passam na `main`. Faltava um pedaço do Essencial: a revisão do dia não avisava a entrada atrasada (RF06); entrou em 26/12 pelo [PR 60](https://github.com/kalebefx/appFinanceiro/pull/60). O dia a dia da entrega até 31/12 e esse card estão em `docs/superpowers/plans/2026-12-25-fim-da-v01-e-janeiro.md`.

## Depois da V01 (janeiro de 2027)

**Aprovado pelo amigo em 25/12/2026 e por Kalebe em 26/12/2026:** plano em `docs/superpowers/plans/2026-12-25-fim-da-v01-e-janeiro.md`. Se a `v1.0.0` não sair até 31/12, a semana de 04/01 vira a entrega, e as sprints abaixo andam uma semana.

| Sprint | Período | Marco no fim |
| --- | --- | --- |
| S04 | 04/01 → 10/01 | Contas futuras (RF15), conta fixa ativa ou pausada (RF68) e os consertos do uso real · `v1.1.0` |
| S05 | 11/01 → 17/01 | O Guardado e o mês negativo com saída (RF47) · `v1.2.0` |
| S06 | 18/01 → 24/01 | Seu começo, média do dia a dia e conta fixa nova (RF64, RF63, RF67) · `v1.3.0` |
| S07 | 25/01 → 31/01 | Valores a receber, fatura prevista e carnê (RF52–RF54, RF17) · `v1.4.0` |

**Andamento (25/12/2026):** o código da S04 à S07 foi adiantado, a pedido do amigo, em branches empilhadas (de `feat/s04-banco-de-janeiro` a `feat/s07-a-receber`). Em 26/12/2026 entrou tudo na `main` num PR só ([PR 61](https://github.com/kalebefx/appFinanceiro/pull/61)). Tipos, lint, testes, build e ponta a ponta passam. **Falta:**

- a **fatura prevista** (RF17, card 7.3), que espera o teste com cartão de verdade (Tarefa 0 da S02);
- os **consertos do uso real** (card 4.1), que esperam a dupla usando o app;
- conferir com o banco de verdade: nada disso rodou com dado real.

A `v1.0.0` já sai com essas funções. **QA de janeiro em 26/12/2026:** milhares de situações inventadas na conta e mais de 3 mil comandos no servidor, com o Desfazer. Achou um erro, no Guardado (`docs/aprendizados/erros-que-cometemos.md`), já consertado. As datas da tabela viram prazo para testar e consertar cada parte com o uso real. As contas externas (servidor, chaves e banco) ficam para o final, a pedido de Kalebe.

- **Importante:** RF15 (contas futuras), RF17 (fatura prevista), RF47 (mês negativo com saída), RF52–RF54 (valores a receber), RF63 (sugestão do valor pela média), RF64 (Seu começo), RF67 (conta fixa nova), RF68 (conta fixa ativa ou pausada).
- **Se der tempo:** RF19 e RF51 (juros), RF24 (arrastar no PC), RF49 (sugerir o próximo desejo), RF58 ("faltam 27 dias"), RNF02 (animações caprichadas).

## Se atrasar

- O que não ficar pronto numa sprint é dividido e volta ao topo na Review, e o corte é anotado aqui, com a data.
- A ordem de corte segue a "Prioridade da V01": primeiro o "Se der tempo", depois o Importante. Se ainda assim o Essencial não couber até 31/12, o que faltar vira uma S04 (04/01 → 10/01/2027), decidida pelos dois na Review de 27/12.
- Nunca se corta o DoD nem as regras do produto (`docs/processo.md`, bloco 2).

## Riscos do cronograma

| Risco | O que fazemos |
| --- | --- |
| 18 dias para o Essencial, com natal e ano-novo | Só o Essencial; corte combinado; S04 de reserva decidida em 27/12 |
| Oracle sem máquina ARM livre na região ("out of capacity") | Criar a conta e a máquina já no primeiro dia da S01; se não houver, tentar em outro horário ou usar a máquina AMD grátis só para começar |
| Pluggy cortar o acesso em 27/12 | Saber na S02, antes do chat; o manual sempre funciona (`docs/superpowers/specs/2026-12-12-v01-design.md`, riscos) |
| Cartão vir diferente do esperado | Testar com cartão real antes da S02; cadastro manual de cartão e parcelas funciona sem banco |
| Kalebe toca o Orion em paralelo | O cronograma fixa entregas, não horas; o que não couber segue a regra de corte |
| Disponibilidade do amigo nas festas | Combinada na Planning de 14/12; cards por fatia deixam cada um avançar sozinho |
