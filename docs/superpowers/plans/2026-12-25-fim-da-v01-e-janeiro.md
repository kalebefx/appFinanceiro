# Plano · Fim da V01 e as sprints de janeiro

> **Para quem executa:** cada card de código é uma branch e um PR, seguindo a skill `.claude/skills/appfinanceiro-dev`, com os testes escritos antes (superpowers:test-driven-development). Os passos usam caixas (`- [ ]`) para acompanhar.

**Status:** escrito em 25/12/2026, a pedido do amigo, que aprovou no mesmo dia ao mandar executar. **Kalebe aprovou em 26/12/2026**, junto com a entrada do código da S04 à S07 na `main` ([PR 61](https://github.com/kalebefx/appFinanceiro/pull/61)).

**Meta:** pôr a `v1.0.0` no ar até 31/12 com o que falta do Essencial, e entregar o Importante em quatro sprints de janeiro, cada uma com uma versão que os dois usam.

**Nível de detalhe:** o fim da S03 e a S04 estão prontos para virar card. A S05, a S06 e a S07 estão no nível de escopo; o plano detalhado de cada uma é escrito no começo dela, como decidido na etapa 16.

**Spec:** `docs/requisitos.md` ("Prioridade da V01"), `docs/regras-de-negocio.md`, `docs/diagramas/modelo-de-dados.md` e `docs/api.md`.

## Onde estamos (conferido em 25/12/2026, `main` em `c867e83`)

- Tipos, lint, formatação e build passam. Testes: 153 no `core`, 945 no servidor (1 pulado), 250 na tela e 13 de 13 no ponta a ponta.
- O código da S01, da S02 e da S03 está na `main`. Nenhuma tag existe ainda.
- **Nenhum servidor recebe a publicação:** o "Publicar" termina verde no GitHub, mas pula o envio, porque faltam os *Secrets*.
- **Falta um pedaço do Essencial:** o RF06 pede que a revisão do dia avise a entrada atrasada. A tela do mês mostra "atrasado", e a tabela aceita a pergunta `entrada_atrasada`, mas nada no servidor a cria nem sabe responder. É o card 1.
- Ainda não rodaram de verdade: o banco, o login com Google, o chat com a Groq, a notificação e o backup no Drive.

## Visão geral

| Sprint | Período | O que a pessoa ganha | Versão |
| --- | --- | --- | --- |
| S03 (fim) | 25/12 → 31/12 | A V01 no celular dos dois, com o banco de verdade | `v0.3.0` (ensaio) e `v1.0.0` |
| S04 | 04/01 → 10/01 | IPVA e matrícula na conta; pausar a academia; o que o uso real mostrar | `v1.1.0` |
| S05 | 11/01 → 17/01 | O Guardado: "Cabe usando R$ X do Guardado" e saída para o mês negativo | `v1.2.0` |
| S06 | 18/01 → 24/01 | O app aprende com o histórico do banco e sugere os cadastros | `v1.3.0` |
| S07 | 25/01 → 31/01 | Quem te deve, a fatura prevista e o carnê | `v1.4.0` |

De 01/01 a 03/01 não há card: os dois só usam o app e anotam o que incomodar.

**Por que nesta ordem:**

1. **Contas futuras primeiro.** IPVA, IPTU e matrícula caem de janeiro a março. Em fevereiro a função já teria perdido boa parte da utilidade.
2. **Guardado antes do histórico.** Ele muda a resposta do "cabe?", que é o centro do produto. O valor inicial já pode ser sugerido pelo saldo das contas, sem ler o histórico.
3. **O histórico depois.** Ler até 12 meses do banco é a parte com mais incerteza, e fica melhor depois de semanas com dados reais.
4. **A receber, fatura e carnê por último.** Nenhum deles deixa a conta de hoje otimista demais: o que falta aparece como menos dinheiro, não como mais.

## Fim da S03 · 25/12 → 31/12

### O que cada um faz

| Dia | Kalebe | Amigo | Os dois |
| --- | --- | --- | --- |
| Até 26/12 | Conta e máquina na Oracle; acesso no Google; chave da Groq | Conta e máquina na Oracle; acesso no Google; chave da Groq | Anotar os 4 limites da Groq (Tarefa 0 da S03) |
| 27/12 (domingo) | Conferir se a Pluggy segue depois do trial | Ler e responder as decisões pendentes, abaixo | Review: aprovar este plano e decidir se há corte |
| 28/12 | Servidor no ar, backup, UptimeRobot e banco ligado (Tarefa 13 da S02) | Servidor preparado até o passo 5 do `infra/LEIA-ME.md` | |
| 29/12 | Conferir os pontos "a confirmar" (`docs/continuar-s02.md`) e as frases do chat com a Groq | Ligar a publicação por tag e o próprio Meu Pluggy | Tag `v0.3.0`: o primeiro envio ao servidor do amigo |
| 30/12 | Ensaio de restauração numa máquina limpa | Uso no celular, no claro e no escuro | Consertar o que aparecer |
| 31/12 | | | Review com o DoD e tag `v1.0.0` |

**A `v0.3.0` existe por um motivo prático:** o servidor do amigo só recebe versão por tag. Sem uma tag de ensaio, a `v1.0.0` seria também a primeira publicação dele, no último dia.

**A conta da Oracle é o primeiro passo dos dois.** A região pode estar sem máquina livre, e isso não se resolve no dia 30.

### Card 1 · A revisão avisa a entrada atrasada (RF06, RN05)

É código e não depende de servidor: dá para fazer já.

**Arquivos:** criar `apps/server/src/banco/esteira/atrasadas.ts`; mudar `banco/esteira/buscar.ts`, `comandos/perguntas.ts`, `comandos/baixas.ts` e `comandos/entradas.ts`; testes em `apps/server/test/atrasadas.test.ts`; documentos `docs/regras-de-negocio.md` (RN05) e `docs/api.md` (bloco 6).

**Interface:** `perguntarEntradasAtrasadas(db: Banco, hoje: Data, execucaoId: number): void`, chamada por `buscar.ts` depois de todas as contas e das baixas automáticas, na mesma transação.

**Comportamento proposto:**

- Pergunta: "Salário, de R$ 3.000, era esperado até 05/01 e não apareceu." com [Já recebi] [Ainda vem] [Não vai vir]. Chave `entrada_atrasada:{entrada_id}:{mes}`.
- "Já recebi" dá baixa com o valor previsto, na data de hoje, que a pessoa pode corrigir. "Ainda vem" pergunta de novo 5 dias depois. "Não vai vir" grava a exceção do mês. Os três têm Desfazer.
- Vale só para entrada certa, no mês de hoje, depois do fim da janela ou da data nova. Só pergunta quando a busca deu certo: com o banco fora, "não apareceu" seria falso.

**Testes (o nome cita a RN):**

- [ ] `RN05 salário não caiu até o dia 5: a busca do dia 6 pergunta, e a busca do dia 7 não repete`
- [ ] `RN05 entrada incerta, com data nova no futuro ou marcada "não vai vir" não gera pergunta`
- [ ] `RN05 a entrada continua contando enquanto a pergunta está aberta`: livre do mês igual antes e depois
- [ ] `RN05 "Não vai vir" tira da conta, e o Desfazer volta a entrada e a pergunta`
- [ ] `RN05 "Ainda vem" some da revisão e volta 5 dias depois`
- [ ] `RN05 o depósito chega com a pergunta aberta: a baixa automática fecha a pergunta`
- [ ] `RN05 entrada cadastrada depois do fim da janela não gera pergunta naquele mês`
- [ ] `RN27 às 22h de São Paulo, a pergunta marcada para amanhã ainda não conta na notificação`. Hoje `paraConferir` (`rotinas/notificacao.ts`) compara com o dia em UTC, e a revisão, com o de São Paulo; nada usa esse adiamento ainda, mas este card passa a usar.
- [ ] Ponta a ponta: responder "Não vai vir" na revisão e ver a sobra mudar.

### Regra de corte

- **O card 1 não coube:** a V01 sai sem ele, com o corte anotado no cronograma. A tela do mês já mostra "atrasado".
- **Um dos servidores ou o banco de verdade não ficou pronto até 30/12:** a `v1.0.0` espera. A semana de 04/01 vira a entrega, como o cronograma já previa, e janeiro anda uma semana.
- **A Pluggy parou em 27/12:** a V01 sai no manual (RNF08). A S06 depende do banco e sai da fila até haver outra saída.

## S04 · 04/01 → 10/01 · Contas futuras e contas fixas de verdade · `v1.1.0`

**Meta:** o ano mostra o IPVA antes de ele chegar, a conta pausada para de pesar, e o que o uso real quebrou está consertado.

**Folga reservada:** metade da semana de um dos dois fica livre para o que aparecer com dados reais. Número errado passa na frente de tudo (`docs/processo.md`, bloco 2).

| Card | O que é | Depende de |
| --- | --- | --- |
| 4.1 | Consertos do uso real | — |
| 4.2 | Banco de dados de janeiro | — |
| 4.3 | Contas futuras no `core` e no servidor (RF15, RN12) | 4.2 |
| 4.4 | Tela das contas futuras | 4.3 |
| 4.5 | Pausar e reativar conta fixa (RF68, RN24) | — |
| 4.6 | A revisão pergunta da conta que sumiu ou voltou (RF68, RN24) | 4.5 e card 1 |

**Corte, se atrasar:** primeiro o 4.6; depois o 4.5. O 4.3 e o 4.4 ficam.

### Card 4.2 · Banco de dados de janeiro

- [ ] Migração `0005_janeiro` com `conta_futura`, `valor_a_receber`, `reserva_guardado` e `guardado_inicial`, como em `docs/diagramas/modelo-de-dados.md`, e as colunas `conta_futura_id` e `valor_a_receber_id` no `lancamento`, dentro das travas de uma ligação e de sentido.
- [ ] Teste: um banco da `v1.0.0` com dados passa sem perder linha, e o livre de cada mês é igual antes e depois.
- [ ] O `INSERT ... SELECT` gerado é conferido à mão, como na `0003`.

*Por que as quatro tabelas de uma vez:* mudar as travas do `lancamento` obriga a reconstruir a tabela inteira. A partir de janeiro ela tem dados reais; melhor fazer isso uma vez só.

### Card 4.3 · Contas futuras (RF15, RN12)

- `core`: `ContaFuturaSobra { id, descricao, valor_centavos, vencimento }` nos dados da sobra, somada em `futuras_centavos`, que hoje é sempre 0. Linha nova `conta_futura` no detalhe do mês.
- Servidor: cadastro `contas-futuras` no padrão dos outros, e `conta_futura` no `POST /baixas`. A baixa conta no mês em que o dinheiro saiu, não no do vencimento.
- Chat: a ferramenta `cadastrar` aceita conta futura, com a mesma conferência do valor dito pela pessoa.

**Testes:**

- [ ] `RN12 IPVA de R$ 900 em março pesa em março desde já`
- [ ] `RN12 pago em março por R$ 870 conta R$ 870`
- [ ] `RN12 pago adiantado em janeiro conta em janeiro e sai de março`
- [ ] `RN12 venceu, não foi pago e o mês virou: conta no mês atual como atrasado` (decisão 4)
- [ ] `RN13 o "cabe?" de março enxerga o IPVA`
- [ ] `RN21 pago à mão e depois vindo do banco: um gasto só, ligado à conta futura`

### Card 4.4 · Tela das contas futuras

- [ ] "Conta futura" no Novo, com nome, valor e vencimento; a linha no mês e no Seu ano abre para corrigir, pagar e excluir, com Desfazer e rascunho.
- [ ] Ponta a ponta: cadastrar o IPVA de março, ver março cair no Seu ano e marcar como pago.

### Card 4.5 · Pausar e reativar (RF68, RN24)

- `POST /contas-fixas/{id}/pausar` e `/reativar`, já descritas em `docs/api.md`, com `{ desde_mes }`. O `core` já respeita o status (`fixaAtiva`).
- A tabela aceita uma linha por conta e mês: pausar no mês em que a conta nasceu ou foi reativada troca a linha daquele mês, não cria outra.
- Botões "Pausar" e "Reativar" na folha da conta fixa.

**Testes:**

- [ ] `RN24 pausada em março: sai de março em diante, e fevereiro não muda`
- [ ] `RN24 pausar no mesmo mês em que foi criada funciona, e o Desfazer volta`
- [ ] `RN24 pausada com o mês já pago: o pago continua contando`
- [ ] `RN24 pausar duas vezes dá CONFLITO`

### Card 4.6 · A conta que sumiu ou voltou (RF68, RN24)

- 5 dias depois do vencimento, com busca boa e sem baixa: "A academia, de R$ 90, vencia dia 8 e não apareceu." [Pausei] [Paguei por fora] [Ainda vou pagar].
- Pagamento de uma conta pausada: [Reativar] [Foi só este mês].
- Usa o adiamento e o fechamento automático de pergunta do card 1.

**Testes:**

- [ ] `RN24 "Pausei" tira deste mês em diante`
- [ ] `RN24 "Paguei por fora" dá baixa com o valor previsto`
- [ ] `RN24 "Ainda vou pagar" volta 5 dias depois`
- [ ] `RN24 "Foi só este mês" conta o gasto, e a conta segue pausada`
- [ ] `RN24 pagamento atrasado de março em conta pausada pergunta se é o de março`
- [ ] `RN24 com o banco fora do ar, não pergunta`

**Fim da sprint:** Review em 10/01, com a primeira retrospectiva da dupla (4 semanas desde 14/12) e a tag `v1.1.0`.

## S05 · 11/01 → 17/01 · O Guardado · `v1.2.0`

**Meta:** quem tem dinheiro guardado não ouve "não cabe" à toa, e o mês negativo mostra uma saída.

| Card | O que é | Regras |
| --- | --- | --- |
| 5.1 | `core`: `guardado(dados, mes)`, calculado na hora, nunca gravado | RN17, RN18 |
| 5.2 | `core`: resposta `cabe_com_guardado`, com quanto falta | RN16, RN14 |
| 5.3 | Servidor: `GET /guardado`, `PUT /guardado-inicial`, `POST` e `DELETE /reservas`; o valor inicial sugerido pelo saldo das contas | RN17, RN18 |
| 5.4 | Tela e chat: "Cabe usando R$ 200 do Guardado", com a confirmação da pessoa | RF47, RN16 |
| 5.5 | Mês negativo com saída em um toque: mover um desejo ou usar o Guardado | RF47 |

**O que olhar com cuidado:**

- A reserva e o resultado do mês fechado não podem sair os dois do Guardado (RN18): previsto −R$ 200, reservado R$ 200, fechou em −R$ 150 → o Guardado cai R$ 150.
- Corrigir um lançamento de um mês fechado muda o Guardado sozinho (RN17).
- O mês de início não pode contar de novo o que já está no saldo inicial.
- Guardado zero ou negativo responde só "Não cabe" (RN16).

**Pronto quando:** os exemplos da RN16 à RN18 têm teste, e chat e tela dão a mesma resposta. Se atrasar, corta-se o 5.5.

## S06 · 18/01 → 24/01 · O app aprende com o histórico · `v1.3.0`

**Meta:** ligar o banco já sugere salário, contas fixas e o valor do dia a dia, e a pessoa só confirma.

| Card | O que é | Regras |
| --- | --- | --- |
| 6.1 | Ler até 12 meses do banco só para aprender, sem criar lançamento | RF45 |
| 6.2 | `core`: achar pagamentos que se repetem (mesmo documento ou nome, até 10% no valor e 3 dias na data) | RN25 |
| 6.3 | A revisão pergunta "É conta fixa?", uma vez só | RF67, RN25 |
| 6.4 | Média do dia a dia dos últimos 3 meses, com aviso quando o valor ficou longe do real | RF63, RN04 |
| 6.5 | Seu começo: `GET /comeco/sugestoes` e `POST /comeco/confirmar`, com um Desfazer só, e a tela | RF64 |

**O que olhar com cuidado:**

- Transferência entre contas próprias e pagamento de fatura ficam fora da média (RN10, RN19).
- Mercado toda semana não é conta fixa (RN25).
- O histórico não vai para a IA nem para o log.
- Quem já cadastrou o salário não recebe a mesma sugestão de novo.

**Antes de começar:** com o banco ligado, conferir quantos meses o Meu Pluggy entrega de verdade. Se vierem menos de 3, a média usa o que houver e a tela diz de quantos meses ela é. Se atrasar, corta-se a tela do 6.5; as perguntas da revisão já ajudam.

## S07 · 25/01 → 31/01 · A receber, fatura e carnê · `v1.4.0`

**Meta:** fechar o Importante.

| Card | O que é | Regras |
| --- | --- | --- |
| 7.1 | Valores a receber na sobra e no servidor | RF52, RF53, RN07 |
| 7.2 | Pix da pessoa reconhecido na revisão, e a tela | RF54, RN07 |
| 7.3 | Fatura prevista por cartão e mês: `GET /cartoes/{id}/faturas` e a tela | RF17, RN08, RN10 |
| 7.4 | Baixa da parcela do carnê, com `compra_parcelada` no `POST /baixas`; o desejo parcelado passa a aceitar carnê | RN09 |

**O que olhar com cuidado:**

- O João paga R$ 150 de R$ 200: contam os R$ 150, e os R$ 50 seguem a receber (RN07).
- Com a baixa do carnê, o Pix da parcela deixa de pesar duas vezes.
- A fatura prevista depende de ter testado com um cartão com uso (Tarefa 0 da S02). Sem esse teste, o 7.3 espera.

## Depois de janeiro (sem data)

Escolhido na Review de 31/01, pelo que fizer falta no uso:

- a retrospectiva do mês (RF31), a primeira candidata a voltar;
- restaurar a cópia pelo app e exportar em planilha (RF40);
- juros (RF19, RF51), arrastar o desejo no PC (RF24), sugerir o próximo desejo (RF49), "faltam 27 dias" (RF58) e animações (RNF02).

## Decisões que este plano pede

1. **A ordem de janeiro:** contas futuras e contas fixas, Guardado, histórico, a receber.
2. **O aviso da entrada atrasada entra antes da `v1.0.0`,** com as três respostas do card 1.
   *Por quê:* o RF06 é Essencial, e o card é pequeno.
3. **Uma tag de ensaio, `v0.3.0`, em 29/12.** Sem os dois servidores no ar, a `v1.0.0` espera.
4. **Conta futura vencida e não paga passa a pesar no mês atual, como "atrasado", até ser paga ou excluída.** A RN12 não diz o que acontece.
   *Por quê:* pela regra dos meses fechados, ela sumiria da conta sozinha, e o app falharia calado.
5. **As tabelas de janeiro entram numa migração só.**
6. **Valor a receber "conta como certo" que não vem:** a pessoa tira a marca "conta como certo". Não entra um "não vai vir" próprio (ponto 8 do modelo de dados).
   *Por quê:* resolve com o que já existe.

### O que já esperava um "sim" do amigo

- As etapas 13 (`docs/processo.md`) e 14 (`docs/cronograma.md`).
- As 8 decisões do plano da S02.
- O login só com Google, sem senha.
- As escolhas da S03 em `docs/alinhamento.md`: 5 das telas, 5 do QA e o rascunho dos formulários.

Kalebe também precisa confirmar as escolhas da S03. A paleta, o logo e o nome seguem abertos e não travam nenhuma sprint.
