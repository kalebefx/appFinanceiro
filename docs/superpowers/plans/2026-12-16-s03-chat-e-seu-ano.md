# Plano da S03 · Chat, Seu ano e entrega

> **Para quem executa:** use superpowers:executing-plans, tarefa por tarefa, seguindo a skill `.claude/skills/appfinanceiro-dev`. Cada tarefa é um card do Trello, uma branch e um PR. Os passos usam caixas (`- [ ]`) para acompanhar.

**Status:** escrito em 16/12/2026, antes do Planning de 28/12, a pedido do amigo. O amigo aprovou no mesmo dia, com as 8 decisões, e Kalebe em 18/12/2026, ao mandar começar o backend. É o plano em vigor.

**Meta (28/12 → 31/12):** conversar com a IA para lançar e perguntar "cabe?", planejar os 12 meses com desejos e dívidas, e os dois usando. Tag `v1.0.0` em 31/12. O código da S02 ficou pronto antes, então dá para começar a S03 já.

**Arquitetura:** o "cabe?" não é uma conta nova: é a mesma sobra do `packages/core`, calculada com e sem a compra. Desejos e dívidas entram nessa função como mais duas linhas do mês. O chat é uma casca em volta dos comandos que já existem: a IA escolhe a ferramenta e os dados, o comando valida e grava com `quem = ia`, e o número sai num cartão montado pelo código. O teste de restauração é mais uma rotina do agendador.

**Stack:** a da S02, sem biblioteca nova. No servidor, `streamText` e `tool` do `ai` 7.1 e `streamSSE` do `hono/streaming`. Nos testes, `MockLanguageModelV4` de `ai/test`.

**Spec:** `docs/superpowers/specs/2026-12-12-v01-design.md` (seções 5.2, 5.4, 5.6 e 5.7), com:
- `docs/regras-de-negocio.md` (RN02, RN04, RN08, RN10, RN11, RN13–RN15, RN21, RN26, RN28);
- `docs/diagramas/modelo-de-dados.md` (`divida`, `desejo`, `mensagem` e as ligações);
- `docs/api.md` (blocos 3, 4, 5, 7 e 8);
- `docs/agente.md` (itens 1 a 12);
- `docs/seguranca-e-operacao.md` (blocos 2, 4 e 5);
- `prototipo/index.html` (abas Chat e Seu ano).

## Restrições globais

As da S01 e da S02 continuam valendo. A S03 acrescenta:

- **O número vem do código.** Valor que responde a pessoa sai num `cartao`, montado com o resultado do `packages/core` ou do comando. O texto da IA não repete o número.
- **A IA só age pelas ferramentas da Tarefa 8.** Nenhuma apaga, paga, move dinheiro, troca senha, restaura cópia, mexe no banco ligado ou lê configuração e chaves.
- **Apagar pelo chat é sempre o toque da pessoa** (RNF05, RN28).
- **Freio:** 10 mensagens por minuto, 2.000 caracteres por mensagem e 5 chamadas de ferramenta por resposta. Bater o freio mostra "IA pausada", e o formulário segue funcionando.
- **Texto do banco vai embalado** (`embalar`, `mascararDocumento` e o JSON com `<`, `>` e `&` escapados), também no resumo e no resultado da busca do chat.
- **O log nunca tem** mensagem do chat, descrição nem valor. O erro da IA vai para o log só com o tipo e o código HTTP.
- **Migração que funciona com a versão anterior:** só tabelas novas e colunas que aceitam vazio. As tabelas reconstruídas para trocar o `CHECK` mantêm todas as linhas, e o teste prova.
- **Sem conexão, o app só lê** (design, seção 5.7): chat, desejos e dívidas ficam sem o botão de mudar.
- **Voz:** resposta primeiro, curta, sem exclamação, sem julgar o gasto. Exemplo: "Cabe. A sobra de janeiro vai de R$ 420 para R$ 320."

## Foco da revisão

Casos que as RN não escrevem, mas que vão aparecer no uso. Cada um tem teste na tarefa dona do código.

1. **A pessoa marca o desejo como comprado, e a compra chega do banco depois.** O lançamento à mão é juntado no do banco (RN21), e a ligação com o desejo passa junto. Sem isso, a TV cai no dia a dia. O mesmo vale para a parcela da dívida. Teste na Tarefa 5.
2. **A resposta do chat cai no meio** (celular sem sinal) depois de a ferramenta já ter lançado. O servidor termina e guarda a resposta; mandar de novo com a mesma chave não lança em dobro. Teste na Tarefa 8.
3. **Um desejo ficou num mês que já passou, sem compra.** Ele não some nem pesa escondido: sai da conta e aparece em Seu ano com "o mês passou", pedindo outro mês. Testes nas Tarefas 3 e 6.
4. **Duas coisas na mesma frase** ("30 no mercado e 10 no ônibus"). As duas são lançadas, cada uma com o seu Desfazer. O modelo padrão não faz chamadas de ferramenta em paralelo, então o `lancar` aceita uma lista. Teste na Tarefa 8.
5. **O limite da Groq acaba no meio da conversa** (erro 429). A pessoa vê "IA pausada" com o atalho do formulário, e o que já foi lançado continua lançado e com Desfazer. Teste na Tarefa 8.

## Mapa das tarefas e dos cards

| Tarefa | Card do Trello | Depende de | Quem |
| --- | --- | --- | --- |
| 0 | Conferir os limites da Groq | — | a dupla, guiada |
| 1 | `core`: o estorno no cartão | — | código |
| 2 | Banco de dados da S03 | — | código |
| 3 | `core`: dívidas e desejos na sobra | 1 e 2 | código |
| 4 | `core`: "cabe?" e "onde cabe" | 3 | código |
| 5 | Dívidas, desejos e "cabe?" no servidor | 4 | código |
| 6 | Tela Seu ano, desejos e dívidas | 5 | código |
| 7 | Busca, somas e uso da IA | 1 e 2 | código |
| 8 | Chat no servidor (vira 2 PRs) | 0, 5 e 7 | código |
| 9 | Tela do Chat | 8 | código |
| 10 | Teste semanal de restauração | 2 | código |
| 11 | Ponta a ponta da V01 | 6 e 9 | código |
| 12 | Servidor do amigo, ensaio e `v1.0.0` | 10 e 11 | a dupla, guiada |

Depois da Tarefa 5, dá para andar em duas trilhas, uma para cada um da dupla:
- **Seu ano:** 6 e 10;
- **Chat:** 7, 8 e 9.

Os cards são criados ou divididos no Trello só com pedido.

## Estrutura de arquivos

```
packages/core/src/
  sobra/estorno.ts          ehEstorno (RN08)
  sobra/fatura.ts           comprasDaFatura desconta o estorno (RN10)
  sobra/tipos.ts            + DividaSobra, DesejoSobra e as ligações do LancamentoSobra
  sobra/parcelas.ts         + dividasPrevistas, desejosDoMes
  sobra/calcular.ts         estorno, dívidas e desejos no mês
  cabe.ts                   cabe, ondeCabe (RN13, RN14, RN15)
apps/server/src/
  db/schema.ts, drizzle/0003_chat_e_desejos.sql
  comandos/dividas.ts, comandos/desejos.ts         cadastro, comprar, desistir
  comandos/baixas.ts (muda: divida), comandos/cartoes.ts, comandos/lancamentos.ts (mudam)
  consultas/lancamentos.ts  buscarLancamentos, somarLancamentos
  ia/uso.ts                 pedidosHoje, somarUso, situacaoDaIa (os dois primeiros saem do revisao/ia-lote.ts)
  ia/embalar.ts             embalar, mascararDocumento e o bloco de dados escapado (saem da revisão)
  chat/conversa.ts          responderMensagem: guarda, chama o modelo, emite os eventos
  chat/ferramentas.ts       as ferramentas, cada uma chamando um comando ou uma consulta
  chat/resumo.ts            o resumo dos dados que vai em cada mensagem
  chat/instrucoes.ts        o texto fixo que diz como a IA se comporta
  chat/freio.ts             mensagens por minuto
  rotinas/restauracao.ts    testarRestauracao
  rotas/cabe.ts, rotas/desejos.ts, rotas/mensagens.ts, rotas/uso-ia.ts
  rotas/estado.ts, rotas/lancamentos.ts, app.ts, env.ts, iniciar.ts (mudam)
apps/server/test/
  migracao-0003.test.ts, desejos.test.ts, dividas.test.ts, cabe.test.ts, consultas.test.ts,
  chat.test.ts, restauracao.test.ts
apps/web/src/
  telas/Ano.tsx             as 12 barras, o mês escolhido e os desejos (o conteúdo do mês vem do Mes.tsx)
  telas/Desejo.tsx          folhas: novo, detalhe, mudar de mês, comprei
  telas/Dividas.tsx         em Mais
  telas/Chat.tsx            a conversa, em volta do Revisao.tsx
  componentes/CartaoDoChat.tsx
  fluxo.ts                  lê o SSE do POST /mensagens
apps/web/e2e/s03.spec.ts, apps/server/test/e2e/modelo-falso.ts
```

---

### Tarefa 0: Conferir os limites da Groq (a dupla, antes da Tarefa 8)

Não tem código. Os documentos dizem "cerca de 1.000 pedidos por dia". A página de limites da Groq, lida em 16/12/2026 (https://console.groq.com/docs/rate-limits), mostra bem menos para o `openai/gpt-oss-120b`: 10 pedidos por minuto, 100 por dia, 8 mil tokens por minuto e 200 mil por dia. Não deu para confirmar de qual plano é a tabela lida, e a página avisa que o número exato é o da conta de cada um.

- [ ] Cada um abre a própria página de limites (https://console.groq.com/settings/limits) e anota os 4 números do modelo padrão.
- [ ] Escrever os números em `docs/agente.md` (itens 9 e 11) e corrigir o "cerca de 1.000" no design doc e em `docs/seguranca-e-operacao.md`, com a data.
- [ ] Conferir que o "Zero Data Retention" está ligado.
- **Pronto quando:** os 4 números estão no `docs/agente.md`. Se o limite for mesmo de 100 por dia, a dupla decide entre seguir assim (até 100 mensagens por dia, menos as que buscam e a revisão) e trocar o modelo pelo `GROQ_MODELO`.

### Tarefa 1: `core` · o estorno no cartão (RN08, RN10)

A RN08 (16/12/2026) diz que o estorno reduz o que sai no mês da fatura. Hoje ele conta como entrada certa, o que aumenta a folga, e a fatura paga em cima dele sai errada: R$ 800 registrados, R$ 100 de estorno e R$ 950 pagos dão R$ 850 de saída, e o certo é R$ 950.

**Arquivos:**
- Criar: `packages/core/src/sobra/estorno.ts`.
- Mudar: `packages/core/src/sobra/calcular.ts`, `packages/core/src/sobra/fatura.ts`, `apps/web/src/telas/Mes.tsx` (o texto do dia a dia quando o estorno passa do gasto).
- Teste: `packages/core/src/sobra/calcular.test.ts`, `apps/server/test/esteira-cartao.test.ts`, `apps/web/src/telas/Mes.test.tsx`.

**Interfaces:**
- Produz:

```ts
/** RN08: crédito no cartão, sem ligação com uma entrada. Lançamento interpretado, `entra`, com `cartao_id`. */
export function ehEstorno(l: LancamentoSobra): boolean
```

- `calcularMeses`: o estorno sai de `entradas_certas_centavos` e é descontado do gasto sem ligação do mês de caixa dele, antes do `diaADia`. O gasto do mês pode ficar negativo (estorno de uma compra de outro mês).
- `comprasDaFatura`: compras − estornos do cartão naquele mês, no mínimo zero.

- [ ] **Passo 1: Escrever os testes que falham:**

```ts
test('RN08 o estorno reduz o gasto do mês da fatura e não conta como entrada', () => {
  // mês fechado: compras de 80000, estorno de 10000, fatura paga 70000
  expect(mes).toMatchObject({ entradas_certas_centavos: 0, dia_a_dia_centavos: 70000, livre_centavos: -70000 })
})
test('RN10 fatura com estorno: a parte sem registro é o pago menos as compras já descontadas', () => {
  // compras de 80000, estorno de 10000, pago 95000
  expect(mes.livre_centavos).toBe(-95000)
  expect(linha('fatura_sem_registro').real_centavos).toBe(25000)
})
test('RN13 o estorno não aumenta a folga', ...)                       // entrada 300000 + estorno 100000 → folga 15000
test('RN08 estorno de uma compra parcelada: a parcela continua, e o estorno desconta no mês dele', ...)
test('RN08 estorno maior que as compras do mês: o gasto fica negativo e comprasDaFatura para em 0', ...)
test('um crédito no cartão ligado a uma entrada continua entrada', ...)
```

- [ ] **Passo 2:** `pnpm --filter @appfinanceiro/core test` → falha.
- [ ] **Passo 3:** implementar. Na tela, com o gasto negativo, o detalhe do dia a dia diz "R$ 100 voltaram em estorno".
- [ ] **Passo 4:** rodar os três pacotes, um por vez → passa. Anotar a falha em `docs/aprendizados/erros-que-cometemos.md`.
- [ ] **Passo 5: Commit:** `fix(core): estorno no cartão desconta da fatura e não conta como entrada (RN08, RN10)`

### Tarefa 2: Banco de dados da S03

**Arquivos:**
- Mudar: `apps/server/src/db/schema.ts`, `apps/server/src/comandos/executar.ts` (a lista `TABELAS`), `apps/server/src/rotinas/agendador.ts` (o texto de `PARADA_NO_MEIO` da rotina nova).
- Criar: `apps/server/drizzle/0003_chat_e_desejos.sql`, gerada com `drizzle-kit generate --name chat_e_desejos`.
- Teste: `apps/server/src/db/abrir.test.ts`, `apps/server/test/migracao-0003.test.ts`.

**Interfaces:**
- Produz as tabelas do modelo de dados:
  - `divida`: `pessoa`, `descricao`, `motivo`, `total_centavos`, `numero_parcelas` (≥ 1), `valor_parcela_centavos`, `primeira_parcela_centavos`, `primeiro_mes`, `juros_mes_centesimos`, `excluido_em`;
  - `desejo`: `descricao`, `numero_parcelas` (≥ 1, padrão 1), `valor_parcela_centavos`, `primeira_parcela_centavos`, `mes`, `situacao` (`planejado`, `comprado`, `desistiu`), `situacao_em`, `excluido_em`, com as travas `(situacao = 'planejado') = (situacao_em IS NULL)` e, à vista, primeira parcela = parcela;
  - `mensagem`: `papel` (`pessoa`, `ia`), `texto`, `resultado_json` e `chave` (única, só na da pessoa; decisão 5).
- `lancamento` ganha `divida_id` e `desejo_id`, que entram na trava de uma ligação, na de sentido (`sai`) e na de `ligacao_definida_por`. O `numero_parcela` passa a valer para `compra_parcelada_id` ou `divida_id`.
- `compra_parcelada` ganha `desejo_id`, único.
- `operacao.mensagem_id` ganha a chave estrangeira.
- `ROTINAS` ganha `'restauracao'`.
- `TABELAS` ganha `divida` e `desejo`. A `mensagem` é do próprio sistema, como a `execucao`, e fica de fora.

- [ ] **Passo 1: Escrever os testes que falham:**

```ts
test('um banco da S02 com dados passa pela 0003 sem perder nada', ...)   // contagem por tabela e foreign_key_check vazio
test('os índices e as travas das tabelas reconstruídas continuam lá', ...)
test('o lançamento aceita uma ligação só: desejo e conta fixa juntos são recusados', ...)
test('parcela de dívida sem número é recusada', ...)
test('desejo à vista com a primeira parcela diferente da parcela é recusado', ...)
test('desejo comprado sem a data da situação é recusado', ...)
test('a execução aceita a rotina restauracao', ...)
```

- [ ] **Passo 2:** `pnpm --filter @appfinanceiro/server test abrir migracao-0003` → falha.
- [ ] **Passo 3:** implementar. A `lancamento`, a `execucao` e a `operacao` são reconstruídas; conferir no SQL gerado se a cópia das linhas lista todas as colunas.
- [ ] **Passo 4:** rodar → passa. Atualizar o `docs/diagramas/modelo-de-dados.md` (a `chave` da `mensagem`, a rotina nova e o que entrou na S03).
- [ ] **Passo 5: Commit:** `feat(server): tabelas de desejos, dívidas e mensagens`

### Tarefa 3: `core` · dívidas e desejos na sobra (RN02, RN04, RN11, RN14)

**Arquivos:**
- Mudar: `packages/core/src/sobra/tipos.ts`, `parcelas.ts`, `calcular.ts`, `index.ts`; `apps/server/src/sobra/carregar.ts`.
- Teste: `packages/core/src/sobra/calcular.test.ts`, `apps/server/test/meses.test.ts`.

**Interfaces:**
- Produz:

```ts
export interface DividaSobra { id: number; descricao: string; numero_parcelas: number;
  valor_parcela_centavos: Centavos; primeira_parcela_centavos: Centavos; primeiro_mes: Mes }
/** Só os desejos ainda planejados: o comprado já é lançamento ou compra parcelada. */
export interface DesejoSobra { id: number; descricao: string; numero_parcelas: number;
  valor_parcela_centavos: Centavos; primeira_parcela_centavos: Centavos; mes: Mes }
// DadosSobra ganha `dividas: DividaSobra[]` e `desejos: DesejoSobra[]`
// LancamentoSobra ganha `divida_id: number | null` e `desejo_id: number | null`
// LinhaMes.tipo ganha 'divida' e 'desejo'
export function dividasPrevistas(dados: DadosSobra, mes: Mes): { divida: DividaSobra; parcela: Parcela }[]
export function desejosDoMes(dados: DadosSobra, mes: Mes): { desejo: DesejoSobra; parcela: Parcela }[]
```

- **Dívida** entra em `parcelas_centavos` (a RN02 não tem um campo só dela), com linha própria. Segue as mesmas regras da parcela: paga conta o real, no mês de caixa; em mês fechado, só conta a que foi paga.
- **Desejo planejado** entra em `desejos_centavos`, uma parcela por mês a partir do `mes`. Se o `mes` é anterior ao de hoje, não entra em mês nenhum (decisão 3).
- **Desejo comprado à vista** (lançamento com `desejo_id`) conta o valor real em `desejos_centavos`, no mês de caixa, e nunca no dia a dia (RN04). Comprado no cartão, entra nas compras da fatura.
- `semLigacao` passa a olhar `desejo_id` e `divida_id`, e a conferência de inteiro seguro passa a olhar todos os totais do mês.

- [ ] **Passo 1: Escrever os testes que falham:**

```ts
test('RN02 o exemplo inteiro: 3000 − 1200 − 300 − 1000 − desejo de 200 = 300', ...)
test('RN11 dívida de R$ 1.000 em 4x pesa R$ 250 por mês e acaba no 4º', ...)
test('RN11 a parcela paga conta o real no mês de caixa, e a prevista some', ...)
test('RN04 desejo comprado à vista não entra no dia a dia', ...)
test('RF23 desejo em 3x pesa nos três meses', ...)
test('RN14 o desejo que deixa o mês negativo passa o buraco adiante', ...)
test('desejo planejado num mês que já passou não pesa em mês nenhum', ...)          // foco da revisão 3
test('RN10 desejo comprado no cartão conta nas compras da fatura', ...)
test('a soma que passa do inteiro seguro por causa de desejos dá erro, e não número errado', ...)
```

- [ ] **Passo 2:** rodar → falha.
- [ ] **Passo 3:** implementar. O `carregarDadosSobra` lê as dívidas e os desejos `planejado` sem `excluido_em`.
- [ ] **Passo 4:** rodar → passa. Escrever na RN02 que a parcela de dívida conta em "parcelas do mês".
- [ ] **Passo 5: Commit:** `feat(core): dívidas e desejos na sobra do mês (RN02, RN04, RN11)`

### Tarefa 4: `core` · "cabe?" e "onde cabe" (RN13, RN14, RN15)

**Arquivos:**
- Criar: `packages/core/src/cabe.ts`. Mudar: `packages/core/src/index.ts`.
- Teste: `packages/core/src/cabe.test.ts`.

**Interfaces:**
- Produz:

```ts
export type RespostaCabe = 'cabe' | 'apertado' | 'nao_cabe'
export interface CompraPensada { numero_parcelas: number; valor_parcela_centavos: Centavos;
  primeira_parcela_centavos: Centavos; mes: Mes }
export interface ResultadoCabe {
  resposta: RespostaCabe
  /** O primeiro mês com a pior resposta; `null` quando cabe. */
  mes_que_aperta: Mes | null
  /** O primeiro mês de início, do `mes` pedido até 11 meses depois de hoje, em que nada dá "não cabe". */
  primeiro_mes_que_cabe: Mes | null
  meses: { mes: Mes; livre_antes_centavos: Centavos; livre_depois_centavos: Centavos; situacao: Situacao }[]
}
export function cabe(dados: DadosSobra, compra: CompraPensada): ResultadoCabe
export function ondeCabe(dados: DadosSobra, compra: Omit<CompraPensada, 'mes'>):
  { mes: Mes; resposta: RespostaCabe; mes_que_aperta: Mes | null }[]        // 12 itens, do mês de hoje em diante
```

- **Como conta:** `calcularMeses` com os dados como estão e com a compra somada como um desejo a mais. A resposta é a pior situação entre os meses em que o livre mudou. Assim o negativo que passa adiante (RN14) já entra, e um mês que já estava ruim sem relação com a compra não pesa na resposta.
- `meses` vai do mês de hoje até o maior entre 11 meses à frente e a última parcela.
- Reavaliar um desejo que já existe é tirar ele de `dados.desejos` antes de chamar.

- [ ] **Passo 1: Escrever os testes que falham:**

```ts
// RN13: entradas certas de 300000 → folga 15000; livre de 50000
test.each([[30000, 'cabe', 20000], [40000, 'apertado', 10000], [55000, 'nao_cabe', -5000], [35000, 'cabe', 15000]])(
  'RN13 compra de %i centavos → %s', ...)
test('RN15 monitor em 3x: março aperta e cabe a partir de abril', () => {
  // livre: jan 50000, fev 35000, mar 25000, abr a jun 60000; 3x de 30000 a partir de janeiro
  expect(r).toMatchObject({ resposta: 'nao_cabe', mes_que_aperta: '2027-03', primeiro_mes_que_cabe: '2027-04' })
})
test('RN15 primeiro mês que cabe aceita o apertado', ...)
test('RN14 à vista: o mês que fica negativo aperta o seguinte, e os dois aparecem em meses', ...)
test('um mês negativo que a compra não mexe não muda a resposta', ...)
test('não cabe em nenhum dos 12 meses: primeiro_mes_que_cabe é null', ...)
test('a 1ª parcela maior, com os centavos da divisão, é a que pesa no 1º mês', ...)
test('RF24 ondeCabe devolve 12 meses, cada um com a resposta de começar nele', ...)
test('a conta não muda os dados que recebeu', ...)
```

- [ ] **Passo 2:** rodar → falha. **Passo 3:** implementar. **Passo 4:** rodar → passa.
- [ ] **Passo 5: Commit:** `feat(core): a resposta do "cabe?" e os meses em que cabe (RN13–RN15)`

### Tarefa 5: Dívidas, desejos e "cabe?" no servidor (RF18, RF20, RF22–RF25, RF29)

**Arquivos:**
- Criar: `comandos/dividas.ts`, `comandos/desejos.ts`, `rotas/cabe.ts`, `rotas/desejos.ts`.
- Mudar:
  - `comandos/cadastro.ts` (`colunaNoLancamento` ganha `divida_id` e `desejo_id`), `comandos/baixas.ts`, `comandos/cartoes.ts` (`temLigacao`);
  - `banco/esteira/lancado-a-mao.ts` e `banco/esteira/repetidos.ts` (a ligação que passa de um lançamento para o outro);
  - `revisao/ia-lote.ts` (o filtro "sem ligação"), `app.ts`, `cli/seed.ts` (uma dívida e um desejo);
  - a coleção do Postman.
- Teste: `apps/server/test/dividas.test.ts`, `desejos.test.ts`, `cabe.test.ts`, `esteira-completa.test.ts`.

**Interfaces:**
- Produz:

```ts
export const cadastroDividas: DefinicaoCadastro<Divida>
export const cadastroDesejos: DefinicaoCadastro<Desejo>
export function comandoComprarDesejo(id: number, hoje: Data):
  Comando<{ data: Data; forma_pagamento: FormaPagamento; cartao_id?: number }, Linha>
export function comandoDesistirDoDesejo(id: number, agora: string): Comando<Record<string, never>, Linha>
/** O corpo do POST /cabe, como no docs/api.md, bloco 3. */
export type PedidoCabe = { numero_parcelas: number; valor_parcela_centavos: Centavos;
  primeira_parcela_centavos?: Centavos; mes?: Mes; cartao_id?: number; desejo_id?: number }
export type RespostaCabeApi = ResultadoCabe & { guardado_necessario_centavos: null }       // decisão 1
/** Lê os dados, tira o desejo avaliado e chama o `cabe` do core. */
export function responderCabe(db: Banco, pedido: PedidoCabe, hoje: Data): RespostaCabeApi
```

- **Cadastros** com as cinco rotas de sempre. `numero_parcelas` até 72. Na dívida, a pessoa manda o `total_centavos` (as parcelas saem do `dividirParcelas`) ou só o `valor_parcela_centavos` (o total sai de parcela × número). Mandar os dois com valores que não fecham dá `VALIDACAO`. O `juros_mes_centesimos` ainda não entra no esquema: RF19 fica para depois.
- **`POST /baixas`** aceita `tipo: 'divida'`, com `numero_parcela`. Sem o número, vale a primeira parcela em aberto. Parcela já paga dá `CONFLITO`.
- **`POST /cabe`:**
  - sem `mes`, vale o mês de hoje; com `cartao_id`, o mês da fatura de uma compra feita hoje (RN08);
  - `mes` anterior ao de hoje dá `VALIDACAO`;
  - sem `primeira_parcela_centavos`, ela é igual à parcela.
- **`GET /desejos/{id}/onde-cabe`:** os 12 meses, com o `motivo` montado no servidor: `null` quando cabe, "fica apertado em março" ou "março não aguenta".
- **`POST /desejos/{id}/comprar`:**
  - à vista, cria o lançamento com `desejo_id` e `ligacao_definida_por = 'pessoa'`;
  - parcelado, cria a `compra_parcelada` com `desejo_id`, com o 1º mês = mês da fatura (com cartão) ou mês da `data`;
  - marca `comprado`. Tudo numa operação só, com um Desfazer.
- **`POST /desejos/{id}/desistir`** marca `desistiu`. Nos dois casos, desejo que não está `planejado` dá `CONFLITO`.
- **Excluir desejo ou dívida** com lançamento ligado só marca `excluido_em`.

- [ ] **Passo 1: Escrever os testes que falham:**

```ts
test('RN11 dívida de R$ 100 em 3x grava 3334, 3333 e 3333', ...)
test('RF18 dívida só com o valor da parcela grava o total de parcela × número', ...)
test('RF20 a baixa de dívida sem número paga a primeira parcela em aberto; repetir a mesma dá CONFLITO', ...)
test('RF22 POST /cabe não grava nada: nenhuma operação nova', ...)
test('RN08 POST /cabe no cartão começa no mês da fatura', ...)
test('RF24 onde-cabe não conta o próprio desejo duas vezes', ...)
test('RF25 comprar à vista vira lançamento, o livre não muda, e o Desfazer volta o desejo', ...)
test('RF25 comprar parcelado vira compra parcelada no mês da fatura', ...)
test('RF25 comprar ou desistir duas vezes dá CONFLITO', ...)
test('RN21 a compra do banco junta no desejo comprado e continua como desejo', ...)      // foco da revisão 1
test('RN21 a parcela da dívida paga à mão passa a ligação para a do banco', ...)         // foco da revisão 1
test('RN20 o pendente com desejo ou dívida passa a ligação para o confirmado', ...)
test('a IA em lote não classifica o que tem desejo ou dívida', ...)
```

- [ ] **Passo 2:** rodar → falha. **Passo 3:** implementar. **Passo 4:** rodar → passa, e rodar a coleção do Postman.
- [ ] **Passo 5: Commit:** `feat(server): desejos, dívidas e o "cabe?" (RF18, RF20, RF22–RF25)`

### Tarefa 6: Tela Seu ano, desejos e dívidas (RF18, RF21–RF25)

**Arquivos:**
- Criar: `telas/Ano.tsx`, `telas/Desejo.tsx`, `telas/Dividas.tsx`.
- Mudar: `telas/Mes.tsx` (exporta `Conteudo` e ganha as linhas `divida` e `desejo`), `componentes/Abas.tsx`, `telas/Mais.tsx`, `telas/Lancamentos.tsx`, `telas/Novo.tsx`, `consultas.ts`, `leituras.ts`, `teste/api-falsa.ts`, `tema.css`.
- Teste: `telas/Ano.test.tsx`, `telas/Desejo.test.tsx`, `telas/Dividas.test.tsx`.

**O que a tela faz** (desenho do protótipo, aba "Seu ano"):
- **12 barras** do `GET /meses`, do mês atual em diante: a altura é o livre; a negativa desce. Verde quando cabe, âmbar quando aperta e cinza quando falta: o vermelho é só do tracinho da fita. Um ponto marca o mês com desejo. Cada barra é um botão com o nome do mês, o livre e a situação no texto para leitor de tela.
- **O mês escolhido** embaixo, com o `Conteudo` que já existe, pelo `GET /meses/{mes}`.
- **Desejos**, na ordem do mês, com o selo da situação. O de mês que já passou mostra "o mês passou" e abre em "Mudar de mês".
- **Novo desejo:** nome, preço, parcelas e mês ("Primeiro mês em que cabe" é o padrão). Enquanto a pessoa digita, o `POST /cabe` responde, 400 ms depois da última tecla. Resposta antiga que chega depois da nova é descartada.
- **Folha do desejo:** Comprei (data, forma de pagamento e cartão), Mudar de mês (os 12 meses do `onde-cabe`, com o motivo) e Desistir. Todos com o aviso de Desfazer.
- **Dívidas** em Mais: lista, novo, editar, excluir, "Paguei esta parcela". Em Lançamentos, a folha do lançamento ganha "É parcela de uma dívida", que liga pelo `POST /baixas` com `lancamento_id`. Sem isso, o Pix que paga a dívida contaria de novo no dia a dia.
- Sem conexão, os botões de mudar ficam desligados, com o aviso que já existe.

- [ ] **Passo 1: Escrever os testes que falham:**

```ts
test('RF21 mostra 12 meses a partir do atual, e tocar num mês abre a conta dele', ...)
test('RF21 o mês negativo diz quanto falta e não usa vermelho na barra', ...)
test('RF22 o novo desejo mostra se cabe antes de guardar', ...)
test('RF22 a resposta antiga do cabe não troca a nova', ...)
test('RF23 desejo parcelado que não cabe diz qual mês aperta', ...)
test('RF24 mudar de mês mostra os 12 meses com o motivo, e o Desfazer volta', ...)
test('RF25 comprei e desistir tiram da lista, com Desfazer', ...)
test('desejo de um mês que passou aparece pedindo outro mês', ...)                       // foco da revisão 3
test('RF20 ligar um lançamento a uma parcela de dívida', ...)
test('sem conexão, Novo desejo fica desligado', ...)
```

- [ ] **Passo 2:** rodar → falha. **Passo 3:** implementar. **Passo 4:** rodar → passa. Conferir em 375 px e no PC, no claro e no escuro, pelo teclado.
- [ ] **Passo 5: Commit:** `feat(web): Seu ano com 12 meses, desejos e dívidas (RF21–RF25)`

### Tarefa 7: Busca, somas e uso da IA

**Arquivos:**
- Criar: `consultas/lancamentos.ts`, `ia/uso.ts`, `ia/embalar.ts`, `rotas/uso-ia.ts`.
- Mudar: `rotas/lancamentos.ts`, `rotas/estado.ts`, `revisao/ia-lote.ts`, `revisao/classificador.ts`, `env.ts`, `.env.example`, `telas/Mais.tsx`, a coleção do Postman.
- Teste: `apps/server/test/consultas.test.ts`, `revisao.test.ts` (sem mudar o que já prova).

**Interfaces:**
- Produz:

```ts
/** O lançamento como o GET /lancamentos já devolve hoje. */
export type LancamentoDaApi = Linha
export interface FiltroLancamentos { mes?: Mes; de?: Data; ate?: Data; categoria_id?: number;
  conferido?: 0 | 1; origem?: 'banco' | 'chat' | 'tela'; busca?: string; cursor?: string; limite?: number }
export function buscarLancamentos(db: Banco, f: FiltroLancamentos): { itens: LancamentoDaApi[]; proximo_cursor: string | null }
export function somarLancamentos(db: Banco, p: { de: Data; ate: Data; agrupar: 'categoria' | 'mes' }):
  { grupo: string; rotulo: string; total_centavos: Centavos; quantidade: number }[]

export function pedidosHoje(db: Banco, dia: Data): number
export function somarUso(db: Banco, dia: Data, uso: { modelo: string; entrada: number; saida: number }): void
/** `pausada` sem chave ou no limite do dia; `perto` a partir de 80% dele. */
export function situacaoDaIa(db: Banco, dia: Data, cfg: { limite: number; temChave: boolean }):
  { situacao: 'ok' | 'perto' | 'pausada'; pedidos_hoje: number; limite_dia: number }
```

- **`GET /lancamentos`** ganha os filtros do `docs/api.md`, bloco 4, com 50 por página. A `busca` olha a descrição sem diferenciar maiúscula nem acento, e trata `%` e `_` como letras comuns. Só com `mes`, responde como hoje.
- **`GET /lancamentos/somas`** soma só gastos interpretados, pelo mês de caixa, e desconta o estorno (Tarefa 1).
- **`GET /uso-ia?mes=`** e o campo `ia` do `GET /estado`, como no `docs/api.md`, bloco 8. "Uso da IA" aparece em Mais.
- **`GROQ_PEDIDOS_DIA`** no `.env`, opcional (padrão 1000 até a Tarefa 0 responder). A revisão e o chat usam o mesmo limite e a mesma contagem.

- [ ] **Passo 1: Escrever os testes que falham:**

```ts
test('a busca acha "onibus" em "Ônibus" e trata % como letra', ...)
test('a próxima página não repete nem pula quando há lançamentos do mesmo dia', ...)
test('as somas por categoria batem com a lista do mesmo período', ...)
test('as somas descontam o estorno e ignoram o que está fora da conta', ...)
test('o limite vem do GROQ_PEDIDOS_DIA e vale para a revisão', ...)
test('GET /estado avisa perto do limite a partir de 80%', ...)
```

- [ ] **Passo 2:** rodar → falha. **Passo 3:** implementar; mover `embalar`, `mascararDocumento` e o uso sem mudar o que fazem. **Passo 4:** rodar → passa.
- [ ] **Passo 5: Commit:** `feat(server): busca e somas de lançamentos e uso da IA`

### Tarefa 8: Chat no servidor (RF12, RF26, RF29, RF56, RF62, RNF03–RNF05)

Vira 2 PRs: (a) conversa, freio e IA pausada, com a ferramenta `cabe`; (b) as outras ferramentas.

**Arquivos:**
- Criar: `chat/conversa.ts`, `chat/ferramentas.ts`, `chat/resumo.ts`, `chat/instrucoes.ts`, `chat/freio.ts`, `rotas/mensagens.ts`.
- Mudar: `comandos/executar.ts` (o contexto ganha `mensagemId?`), `comandos/lancamentos.ts` (origem e quem definiu a categoria), `comandos/cartoes.ts` (refazer o mês da fatura também nos gastos de origem `chat`), `revisao/montar.ts`, `app.ts`, `iniciar.ts`, a coleção do Postman.
- Teste: `apps/server/test/chat.test.ts`.

**Interfaces:**
- Consome: `executarComando`, `responderCabe` (5), `buscarLancamentos`, `somarLancamentos`, `situacaoDaIa`, `somarUso`, `embalar` (7).
- Produz:

```ts
export type EventoDoChat =
  | { tipo: 'texto'; texto: string }
  | { tipo: 'cartao'; cartao: CartaoDoChat }
  | { tipo: 'pergunta'; texto: string; opcoes: string[]; apagar_lancamento_id?: number }
  | { tipo: 'operacao'; operacao_id: number; descricao: string; lancamento_id?: number }
  | { tipo: 'ia_pausada'; mensagem: string }
  | { tipo: 'erro'; mensagem: string }
  | { tipo: 'fim'; mensagem_id: number }

export type CartaoDoChat =
  | { tipo: 'cabe'; descricao: string; pedido: PedidoCabe; resultado: RespostaCabeApi }
  | { tipo: 'meses'; meses: ResumoMes[] }
  | { tipo: 'lancamentos'; itens: LancamentoDaApi[]; ha_mais: boolean }
  | { tipo: 'somas'; agrupar: 'categoria' | 'mes'; grupos: { rotulo: string; total_centavos: Centavos }[] }

/** A peça de IA do chat (RNF04). `modelo` é um LanguageModel do AI SDK: o da Groq ou o falso dos testes. */
export interface IaDoChat { nome: string; modelo: LanguageModel }

export function responderMensagem(db: Banco, ia: IaDoChat | null, cfg: { limiteDia: number },
  pedido: { texto: string; chave: string }, agora: Date, emitir: (e: EventoDoChat) => Promise<void>): Promise<void>
export function criarFerramentas(ctx: { db: Banco; hoje: Data; mensagemId: number;
  emitir: (e: EventoDoChat) => Promise<void> }): ToolSet
export function montarResumo(db: Banco, hoje: Data): string
```

- **`POST /mensagens`** exige a `Chave-Comando`, como toda rota que muda dado:
  1. confere o texto (1 a 2.000 caracteres) e grava a mensagem da pessoa com a `chave`;
  2. passa pelo freio e pelo limite do dia, e chama o modelo;
  3. cada evento sai no fluxo e se junta ao `resultado_json`; no fim, grava a mensagem da IA.
- **A mesma chave de novo:** se a resposta já está guardada, devolve os mesmos eventos, sem chamar a IA; se ainda está sendo feita, `CONFLITO`. Celular que desconecta não para o servidor: a resposta termina e fica no histórico. Se o servidor parou no meio, a mesma chave refaz a resposta, e a chave de cada ação impede o lançamento em dobro.
- **O que vai para o modelo:** as instruções, o resumo e as mensagens dos últimos 3 dias, no máximo 10. Alvo: até 3 mil tokens por pedido, por causa do limite por minuto. O resumo tem os 12 meses (mês, livre e situação), as contas, os cartões, as categorias, as dívidas e os desejos com o `id`, e os 10 últimos gastos, embalados.
- **Economia de pedidos:** as ferramentas que já respondem com cartão, pergunta ou operação encerram a resposta (`stopWhen` com `hasToolCall`), e uma frase fixa do código acompanha, quando precisa. Só o `buscar_lancamentos` devolve o resultado para o modelo continuar, porque dele sai o `id` para corrigir ou apagar.
- **Sem nova tentativa automática** (`maxRetries: 0`) e com 30 s de limite. Cada chamada ao modelo soma 1 na `uso_ia`.
- **IA pausada** (sem chave, limite do dia, freio, 429, tempo ou erro do modelo): evento `ia_pausada`, "A IA está em pausa. Você pode anotar pelo formulário.", e `fim`.
- **Ferramentas,** com os nomes e os esquemas Zod dos comandos que chamam. A chave é `mensagem:{id}:{n}`, com `n` contando as ações da mensagem, e `quem = 'ia'`:

| Ferramenta | O que muda em relação ao `docs/api.md` |
| --- | --- |
| `lancar` | Recebe `itens`, de 1 a 5, e faz uma operação para cada. Com `numero_parcelas`, vira compra parcelada. Sem dizer o cartão numa compra "no cartão", e com mais de um cadastrado, pergunta qual |
| `corrigir_lancamento` | Nada muda |
| `apagar_lancamento` | Não apaga nem grava: emite a `pergunta` com `apagar_lancamento_id` e [Apagar] [Manter]. O toque chama o `DELETE /lancamentos/{id}` (decisão 2) |
| `buscar_lancamentos` | Devolve até 20 para o modelo e mostra o cartão |
| `somar`, `ver_meses`, `cabe` | Só leem e mostram o cartão |
| `cadastrar` | `tipo`: `desejo`, `divida`, `conta_fixa` ou `entrada` |
| `dar_baixa` | `tipo`: `entrada`, `conta_fixa` ou `divida` |
| `perguntar` | Não grava `pergunta`: a opção tocada vira a próxima mensagem da pessoa (decisão 2) |

- **Lançar pelo chat:** `origem = 'chat'`. A categoria que a IA escolheu fica com `categoria_definida_por = 'ia'`, a mais fraca (RN26). "Trocar categoria" é o `PATCH` de sempre, e aí passa a ser da pessoa. Sem forma de pagamento na frase, `outro`.
- **RF56, lembrar a resposta:** quando a pessoa troca a categoria de um gasto do chat, o resumo leva essa correção (descrição e categoria) nas próximas mensagens, pelas 20 mais novas. Não cria `regra_aprendida`, que é só para o banco.
- **Erro de validação de um comando** volta para o modelo como texto, uma vez, para ele corrigir ou perguntar. Nunca vira "deu certo".
- **Sem chamada de ferramenta e sem entender** (RF62), a instrução manda responder "Não entendi. Quer anotar pelo formulário?".
- **A revisão do dia** deixa de listar no "feito" as operações com `mensagem_id`: a pessoa já viu na conversa.

- [ ] **Passo 1: Escrever os testes que falham** (com `MockLanguageModelV4`):

```ts
test('RF12 "gastei 30 no mercado" lança com origem chat, quem ia e Desfazer', ...)
test('RF12 dois gastos na mesma frase viram duas operações', ...)                        // foco da revisão 4
test('RN28 a mesma chave não lança de novo e devolve os mesmos eventos', ...)            // foco da revisão 2
test('a conexão cai depois da ferramenta: a resposta fica guardada no histórico', ...)   // foco da revisão 2
test('RF29 "cabe?" responde com o cartão do core, igual ao POST /cabe, e não grava nada', ...)
test('RNF05 apagar só pergunta: o lançamento continua lá', ...)
test('RN26 a categoria da IA não vence a que a pessoa trocou', ...)
test('RF56 a categoria trocada no chat vai no resumo da próxima mensagem', ...)
test('a compra parcelada sem dizer o cartão pergunta qual', ...)
test('comando recusado volta como erro para o modelo, e nada é gravado', ...)
test('429 no meio: ia_pausada, e o que já foi lançado fica', ...)                        // foco da revisão 5
test('a 11ª mensagem no minuto e a de 2.001 caracteres não chamam o modelo', ...)
test('a 6ª chamada de ferramenta não roda', ...)
test('sem chave da Groq, ia_pausada e nenhuma chamada', ...)
test('o pedido ao modelo leva texto do banco embalado e documento mascarado', ...)
test('a lista de ferramentas é fechada, e nenhuma delas apaga', ...)
test('nenhum log tem o texto da mensagem, a descrição nem o valor', ...)
test('a revisão não lista o que a pessoa pediu no chat', ...)
test('RN08 mudar o fechamento do cartão refaz o mês do gasto lançado pelo chat', ...)
test('GET /mensagens pagina do mais novo para o mais velho', ...)
```

- [ ] **Passo 2:** rodar → falha.
- [ ] **Passo 3:** implementar. Conferir os nomes das opções do `streamText` na documentação da versão instalada (`apps/server/node_modules/ai/docs/03-ai-sdk-core`).
- [ ] **Passo 4:** rodar → passa. Com a chave no `.env` do PC e só dados de mentira (`seed`), rodar as 12 frases de `apps/server/test/frases-do-chat.md` (criado aqui, com os exemplos do `docs/api.md` e do protótipo) e anotar no PR os acertos, o tempo e os tokens.
- [ ] **Passo 5:** corrigir o `docs/api.md`, bloco 7: o que a tabela acima muda e o parágrafo "Na revisão diária", que ainda diz que a revisão usa ferramentas.
- [ ] **Passo 6: Commits:** `feat(server): chat em fluxo com freio e IA pausada (RF26, RF29)` e `feat(server): ferramentas do chat (RF12, RF56, RF62)`

### Tarefa 9: Tela do Chat (RF12, RF26, RF29, RF56, RF62)

**Feita em 22/12/2026,** no visual 4.2. O que mudou em relação ao plano:
- O topo é o da 4.2 ("Oi. Em dezembro sobram R$ 320", a fita, o estado do banco), não a linha "Janeiro: sobram". Os atalhos do mês saem por uma prop só, `aoVerMes`, que por enquanto abre o Seu ano.
- A conversa fica em `conversa.ts` (o histórico junto com o que está sendo mandado), `componentes/RespostaDoChat.tsx`, `Feito.tsx` e `TopoDoChat.tsx`; o CSS, em `chat.css`.
- "Tentar de novo" manda a mesma chave quando o fluxo caiu ou a mensagem ficou sem resposta, e uma chave nova depois de `ia_pausada`, porque a mesma repetiria a pausa.
- Quem sai da tela no meio da resposta não perde nada: a tela espera a resposta pelo histórico, até 45 segundos depois da mensagem, antes de oferecer o "Tentar de novo".
- O "Trocar categoria" aparece em todo lançamento, também na entrada: o evento não diz o lado, e a folha mostra as categorias certas.
- Falta: conferir num celular de verdade com o teclado aberto (só simulado no navegador do PC).

**Arquivos:**
- Criar: `telas/Chat.tsx`, `componentes/CartaoDoChat.tsx`, `fluxo.ts`.
- Mudar: `telas/Revisao.tsx` (vira a parte de cima da conversa), `componentes/Abas.tsx`, `teste/api-falsa.ts`, `tema.css`.
- Teste: `telas/Chat.test.tsx`, `fluxo.test.ts`.

**Interfaces:**
- Consome: `POST /mensagens`, `GET /mensagens` e os tipos `EventoDoChat` e `CartaoDoChat` (8).
- Produz:

```ts
/** Manda a mensagem e chama `aoEvento` a cada evento. Um evento partido entre dois pedaços da rede é remontado. */
export function mandarMensagem(texto: string, chave: string, aoEvento: (e: EventoDoChat) => void,
  sinal: AbortSignal): Promise<void>
```

- **O que a tela faz:** a linha "Janeiro: sobram R$ 320 · ver o ano" no topo, a revisão do dia, a conversa, as sugestões do protótipo e o campo embaixo.
  - A mensagem da pessoa aparece na hora.
  - `operacao` traz Desfazer e, no gasto, "Trocar categoria".
  - O cartão do "cabe?" traz "Guardar como desejo em abril" (`POST /desejos`) e "Ver no ano".
  - `ia_pausada` e "Não entendi" trazem "Abrir formulário".
  - Se o fluxo cair, "Tentar de novo" manda a mesma chave.
- Depois de uma `operacao`, as consultas de meses, lançamentos e revisão são lidas de novo.
- O texto da IA é mostrado como texto puro, nunca como HTML. A lista usa `aria-live="polite"`, e o foco fica no campo.

- [ ] **Passo 1: Escrever os testes que falham:**

```ts
test('um evento partido em dois pedaços chega inteiro, com acento', ...)
test('RF12 o gasto anotado mostra Desfazer e Trocar categoria, e a sobra do topo muda', ...)
test('RF29 o cartão do cabe guarda o desejo no primeiro mês que cabe', ...)
test('RNF05 Apagar chama o DELETE; Manter não chama nada', ...)
test('RF62 IA pausada mostra o atalho do formulário', ...)
test('o fluxo cai: Tentar de novo usa a mesma chave', ...)
test('o texto da IA com <b> aparece como texto', ...)
test('sem conexão, o campo fica desligado e o histórico aparece', ...)
```

- [ ] **Passo 2:** rodar → falha. **Passo 3:** implementar. **Passo 4:** rodar → passa. Conferir no celular com o teclado aberto.
- [ ] **Passo 5: Commit:** `feat(web): conversa com a IA no Chat (RF12, RF26, RF29)`

### Tarefa 10: Teste semanal de restauração (RF39)

**Arquivos:**
- Criar: `rotinas/restauracao.ts`.
- Mudar: `rotinas/backup.ts`, `rotinas/agendador.ts`, `rotas/estado.ts`, `rotinas/notificacao.ts` (a falha entra no aviso), `telas/Mais.tsx`, `infra/LEIA-ME.md`.
- Teste: `apps/server/test/restauracao.test.ts`.

**Interfaces:**
- Produz:

```ts
/** Linhas por tabela. */
export type Contagens = Record<string, number>
export function contarLinhas(caminho: string): Contagens
// fazerBackup passa a devolver a cópia boa do dia, com as contagens lidas do arquivo local, ou null se falhou
export function fazerBackup(db: Banco, cfg: ConfigBackup, agora: Date, rclone?: Rclone):
  Promise<{ arquivo: string; contagens: Contagens } | null>
/** Baixa a cópia do Drive, abre só para ler, roda o integrity_check e compara as contagens. */
export function testarRestauracao(db: Banco, cfg: ConfigBackup, copia: { arquivo: string; contagens: Contagens },
  agora: Date, rclone?: Rclone): Promise<void>
```

- **Quando:** logo depois de uma cópia boa, se não há um teste bom nos últimos 7 dias. Assim as contagens comparadas são as da própria cópia, e não as do banco, que já mudou.
- **Onde baixa:** num arquivo separado na pasta de backups, apagado no fim, dando certo ou não. Nunca abre nem troca o banco em uso.
- **Falha:** a `execucao` `restauracao` fica `falhou`, com o aviso no app e na notificação, até um teste novo passar (`docs/seguranca-e-operacao.md`, bloco 4).
- Em Mais: "Última cópia: hoje, 3h" e "Teste de restauração: domingo, deu certo".

- [ ] **Passo 1: Escrever os testes que falham** (com o `Rclone` de mentira):

```ts
test('RF39 a cópia boa passa no teste e fica registrada', ...)
test('RF39 arquivo corrompido: falhou, com aviso no GET /estado', ...)
test('RF39 uma linha a menos numa tabela: falhou, dizendo qual tabela', ...)
test('com um teste bom há 3 dias, não baixa de novo', ...)
test('o teste que falhou ontem roda de novo hoje, e o aviso some quando passa', ...)
test('o arquivo baixado é apagado mesmo quando falha, e o banco em uso não muda', ...)
```

- [ ] **Passo 2:** rodar → falha. **Passo 3:** implementar. **Passo 4:** rodar → passa.
- [ ] **Passo 5: Commit:** `feat(server): teste semanal de restauração da cópia (RF39)`

### Tarefa 11: Ponta a ponta da V01

**Arquivos:**
- Criar: `apps/web/e2e/s03.spec.ts`, `apps/server/test/e2e/modelo-falso.ts`.
- Mudar: `apps/server/src/iniciar.ts` (`ExtrasDoServidor` ganha `iaDoChat?`), `apps/server/test/e2e/servidor.ts`.

O modelo de mentira responde a frases fixas, com as mesmas três travas do Pluggy de mentira (fora do build, só com a variável do e2e, só com banco temporário). Entrar, lançar pelo formulário e a revisão já têm teste (`s01.spec.ts` e `s02.spec.ts`).

- [ ] **Passo 1: Escrever os testes:**

```ts
test('S03: lançar pelo chat, ver a sobra mudar e desfazer', ...)
test('S03: "cabe?" no chat, guardar como desejo e ver o desejo no Seu ano', ...)
test('S03: mudar o desejo de mês e marcar como comprado', ...)
test('S03: uma dívida nova pesa nos meses dela', ...)
```

- [ ] **Passo 2:** `pnpm e2e` → passa, duas vezes seguidas. Se falhar uma e passar outra, investigar (já aconteceu no PR 33).
- [ ] **Passo 3:** um revisor separado lê a sprint inteira contra este plano, como nas outras, e as falhas são consertadas com teste.
- [ ] **Passo 4: Commit:** `test(e2e): chat, "cabe?", desejos e dívidas`

### Tarefa 12: Servidor do amigo, ensaio e `v1.0.0` (a dupla, guiada)

Não tem código. A sessão prepara cada comando e a pessoa roda. Nenhuma chave nem dado real passa pelo chat.

- [ ] Antes: a Tarefa 13 da S02 feita (o servidor de Kalebe no ar, com o banco ligado) e os pontos "a confirmar" do `docs/continuar-s02.md` conferidos.
- [ ] Subir o servidor do amigo pelo `infra/LEIA-ME.md`, com as chaves (inclusive as do Google, para o login) e o domínio próprios.
- [ ] O amigo liga o próprio Meu Pluggy, roda "Atualizar agora" e confere a revisão do dia.
- [ ] **Ensaio completo na mão:** numa máquina limpa, restaurar a última cópia pelo `infra/LEIA-ME.md`, entrar, comparar o livre do mês com o do app e desligar a máquina. Anotar o tempo e o que faltou no guia.
- [ ] Cada um usa no celular: lançar pelo formulário e pelo chat, "cabe?", desejo, revisão e notificação.
- [ ] 31/12: Review com o DoD inteiro, e a tag `v1.0.0` com pedido da dupla.

---

## Decisões que este plano pede (aprovadas: o amigo em 16/12/2026 e Kalebe em 18/12/2026)

Escolhas feitas ao escrever o plano. Cada uma vira texto nos documentos quando aprovada.

1. **O Guardado fica para janeiro** (RF47, RF64, RN16–RN18). O "cabe?" da V01 responde só "Cabe", "Cabe, mas fica apertado" ou "Não cabe", com o primeiro mês em que cabe, e o `guardado_necessario_centavos` vai `null`.
   *Por quê:* o RF47 é Importante, não Essencial, e o cronograma da S03 não lista o Guardado. O plano da S02 dizia "S03, com o Guardado". Sem Guardado cadastrado, a RN16 já manda responder assim.
2. **Perguntas do chat não viram linha na tabela `pergunta`.** Apagar mostra [Apagar] [Manter], e o toque chama a rota de excluir que já existe. As outras opções viram a próxima mensagem.
   *Por quê:* a IA fica sem nenhum caminho para apagar, e a revisão do dia não se enche de perguntas antigas da conversa.
3. **Desejo num mês que passou sem compra sai da conta,** e a tela pede outro mês.
   *Por quê:* empurrar sozinho para o mês atual mudaria a sobra sem a pessoa pedir.
4. **O `lancar` recebe uma lista de até 5 itens,** e quase toda ferramenta encerra a resposta com o cartão do código.
   *Por quê:* pela documentação da Groq (16/12/2026), o modelo padrão não chama ferramentas em paralelo. E um pedido a menos por mensagem faz o limite render o dobro.
5. **A `mensagem` ganha a `chave` da `Chave-Comando`.**
   *Por quê:* sem ela, reenviar uma mensagem no celular sem sinal lançaria o gasto duas vezes.
6. **O limite diário da IA vira configuração** (`GROQ_PEDIDOS_DIA`), com o número da Tarefa 0.
   *Por quê:* os "1.000 pedidos por dia" dos documentos não batem com a página da Groq lida em 16/12/2026.
7. **A dívida não tem baixa automática pelo banco na V01.** A pessoa marca "Paguei esta parcela" ou liga o lançamento.
   *Por quê:* a RN23 só fala de conta fixa e entrada. Até ligar, o Pix conta no dia a dia e a parcela prevista também, então o mês aparece pior do que é, nunca melhor.
8. **Restaurar pelo app fica para janeiro** (`GET /backups` e `POST /backups/restaurar`). Na V01, restaurar é pelo guia do `infra/LEIA-ME.md`.
   *Por quê:* o cronograma pede o teste semanal e o ensaio na mão. Trocar o banco com o servidor rodando é a parte mais arriscada do backup.

## Fora desta sprint (de propósito)

- **Importante, para janeiro:** RF15, RF17, RF47, RF52–RF54, RF63 (média), RF64, RF67 e RF68.
- **Se der tempo:** RF19 e RF51 (juros, e a rota `/dividas/calcular`), RF24 (arrastar no PC), RF49, RF58 e RNF02.
- **O que as decisões 1 e 8 tiram:** o Guardado e a restauração pelo app.

## Revisão do plano contra o design

- **Cobertura do cronograma da S03:**

| Item do cronograma | Tarefa |
| --- | --- |
| Chat em fluxo com lançar, corrigir, apagar com confirmação, buscar e "cabe?" (RF12, RF26, RF29, RF56, RF62) | 7, 8 e 9 |
| Freio de uso e IA pausada | 0, 7 e 8 |
| Seu ano, desejos e "Mudar de mês" (RF21–RF25) | 3 a 6 |
| Dívidas saindo da sobra (RF18, RF20) | 2, 3, 5 e 6 |
| Playwright | 11 |
| Teste semanal de restauração e ensaio na mão | 10 e 12 |
| Servidor do amigo e `v1.0.0` | 12 |
| O estorno no cartão, achado em 16/12/2026 | 1 |

- **Regras com teste:** RN02, RN04, RN08, RN10, RN11, RN13, RN14, RN15, RN20, RN21, RN26 e RN28 têm teste com o ID no nome.
- **Nomes:** `ehEstorno`, `cabe`, `ondeCabe`, `responderCabe`, `buscarLancamentos`, `somarLancamentos`, `situacaoDaIa`, `EventoDoChat`, `CartaoDoChat` e `testarRestauracao` têm o mesmo nome em todas as tarefas.
- **Tamanho:** é muito para 4 dias, e só cabe se começar antes de 28/12. Se atrasar, a ordem de corte é:
  1. `cadastrar`, `dar_baixa` e `somar` no chat (a tela já faz);
  2. "Uso da IA" em Mais (o limite continua valendo);
  3. editar a dívida na tela (criar, excluir, pagar e ligar o lançamento ficam).
  O Essencial que não couber vira a S04 (04/01 → 10/01/2027), decidida na Review de 27/12.
