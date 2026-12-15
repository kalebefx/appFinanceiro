# Plano da S02 · O banco entra

> **Para quem executa:** use superpowers:executing-plans, tarefa por tarefa, seguindo a skill `.claude/skills/appfinanceiro-dev`. Cada tarefa é um card do Trello, uma branch e um PR. Os passos usam caixas (`- [ ]`) para acompanhar.

**Status:** escrito em 14/12/2026, a pedido do amigo. Kalebe aprovou em 15/12/2026, com as 8 decisões. **Falta o "sim" do amigo**, principalmente na seção "Decisões que este plano pede". Até lá, é proposta.

**Meta (21/12 → 27/12):** os lançamentos do banco chegam sozinhos, sem contar duas vezes, e a revisão do dia avisa no celular. Kalebe começa a usar com os dados reais. Tag `v0.2.0` na Review de 27/12. Natal no meio: semana mais curta.

**Arquitetura:** a busca diária roda no próprio servidor (o mesmo processo do Node), pelo agendador da S01. Ela lê o Meu Pluggy por uma interface nossa (`ClientePluggy`), com uma versão falsa nos testes, e grava em duas camadas: o bruto, como veio, e o `lancamento`, a nossa leitura. Os passos 1 a 6 da esteira (design, seção 5.7) correm numa transação só. Cada decisão automática (baixa, transferência, fatura, juntar, categoria por regra) é uma `operacao` própria com `quem = busca`, para aparecer na revisão com Desfazer. A IA entra depois, em lote, sem ferramentas, só para classificar o que sobrou. O `packages/core` ganha o cartão e as parcelas, e continua sendo o único lugar que faz conta.

**Stack:** a da S01 e mais `pluggy-sdk` (0.98), `ai` + `@ai-sdk/groq` (7.1 / 4.0) e `web-push` (4.0), com versão fixa. No PWA, o `vite-plugin-pwa` passa para `injectManifest`, com service worker próprio para receber a notificação.

**Spec:** `docs/superpowers/specs/2026-12-12-v01-design.md` (seções 5.3, 5.4, 5.6 e 5.7), com:
- `docs/regras-de-negocio.md` (RN03, RN04, RN06, RN08–RN10, RN19–RN23, RN26, RN27);
- `docs/diagramas/modelo-de-dados.md` (blocos 3, 5 e 6);
- `docs/api.md` (blocos 4, 5, 6 e 8);
- `docs/agente.md` (itens 1, 4, 7 e 12);
- `docs/seguranca-e-operacao.md` (blocos 4 e 5);
- `docs/referencias/teste-pluggy.md`.

## Restrições globais

As da S01 continuam valendo (`docs/superpowers/plans/2026-12-13-s01-esqueleto-e-sobra.md`). A S02 acrescenta:

- **Número de cartão e de conta nunca são gravados**, nem no `dados_json` do bruto. O conversor da Pluggy apaga esses campos antes de gravar.
- **Texto do banco é dado, nunca instrução.** Antes de ir para a IA, a descrição e o nome do Pix são cortados em 80 caracteres, perdem a quebra de linha e vão num bloco marcado como dados. CPF e CNPJ vão mascarados (`***.456.789-**`). Nada disso muda o que fica gravado no servidor (`docs/seguranca-e-operacao.md`, bloco 5).
- **A classificação em lote não tem ferramentas.** A IA só devolve categorias da lista fechada, conferidas com Zod; qualquer outra resposta vira "a conferir".
- **Quem decidiu cada campo fica gravado** (RN26): pessoa > regra > Pluggy > IA. Nenhum passo da busca nem a IA escreve num campo que veio de alguém mais forte.
- **Toda mudança da busca passa pela camada de comandos**, com `quem = busca`. A IA muda dado com `quem = ia`. A rota não escreve no banco direto.
- **Busca: tudo ou nada.** Os passos 1 a 6 correm numa transação só. Se a Pluggy falhar no meio, nada entra, a `execucao` fica `falhou` com o erro, e a próxima busca pega o que faltou.
- **Migração que funciona com a versão anterior** (`docs/processo.md`, bloco 4, item 2): a S02 só acrescenta tabelas e colunas que aceitam vazio. Ela reconstrói a `lancamento` para trocar as travas `CHECK`, e o teste prova que um banco da S01 com dados passa por ela sem perder nada.
- **Regras de cartão "a confirmar com dados reais"** (RN08, RN10, RN22): o código segue a documentação da Pluggy. Se o teste do cartão (Tarefa 0) mostrar outra coisa, a regra muda no documento primeiro.
- **Chaves novas no `.env`, todas opcionais:** `PLUGGY_CLIENT_ID`, `PLUGGY_CLIENT_SECRET`, `GROQ_API_KEY`, `GROQ_MODELO`, `VAPID_CHAVE_PUBLICA`, `VAPID_CHAVE_PRIVADA` e `VAPID_CONTATO`. Sem as da Pluggy, o banco fica desligado. Sem a da Groq, a revisão sai com "IA pausada". Sem as do VAPID, não há notificação. Nos três casos, o `GET /estado` avisa (ver "Decisões que este plano pede", item 1).

## Foco da revisão

Casos que as RN não escrevem, mas que vão aparecer no uso. Cada um tem teste na tarefa dona do código.

1. **A Pluggy cai no meio da busca,** por exemplo na segunda conta. Nada entra, a `execucao` fica `falhou`, o aviso aparece, e a busca seguinte traz tudo, sem repetir nada. Teste na Tarefa 6.
2. **A mesma compra chega duas vezes:** pendente e depois confirmada, com outro id; dois cafés iguais confirmados; e a mesma transação relida na janela de 7 dias. Os casos são um gasto, dois gastos e nenhum bruto novo. Testes na Tarefa 6.
3. **A busca automática e o "Atualizar agora" ao mesmo tempo.** O segundo recebe `409 CONFLITO` e a busca roda uma vez só. Uma busca que ficou "rodando" porque o servidor caiu não trava as próximas. Testes na Tarefa 9.
4. **A pessoa corrigiu a categoria, e depois chegam a busca seguinte e a resposta atrasada da IA:** nenhuma das duas sobrescreve. Testes na Tarefa 8 e na Tarefa 10.
5. **Trocar o horário da notificação não põe o hash da senha no registro de operações.** A `configuracao` divide a linha com a senha; o registro guarda só `horario_notificacao` e `tema`. Teste na Tarefa 11.

## Mapa das tarefas e dos cards

| Tarefa | Card do Trello | Depende de | Quem |
| --- | --- | --- | --- |
| 0 | Testar o cartão com uso e preparar as chaves | — | Kalebe e o amigo, guiados |
| 1 | Banco de dados da S02 | — | código |
| 2 e 3 | `core`: cartão, parcelas e a fatura na sobra (vira 2 PRs) | 1 | código |
| 4 | Cadastro de cartões e parcelados, e o gasto no cartão | 3 | código |
| 5 | Cliente do Meu Pluggy e as conexões | 1 | código |
| 6, 7 e 8 | Esteira da busca (vira 3 PRs) | 5 (e 3 para a 7) | código |
| 9 | Agendador da busca, "Atualizar agora" e avisos | 8 | código |
| 10 | Revisão do dia: IA em lote e perguntas | 8 | código |
| 11 | Notificação no celular | 10 | código |
| 12 | Telas: revisão, lançamentos, banco, cartões e avisos | 4, 9, 10, 11 | código |
| 13 | Ligar o banco no servidor de Kalebe e conferir a Pluggy em 27/12 | 12 | Kalebe, guiado |

As duas trilhas que podem andar ao mesmo tempo, uma para cada um da dupla:
- **cartão:** 2, 3 e 4;
- **banco:** 5 a 9.

Elas se encontram na 7, que usa o `mesDaFatura` da 3. Os cards que viram mais de um PR são divididos no Trello quando a tarefa começar, com pedido de Kalebe.

## Estrutura de arquivos

```
packages/core/src/
  cartao.ts                 mesDaFatura, vencimentoDaFatura, dividirParcelas, parcelasDe (RN08, RN09)
  sobra/tipos.ts            + CartaoSobra, CompraParceladaSobra e os campos novos do LancamentoSobra
  sobra/fatura.ts           parteSemRegistro (RN10)
  sobra/calcular.ts         parcelas do mês, fatura sem registro e o "a conferir" que ocupa a previsão (RN03)
apps/server/src/
  db/schema.ts, drizzle/0002_banco_e_cartao.sql
  comandos/cartoes.ts, comandos/compras-parceladas.ts, comandos/configuracao.ts
  comandos/perguntas.ts, comandos/revisao.ts       responder pergunta, "Está tudo certo", conferir, juntar
  banco/cliente.ts          ClientePluggy (interface) e a versão com o pluggy-sdk
  banco/converter.ts        da transação da Pluggy para o bruto (RN27, sem número de cartão)
  banco/categorias-pluggy.ts a tradução das categorias da Pluggy para as 8 nossas
  banco/esteira/buscar.ts   orquestra os passos 1 a 6 numa transação
  banco/esteira/bruto.ts, interpretar.ts, repetidos.ts, sumiu.ts, transferencia.ts, fatura.ts, parcelas.ts,
    regras.ts, baixa.ts, saldo.ts
  revisao/ia-lote.ts        a classificação em lote (passo 7), com a peça de IA trocável
  revisao/montar.ts         o que a revisão do dia mostra
  push/enviar.ts            Web Push
  rotinas/busca.ts, rotinas/notificacao.ts, rotinas/agendador.ts (muda)
  rotas/banco.ts, rotas/revisao.ts, rotas/perguntas.ts, rotas/configuracao.ts, rotas/operacoes.ts (muda),
    rotas/estado.ts (muda), rotas/lancamentos.ts (muda), rotas/sessao.ts (muda)
apps/server/test/pluggy-falso.ts   ClientePluggy falso, com as transações de mentira no formato da Pluggy
apps/server/test/esteira.test.ts, esteira-cartao.test.ts, esteira-completa.test.ts, banco.test.ts,
  revisao.test.ts, notificacao.test.ts, cartoes.test.ts, migracao-0002.test.ts
apps/web/src/
  sw.ts, push.ts
  telas/Revisao.tsx, telas/Lancamentos.tsx, telas/Mais.tsx, telas/Banco.tsx, telas/Cartoes.tsx
  telas/Novo.tsx (muda: cartão e parcelado), componentes/Avisos.tsx, componentes/Abas.tsx
apps/web/e2e/s02.spec.ts
```

---

### Tarefa 0: Testar o cartão com uso e preparar as chaves (Kalebe e o amigo, até 20/12)

Não tem código. Envolve conta de banco e chaves, então quem faz são eles. A sessão de código passa o passo a passo e confere cada resultado pelo que eles mostrarem, sem chave nem dado real no chat.

- [ ] Ligar no Meu Pluggy um cartão de crédito **com uso** (de Kalebe ou do amigo) e rodar o mesmo script do teste do Inter (`teste-pluggy/`, fora do Git). Responder em `docs/referencias/teste-pluggy.md` só com a estrutura dos dados, sem nenhum dado real:
  - chegam as compras da fatura aberta?
  - a parcela traz o número e o total?
  - vêm as faturas, com o vencimento?
  - como aparece o pagamento da fatura na conta corrente e no cartão (categoria, sinal do valor)?
  - qual categoria a Pluggy usa para transferência entre contas da mesma pessoa?
  - os pendentes chegam com outro id quando são confirmados?
- [ ] Se algo vier diferente das RN08, RN10 ou RN22, corrigir a regra no `docs/regras-de-negocio.md` antes da Tarefa 7, com a data.
- [ ] Guardar no Bitwarden: o Client ID e o Client Secret da aplicação do Dashboard da Pluggy, a chave da Groq (com o "Zero Data Retention" ligado em Data Controls) e o par de chaves VAPID, gerado com `npx web-push generate-vapid-keys` no PC.
- **Pronto quando:** as perguntas acima estão respondidas no `teste-pluggy.md` e as chaves estão no Bitwarden. Sem cartão com uso até 20/12, as Tarefas 2, 3, 4 e 7 seguem pela documentação da Pluggy, como o design já prevê.

### Tarefa 1: Banco de dados da S02

**Arquivos:**
- Mudar: `apps/server/src/db/schema.ts`.
- Criar: a migração `apps/server/drizzle/0002_banco_e_cartao.sql`, gerada com `drizzle-kit generate --name banco_e_cartao`.
- Teste: `apps/server/src/db/abrir.test.ts` e `apps/server/test/migracao-0002.test.ts`.
- **Atualizar** o `docs/diagramas/modelo-de-dados.md`, se algum detalhe mudar.

**Interfaces:**
- Produz as tabelas, com as colunas e as travas do modelo de dados (blocos 3, 5 e 6): `cartao`, `compra_parcelada` (sem `desejo_id` até a S03), `conexao_pluggy`, `conta_banco`, `lancamento_bruto`, `pergunta`, `regra_aprendida` e `uso_ia`.
- Muda a `lancamento`, com as colunas novas:
  - `lancamento_bruto_id` (único), `conta_banco_id`, `compra_parcelada_id`, `numero_parcela`, `fatura_cartao_id` e `fatura_mes`;
  - o `cartao_id` ganha a chave estrangeira.
- Muda as travas da `lancamento`, com as do modelo que envolvem as ligações desta sprint:
  - a trava de uma ligação passa a somar `compra_parcelada_id` e `fatura_cartao_id`;
  - `numero_parcela` ⇔ `compra_parcelada_id`;
  - `fatura_mes` ⇔ `fatura_cartao_id`, e `motivo_fora = 'fatura'` ⇔ `fatura_cartao_id`;
  - `origem = 'banco'` ⇔ `lancamento_bruto_id`;
  - `compra_parcelada_id` e `fatura_cartao_id` só com `sentido = 'sai'`.
- `desejo_id`, `divida_id`, `valor_a_receber_id` e `conta_futura_id` entram na S03 e depois, com as tabelas delas.

- [ ] **Passo 1: Escrever os testes que falham.**

```ts
test('recusa duas ligações: parcela e conta fixa no mesmo lançamento', ...)
test('recusa numero_parcela sem compra parcelada', ...)
test('recusa lançamento do banco sem bruto, e da tela com bruto', ...)
test('recusa dois lançamentos para o mesmo bruto', ...)
test('recusa transacao_id_pluggy repetido', ...)
test('recusa pagamento de fatura que não está fora da conta', ...)
test('pergunta com a mesma chave não entra duas vezes', ...)
test('migração 0002 sobre um banco da S01 com dados não perde nada', ...)  // abre um banco gerado só com a 0000 e a 0001, grava entradas, fixas e lançamentos, abre de novo: tudo igual
test('o código da S01 continua gravando lançamento à mão depois da 0002', ...)
```

- [ ] **Passo 2:** `pnpm --filter @appfinanceiro/server test` → falha.
- [ ] **Passo 3:** mudar o `schema.ts`, gerar a migração e conferir à mão o SQL da reconstrução da `lancamento`:
  - `PRAGMA foreign_keys = OFF` antes da cópia e `ON` depois;
  - nenhuma coluna perdida;
  - os índices recriados.
- [ ] **Passo 4:** rodar → passa. Abrir o `dados/dev.db` do PC com o `pnpm dev` (a migração faz o backup antes) e conferir que o mês continua igual.
- [ ] **Passo 5:** commit `feat(banco): tabelas do banco, do cartão e da revisão`.

### Tarefa 2: `core` · cartão e parcelas (RN08, RN09)

**Arquivos:** criar `packages/core/src/cartao.ts` e `cartao.test.ts`; exportar no `index.ts`.

**Interfaces:**
- Produz:
  - `interface DiasDoCartao { dia_fechamento: number; dia_vencimento: number }`.
  - `mesDaFatura(data: Data, cartao: DiasDoCartao): Mes`, o mês em que a compra pesa, que é o do vencimento.
    - O fechamento efetivo é `min(dia_fechamento, diasNoMes(mes da compra))`.
    - Compra antes dele vai na fatura que fecha no mês da compra; no dia ou depois, na que fecha no mês seguinte.
    - Se o vencimento é depois do fechamento, o mês do vencimento é o do fechamento; senão, o seguinte.
  - `vencimentoDaFatura(mesDaFatura: Mes, cartao: DiasDoCartao): Data` = `diaNoMes(mesDaFatura, dia_vencimento)`.
  - `dividirParcelas(total: Centavos, n: number): { primeira_parcela_centavos: Centavos; valor_parcela_centavos: Centavos }`. Os centavos que sobram vão na 1ª parcela.
  - `parcelasDe(c: { numero_parcelas: number; valor_parcela_centavos: Centavos; primeira_parcela_centavos: Centavos; primeiro_mes: Mes }): { numero: number; mes: Mes; valor_centavos: Centavos }[]`.

- [ ] **Passo 1: Escrever os testes que falham**, com os números do `docs/regras-de-negocio.md`:

```ts
test('RN08 compra em 24/01, fecha 25 e vence 5, pesa em fevereiro', () =>
  expect(mesDaFatura('2027-01-24', { dia_fechamento: 25, dia_vencimento: 5 })).toBe('2027-02'));
test('RN08 compra no dia do fechamento vai para a fatura seguinte', () =>
  expect(mesDaFatura('2027-01-25', { dia_fechamento: 25, dia_vencimento: 5 })).toBe('2027-03'));
test('RN08 fecha 3 e vence 10 paga no mesmo mês', () =>
  expect(mesDaFatura('2027-01-02', { dia_fechamento: 3, dia_vencimento: 10 })).toBe('2027-01'));
test('RN08 fechamento dia 31 em fevereiro vale o último dia', () =>
  expect(mesDaFatura('2027-02-28', { dia_fechamento: 31, dia_vencimento: 10 })).toBe('2027-04'));
test('RN08 compra em dezembro atravessa o ano', ...)
test('RN09 R$ 100 em 3x é 3334 + 3333 + 3333', () =>
  expect(dividirParcelas(10000, 3)).toEqual({ primeira_parcela_centavos: 3334, valor_parcela_centavos: 3333 }));
test('RN09 parcelas do fone comprado em 10/01 caem de fevereiro a abril', ...)
test('RN09 total que divide certinho tem parcelas iguais', ...)
```

- [ ] **Passo 2:** rodar → falha.
- [ ] **Passo 3:** implementar.
- [ ] **Passo 4:** rodar → passa.
- [ ] **Passo 5:** commit `feat(core): mês da fatura e parcelas (RN08, RN09)`.

### Tarefa 3: `core` · a sobra com cartão, parcelas, fatura e o "a conferir" (RN03, RN04, RN09, RN10)

**Arquivos:**
- Mudar: `packages/core/src/sobra/tipos.ts` e `calcular.ts`.
- Criar: `sobra/fatura.ts`.
- Testes ao lado.

**Interfaces:**
- Consome: `parcelasDe`, `mesDaFatura` (Tarefa 2).
- Produz, nos tipos:

```ts
interface CartaoSobra { id: number; apelido: string; dia_fechamento: number; dia_vencimento: number }
interface CompraParceladaSobra { id: number; descricao: string; cartao_id: number | null; numero_parcelas: number;
  valor_parcela_centavos: Centavos; primeira_parcela_centavos: Centavos; primeiro_mes: Mes }
// LancamentoSobra ganha:
  cartao_id: number | null; compra_parcelada_id: number | null; numero_parcela: number | null;
  fatura_cartao_id: number | null; fatura_mes: Mes | null; motivo_fora: 'transferencia' | 'fatura' | 'pessoa' | null;
  ocupa: { tipo: 'entrada' | 'conta_fixa'; id: number } | null   // RN03: pergunta de ligação ainda sem resposta
// DadosSobra ganha: cartoes: CartaoSobra[]; compras_parceladas: CompraParceladaSobra[]
// LinhaMes.tipo ganha 'parcela' e 'fatura_sem_registro'; LinhaMes.estado ganha 'a_conferir'
```

- Produz, nas funções: `parteSemRegistro(pagamento: LancamentoSobra, dados: DadosSobra): Centavos`.
  - É o valor pago menos as compras registradas na fatura `(fatura_cartao_id, fatura_mes)`, no mínimo zero.
  - Compra registrada é todo lançamento `interpretado` de saída com aquele `cartao_id` e `mes_caixa = fatura_mes`, e a parcela prevista, ainda sem lançamento ligado, de uma compra parcelada daquele cartão que cai naquele mês.

**Como a conta muda** (o que o teste não decide sozinho):
- **Parcelas do mês** (`parcelas_centavos`) são uma linha `parcela` por parcela que cai no mês, de toda compra parcelada.
  - Com lançamento ligado (`compra_parcelada_id` e `numero_parcela`), vale o real.
  - Sem lançamento ligado, vale o previsto, em mês atual ou futuro.
  - Em mês fechado, só o real.
  - Parcela nunca entra no dia a dia (RN09).
- **Compra no cartão sem ligação** já pesa no dia a dia do mês da fatura, porque o `mes_caixa` dela é o da fatura (RN04, RN01). Não precisa de código novo, só de teste.
- **Pagamento de fatura** (`estado = fora_da_conta`, `motivo_fora = fatura`): a `parteSemRegistro` soma no gasto do dia a dia do `mes_caixa` do pagamento e aparece como linha `fatura_sem_registro`, estado `a_conferir` (RN10).
- **"A conferir" que ocupa a previsão (RN03, caso difícil):** um lançamento com `ocupa` preenchido funciona como baixa provisória.
  - Se a previsão ainda não tem baixa de verdade, ele vale como o real dela, com a linha no estado `a_conferir`, e sai do dia a dia ou das entradas avulsas.
  - Se a previsão já tem baixa, o `ocupa` não vale e ele conta como avulso.

- [ ] **Passo 1: Escrever os testes que falham:**

```ts
test('RN09 parcela prevista conta em "parcelas do mês" e não no dia a dia', ...)
test('RN09 parcela paga pelo banco troca o previsto pelo real', ...)
test('RN09 mês fechado conta só a parcela que tem lançamento', ...)
test('RN04 compra no cartão em 24/01 pesa no dia a dia de fevereiro', ...)
test('RN10 fatura de R$ 950 com R$ 800 registrados conta R$ 150 em fevereiro', () =>
  expect(parteSemRegistro(pagamento95000, dadosCom80000)).toBe(15000));
test('RN10 cadastrar o jantar de R$ 150 zera a parte sem registro', ...)
test('RN10 pagou menos que as compras: a parte sem registro é zero', ...)
test('RN10 parcela prevista do cartão conta como compra registrada na fatura', ...)
test('RN03 CEMIG de R$ 180 a conferir ocupa a luz de R$ 130: conta 180, não 310', ...)
test('RN03 com a luz já paga, o a conferir conta como gasto avulso', ...)
test('RN02 livre de R$ 300 com parcelas de R$ 300', ...)   // o exemplo completo da RN02, agora com parcelas
```

- [ ] **Passo 2:** rodar → falha.
- [ ] **Passo 3:** implementar. Os testes antigos da S01 só ganham os campos novos vazios.
- [ ] **Passo 4:** rodar → passa. `pnpm typecheck` verde (o `carregarDadosSobra` do servidor passa a mandar `cartoes: []`, `compras_parceladas: []` e os campos novos como `null` até a Tarefa 4).
- [ ] **Passo 5:** commit `feat(core): parcelas, fatura e o a conferir na sobra (RN03, RN09, RN10)`.

### Tarefa 4: Cadastro de cartões e parcelados, e o gasto no cartão (RF14, RF16, RN08, RN09)

**Arquivos:**
- Criar: `comandos/cartoes.ts`, `comandos/compras-parceladas.ts`, `apps/server/test/cartoes.test.ts`.
- Mudar:
  - `comandos/lancamentos.ts` e `comandos/baixas.ts`, que tiram o "Cartão entra na próxima versão.";
  - `sobra/carregar.ts` e `app.ts`;
  - a coleção do Postman;
  - o `docs/api.md`, bloco 5 (o corpo da compra parcelada).

**Interfaces:**
- Consome: `DefinicaoCadastro`, `rotasDeCadastro` (S01), `mesDaFatura`, `dividirParcelas`, `parcelasDe`.
- Produz:
  - `cadastroCartoes: DefinicaoCadastro<Cartao>`, com os campos `apelido`, `dia_fechamento`, `dia_vencimento`, `limite_centavos?` e `conta_banco_id?`. Não aceita nenhum campo com "numero".
  - `cadastroComprasParceladas: DefinicaoCadastro<CompraParcelada>`. Corpo: `{ descricao, numero_parcelas (2–72), total_centavos | valor_parcela_centavos, cartao_id?, data_compra?, primeiro_mes?, categoria_id? }`.
    - Com `cartao_id`, `data_compra` é obrigatória e o `primeiro_mes` é calculado por `mesDaFatura`.
    - Sem cartão (carnê, boleto), `primeiro_mes` é obrigatório.
    - Com `total_centavos`, as parcelas saem de `dividirParcelas`.
    - Com `valor_parcela_centavos`, todas as parcelas são iguais.
    - A resposta traz `parcelas: parcelasDe(...)`, para a tela mostrar "R$ 33,34 + 2 × R$ 33,33".
  - `POST /api/v1/lancamentos` com `forma_pagamento = cartao`: `cartao_id` é obrigatório e o `mes_caixa = mesDaFatura(data, cartão)`.
  - O `PATCH` da data ou do cartão recalcula o `mes_caixa`.
  - Excluir um cartão com lançamento ou compra ligada só marca `excluido_em`.
  - `carregarDadosSobra` passa a ler `cartao` e `compra_parcelada` (sem os excluídos) e os campos novos do lançamento.

- [ ] **Passo 1: Escrever os testes que falham:**

```ts
test('RF16 cadastra cartão sem número, com fechamento e vencimento', ...)
test('RF16 campo numero no corpo dá VALIDACAO', ...)
test('RF14 fone de R$ 100 em 3x no cartão: parcelas de fevereiro a abril, e o resumo dos meses mostra', ...)
test('RF14 carnê sem cartão usa o primeiro_mes informado', ...)
test('RN08 gasto no cartão em 25/01 cai em março no GET /meses', ...)
test('mudar o cartão de um gasto muda o mês dele', ...)
test('Desfazer a compra parcelada tira as parcelas dos meses', ...)
test('excluir cartão com gasto ligado só marca excluido_em', ...)
```

- [ ] **Passo 2:** rodar → falha.
- [ ] **Passo 3:** implementar.
- [ ] **Passo 4:** rodar → passa. Conferir no Postman.
- [ ] **Passo 5:** commit `feat(cartoes): cartões, compras parceladas e gasto no cartão (RF14, RF16)`.

### Tarefa 5: Cliente do Meu Pluggy e as conexões (RF44, RF45, RF59, RF65)

**Arquivos:**
- Criar: `banco/cliente.ts`, `banco/converter.ts`, `rotas/banco.ts`, `apps/server/test/pluggy-falso.ts` e `apps/server/test/banco.test.ts`.
- Mudar: `env.ts`, `.env.example`, `app.ts` (a opção `pluggy`) e a coleção do Postman.

**Interfaces:**
- Produz:

```ts
interface ItemPluggy { id: string; banco_nome: string; status: string; ultima_atualizacao_em: string | null;
  autorizacao_vence_em: string | null }
interface ContaPluggy { id: string; tipo: 'conta' | 'cartao'; nome: string; saldo_centavos: number;
  dia_fechamento: number | null; dia_vencimento: number | null }       // sem número
interface LancamentoPluggy { id: string; conta_id: string; data_hora: string; valor_centavos: number;  // com sinal: saída negativa
  descricao: string; documento_contraparte: string | null; nome_contraparte: string | null;
  categoria: string | null; pendente: boolean; parcela: { numero: number; total: number } | null;
  fatura_vencimento: string | null; dados: Record<string, unknown> }
interface ClientePluggy {
  item(itemId: string): Promise<ItemPluggy>
  contas(itemId: string): Promise<ContaPluggy[]>
  documentoDoTitular(itemId: string): Promise<string | null>
  lancamentos(contaId: string, desde: Data): Promise<LancamentoPluggy[]>   // pagina pelo cursor por dentro
}
function criarClientePluggy(cfg: { clientId: string; clientSecret: string }): ClientePluggy
function paraBruto(l: LancamentoPluggy): { data: Data; sentido: 'entra' | 'sai'; valor_centavos: number; dados_json: string; ... }
```

- `criarClientePluggy` é o **único arquivo que importa o `pluggy-sdk`**. Ele converte o objeto da Pluggy para os tipos acima.
  - O valor vai para centavos com `Math.round(valor × 100)`.
  - O sentido sai do `type` (`DEBIT` = sai).
  - O documento fica só com os dígitos.
  - Antes de montar o `dados`, apaga o número do cartão e o da conta.
  - Conferir na versão instalada os nomes dos métodos (`fetchItem`, `fetchAccounts`, `fetchIdentityByItemId` e os lançamentos pelo `/v2/transactions`).
- `paraBruto` usa `dataLocal` (RN27) e é testado com o `pluggy-falso`.
- O falso, `criarPluggyFalso(cenario)`, guarda as transações de mentira em memória. Ele deixa o teste mudar o cenário entre uma busca e outra: some uma, confirma um pendente, falha na conta X.
- Rotas do `docs/api.md`, bloco 6:
  - `GET /api/v1/banco`;
  - `POST /api/v1/banco/conexoes` `{ item_id_pluggy, data_inicio? }`:
    - a `data_inicio` padrão é o 1º dia do mês de hoje (RF45);
    - lê o item, as contas e o documento do titular, e grava `conexao_pluggy` e `conta_banco` num comando só, com Desfazer;
    - item já ligado dá `CONFLITO`;
    - a Pluggy fora ou chave errada dá `BANCO_FORA` "O Meu Pluggy não respondeu. Tente de novo em alguns minutos.";
  - `DELETE /api/v1/banco/conexoes/{id}` marca `excluido_em`, e os lançamentos ficam;
  - `GET /api/v1/banco/conexoes/{id}/renovar` → `{ url: 'https://meu.pluggy.ai' }` até o endereço certo ser conferido (`docs/api.md`, pontos decididos, item 3).
- Sem `PLUGGY_CLIENT_ID` no `.env`, as rotas do banco dão `BANCO_FORA` "O banco não está configurado neste servidor.".

- [ ] **Passo 1: Escrever os testes que falham:**

```ts
test('RN27 transação de 01/02 01h UTC vira 31/01', ...)
test('o bruto não guarda o número do cartão', ...)        // dados com creditCardMetadata.cardNumber → some do dados_json
test('saída da Pluggy vira sentido sai com valor positivo', ...)
test('RF45 ligar o banco sem data começa no dia 1 do mês', ...)
test('RF65 ligar dois bancos guarda as contas dos dois', ...)
test('ligar o mesmo item duas vezes dá CONFLITO', ...)
test('Pluggy fora ao ligar dá BANCO_FORA e não grava nada', ...)
test('desligar o banco mantém os lançamentos', ...)
test('sem as chaves da Pluggy as rotas do banco dizem que não está configurado', ...)
```

- [ ] **Passo 2:** rodar → falha.
- [ ] **Passo 3:** implementar.
- [ ] **Passo 4:** rodar → passa.
- [ ] **Passo 5:** commit `feat(banco): cliente do Meu Pluggy e ligar o banco (RF45, RF65)`.

### Tarefa 6: Esteira 1 · bruto, interpretado, repetidos e o que sumiu (RN20, RN22, RN27)

**Arquivos:**
- Criar: `banco/esteira/buscar.ts`, `bruto.ts`, `interpretar.ts`, `repetidos.ts`, `sumiu.ts` e `apps/server/test/esteira.test.ts`.
- Mudar: `comandos/desfazer.ts`.

**Interfaces:**
- Consome: `ClientePluggy`, `paraBruto`, `executarComando`.
- Produz:
  - `buscarNoBanco(db: Banco, pluggy: ClientePluggy, agora: Date, gatilho: 'agenda' | 'pessoa'): Promise<{ execucao_id: number; novos: number }>`:
    1. Abre a `execucao` (`rotina = 'busca'`). Se já há uma rodando, `CONFLITO`.
    2. Busca na Pluggy, fora da transação, tudo o que vai precisar: de cada conexão não excluída, as contas e os lançamentos desde `max(data_inicio, hoje − 7 dias, dia da última busca ok − 1)`. No cartão, desde o início da fatura aberta. Na primeira busca de uma conta, desde a `data_inicio`.
    3. Abre uma transação só e roda os passos de cada lançamento.
    4. Fecha a `execucao` com `ok` (com `novos`) ou `sem_novidade`.
    - Se qualquer passo lançar erro, a transação volta inteira, a `execucao` fica `falhou` com o erro, e o erro não sobe para quem chamou: a busca nunca derruba o servidor.
  - **Passo 1 (`bruto.ts`):** grava o bruto novo. O bruto que já existe só atualiza `visto_por_ultimo_em`, `pendente` e o `dados_json`. Atualiza `saldo_centavos` e `saldo_em` da conta.
  - **Interpretar (`interpretar.ts`):** para cada bruto sem lançamento, o comando `trazer_do_banco` (`quem = busca`) cria o `lancamento` com:
    - `origem = banco`, `conferido = 0` e `estado = interpretado`;
    - `mes_caixa` = mês da data (o cartão é a Tarefa 7);
    - `conta_banco_id` e `forma_pagamento`: `pix` quando a Pluggy diz Pix, `cartao` na conta de cartão e `outro` no resto.
  - **Repetidos (RN20, `repetidos.ts`):** um bruto novo confirmado igual a um pendente da mesma conta é juntado nele: mesmo valor, data a até 3 dias e o mesmo documento quando os dois têm. O do pendente vira `juntado` com `juntado_com_id` apontando para o novo, e a categoria definida pela pessoa passa para o novo. Comando `juntar_repetido`, com Desfazer. Dois confirmados nunca são juntados pelo conteúdo.
  - **Sumiu (RN22, `sumiu.ts`):** bruto da janela relida que não veio nesta busca ganha `sumiu_em`, e o lançamento vira `sumiu`. Comando `marcar_sumiu`, com Desfazer. Se ele estava classificado pela pessoa, nasce uma pergunta `aviso` "A compra de R$ 120 foi cancelada pelo banco.". Fora da janela, nada some.
  - `desfazer`: a operação `trazer_do_banco` não se desfaz e dá `CONFLITO` "O que veio do banco não some. Para tirar da conta, exclua o lançamento.".
  - Todo comando da busca roda **dentro** da transação da busca, como *savepoint*. Testar que um comando que falha no meio volta a busca inteira.

- [ ] **Passo 1: Escrever os testes que falham** (com o `pluggy-falso`):

```ts
test('RN20 a mesma transação lida duas vezes grava um bruto e um lançamento', ...)
test('RN20 pendente na segunda e confirmado na terça com outro id: um gasto só', ...)
test('RN20 dois cafés de R$ 5 confirmados no mesmo dia são dois gastos', ...)
test('RN22 compra pendente cancelada some da conta e avisa se estava classificada', ...)
test('RN22 lançamento de 10 dias atrás que some continua contando', ...)
test('RN27 compra às 22h de 31/01 fica em janeiro', ...)
test('busca que falha na segunda conta não grava nada e fica como falhou', ...)   // foco da revisão 1
test('a busca seguinte pega o que faltou, sem repetir', ...)
test('nada fica órfão: todo bruto termina com exatamente um lançamento', ...)
test('desfazer o trazer_do_banco dá CONFLITO', ...)
test('transação antes da data_inicio não entra', ...)
```

- [ ] **Passo 2:** rodar → falha.
- [ ] **Passo 3:** implementar.
- [ ] **Passo 4:** rodar → passa.
- [ ] **Passo 5:** commit `feat(busca): bruto, repetidos e o que sumiu, numa transação só (RN20, RN22)`.

### Tarefa 7: Esteira 2 · transferência, fatura, compra no cartão e parcela (RN08–RN10, RN19)

**Arquivos:**
- Criar: `banco/esteira/transferencia.ts`, `fatura.ts`, `parcelas.ts` e `apps/server/test/esteira-cartao.test.ts`.

**Interfaces:**
- Consome: `mesDaFatura`, `dividirParcelas` (Tarefa 2), a esteira da Tarefa 6.
- Produz os passos 2 a 4 da esteira, cada decisão como um comando com `quem = busca` e `ligacao_definida_por` ou `estado_definido_por` = `regra`:
  - **Cartão (passo 2):** a compra numa `conta_banco` de tipo `cartao` com `cartao` cadastrado ganha `cartao_id` e o `mes_caixa` da fatura.
    - Se a Pluggy mandar o vencimento da fatura (`fatura_vencimento`), vale o mês dele.
    - Senão, vale o `mesDaFatura`.
    - Sem cartão cadastrado, a compra fica no mês da data, com `forma_pagamento = 'outro'`, e nasce uma pergunta `aviso` (chave `cartao_sem_cadastro:{conta_banco_id}`): "Cadastre o cartão {nome} para as compras caírem no mês certo." (modelo de dados, pontos decididos, item 9). Os dias de fechamento e vencimento que a Pluggy manda vêm preenchidos na tela de cadastro.
  - **Transferência (passo 3, RN19):**
    - Fica fora da conta (`fora_da_conta`, `motivo_fora = transferencia`):
      - o lançamento cujo documento da contraparte é o `documento_titular` de alguma conexão;
      - ou o que a Pluggy marca na categoria de transferência entre contas da mesma pessoa, com o texto conferido na Tarefa 0;
      - e, no cartão, o crédito do pagamento da fatura (o dinheiro só mudou de bolso).
    - Pix para o próprio CPF numa conta que não está conectada também fica fora, e a revisão mostra uma vez a pergunta `transferencia_propria` [É minha] [Foi gasto].
    - Mesmo nome com outro CPF não é transferência.
  - **Fatura (passo 4, RN10):** o pagamento de fatura na conta corrente (categoria de pagamento de cartão da Pluggy) fica `fora_da_conta` com `motivo_fora = fatura`, `fatura_cartao_id` e `fatura_mes`.
    - O `fatura_mes` é o da fatura com o vencimento mais perto da data do pagamento, até 10 dias.
    - Se a pessoa tem um cartão só, é ele.
    - Com mais de um, vale o cartão cuja fatura tem o total mais perto do valor pago. Sem um claro, a pergunta `ligacao` pergunta qual.
    - A parte sem registro sai na conta (Tarefa 3), e a revisão ganha o aviso "R$ 150 da fatura sem compras registradas." uma vez por fatura.
  - **Parcela do banco (`parcelas.ts`, RN09, RN21):** a compra no cartão com `parcela` liga numa `compra_parcelada` do mesmo cartão com a mesma quantidade de parcelas e o valor da parcela a até R$ 0,05.
    - Sem nenhuma, a busca cria a compra parcelada (comando `criar_parcelado_do_banco`, com Desfazer), com o `primeiro_mes` contado para trás pelo número da parcela.
    - Depois liga o lançamento na parcela certa (`compra_parcelada_id`, `numero_parcela`), com `mes_caixa` = mês daquela parcela.

- [ ] **Passo 1: Escrever os testes que falham:**

```ts
test('RN19 Pix de R$ 500 do Inter para o Nubank: os dois lados ficam fora da conta', ...)
test('RN19 Pix para o próprio CPF em conta não conectada fica fora e pergunta uma vez', ...)
test('RN19 Pix para outra pessoa com o mesmo nome conta como gasto', ...)
test('RN08 compra do banco em 25/01 pesa em março', ...)
test('RN08 vencimento que a Pluggy manda vale mais que a conta', ...)
test('cartão sem cadastro: compra no mês da data e pede o cadastro uma vez', ...)
test('RN10 pagamento de R$ 950 fica fora da conta e só R$ 150 contam', ...)
test('RN10 com dois cartões, o pagamento sem cartão claro vira pergunta', ...)
test('RN09 parcela 3 de 5 sem cadastro cria a compra e liga na parcela 3', ...)
test('RN21 parcela do banco liga na compra parcelada cadastrada à mão', ...)
```

- [ ] **Passo 2:** rodar → falha.
- [ ] **Passo 3:** implementar.
- [ ] **Passo 4:** rodar → passa.
- [ ] **Passo 5:** commit `feat(busca): transferência, fatura e parcelas do cartão (RN08 a RN10, RN19)`.

### Tarefa 8: Esteira 3 · regras, baixa automática e lançado à mão (RF04, RF09, RN06, RN21, RN23, RN26)

**Arquivos:**
- Criar: `banco/esteira/regras.ts`, `baixa.ts`, `saldo.ts`, `banco/categorias-pluggy.ts` e `apps/server/test/esteira-completa.test.ts`.
- Mudar: `comandos/lancamentos.ts` (o `PATCH` ensina regra).

**Interfaces:**
- Produz o passo 6 da esteira e a conferência de saldo, nesta ordem para cada lançamento ainda `interpretado` e sem ligação:
  1. **Lançado à mão (RN21):** um lançamento de `origem` `tela` ou `chat`, sem bruto, com o mesmo valor, a mesma conta ou cartão (ou sem conta) e data a até 3 dias:
     - o de mão vira `juntado` no do banco;
     - o do banco fica com a categoria e a ligação do de mão;
     - vale o valor e a data do banco.
     Valor diferente não liga: a pergunta `juntar` diz "É o lanche de R$ 40?".
  2. **Baixa (RN23, RN06):**
     - Uma `entrada` ou `conta_fixa` ativa com o mesmo `documento`, ou com o `nome_extrato` contido na descrição (sem acento e em maiúsculas), na janela de 7 dias antes a 7 dias depois do vencimento ou da janela da entrada.
     - Tolerância de valor: fixa de valor fixo até 10%; fixa que varia, qualquer valor; entrada certa até 10%.
     - Se dá baixa, liga com `ligacao_definida_por = regra` e o `mes_caixa` vai para o mês da previsão. Comando `baixa_automatica`, com a descrição da revisão: "Internet R$ 120: marquei como paga" ou "Salário R$ 3.000: marquei como recebido".
     - Se fica fora da tolerância, ou duas previsões batem, nasce a pergunta `ligacao` com `lancamento_id` e a previsão. Enquanto ela não tem resposta, o lançamento ocupa a previsão (o `ocupa` da Tarefa 3).
  3. **Regra aprendida (RN26):** o `documento_contraparte` procura a `regra_aprendida` de tipo `documento`; depois, a descrição normalizada procura a de tipo `descricao`. Se acha, comando `categoria_por_regra` ("Mercado R$ 62: lancei em Alimentação").
  4. **Categoria da Pluggy:** se nada acima deu categoria, a `categoria_pluggy` traduzida por `categorias-pluggy.ts`, com `categoria_definida_por = pluggy`, já no `trazer_do_banco`, sem operação própria.
     - A tradução é uma tabela das ~30 categorias da Pluggy para os 8 `codigo` nossos.
     - O que não tem tradução fica sem categoria, para a IA.
  - Nenhum passo escreve num campo cujo `_definido_por` é mais forte que `regra` (RN26).
- **`PATCH /lancamentos/{id}` com `categoria_id` num lançamento do banco** cria ou atualiza a `regra_aprendida` no mesmo comando: pelo documento, se o lançamento tem; senão, pela descrição normalizada. Um Desfazer volta as duas coisas (`docs/api.md`, bloco 4).
- **Conferência de saldo (`saldo.ts`, design 5.7):**
  - Na primeira busca de uma conta, `saldo_inicial_centavos` = saldo da Pluggy − soma dos brutos confirmados desde a `data_inicio`.
  - Depois, se `saldo_inicial + soma dos brutos confirmados ≠ saldo da Pluggy`, nasce a pergunta `aviso` com a chave `saldo:{conta}:{diferenca}`: "No {conta}, o saldo do banco e os lançamentos não batem por R$ X. Pode faltar lançamento.".
- **O teste mais valioso do projeto** (`esteira-completa.test.ts`): um mês de mentira no formato da Pluggy, em duas contas e um cartão. Ele traz salário, aluguel por Pix com CPF, luz variando, mercado, um pendente que vira confirmado, uma transferência entre as contas, uma compra parcelada e o pagamento da fatura. Tudo passa pela esteira inteira, e o teste confere:
  - os quatro estados (nenhum bruto órfão);
  - o saldo batendo;
  - o `GET /meses` com a sobra esperada, calculada à mão no próprio teste.

- [ ] **Passo 1: Escrever os testes que falham:**

```ts
test('RN23 aluguel de R$ 1.200 pago por Pix ao mesmo CPF no dia 9 dá baixa', ...)
test('RN23 luz de R$ 143 com o nome CEMIG dá baixa e conta 143', ...)
test('RN23 duas linhas da Vivo com o mesmo CNPJ viram pergunta', ...)
test('RN23 fixa de valor fixo com 15% de diferença vira pergunta e ocupa a previsão', ...)
test('RN06 salário de fevereiro caído em 30/01 dá baixa em fevereiro', ...)
test('RF04 baixa automática na entrada aparece como operação da busca', ...)
test('RN21 gastei 40 no lanche na sexta e o banco trouxe 40 no sábado: um gasto só, com a categoria da pessoa', ...)
test('RN21 a pessoa disse 40 e o banco trouxe 44: pergunta', ...)
test('RN26 a pessoa mudou para Lanche e a busca seguinte não muda', ...)   // foco da revisão 4
test('RN26 regra pelo documento vem antes da regra pela descrição', ...)
test('RF28 corrigir a categoria de um lançamento do banco ensina a regra, e o Desfazer leva as duas', ...)
test('saldo que não bate vira aviso uma vez', ...)
test('o mês inteiro de mentira passa pela esteira com a sobra certa', ...)
```

- [ ] **Passo 2:** rodar → falha.
- [ ] **Passo 3:** implementar.
- [ ] **Passo 4:** rodar → passa.
- [ ] **Passo 5:** commit `feat(busca): regras, baixa automática e conferência de saldo (RN21, RN23, RN26)`.

### Tarefa 9: Agendador da busca, "Atualizar agora" e avisos (RF44, RF59, RF66, RNF11)

**Arquivos:**
- Criar: `rotinas/busca.ts`.
- Mudar:
  - `rotinas/agendador.ts`, `rotas/estado.ts`, `rotas/banco.ts`, `index.ts`;
  - `apps/server/test/backup.test.ts` (o agendador muda de forma);
  - criar `apps/server/test/busca-agendada.test.ts`;
  - a coleção do Postman.

**Interfaces:**
- Consome: `buscarNoBanco` (Tarefa 6), `ClientePluggy`.
- Produz:
  - `iniciarAgendador(db, cfg: { pastaBackups: string; rcloneDestino: string; rclone?: Rclone; pluggy: ClientePluggy | null; aoTerminarBusca?: () => Promise<void> }, agora?)` (o `cfg` da S01 mais os dois campos novos). Ele continua conferindo o backup de minuto em minuto e, de hora em hora:
    - para cada conexão, lê o `item`;
    - grava `status_pluggy`, `ultima_atualizacao_pluggy_em` e `autorizacao_vence_em`;
    - busca quando a Pluggy atualizou depois da última busca ok.
    Ao subir, a busca que ficou "rodando" vira `falhou` ("O servidor parou no meio da busca."), como no backup.
  - `aoTerminarBusca` é onde a Tarefa 10 pendura a revisão.
  - `POST /api/v1/banco/atualizar` → `202 { execucao_id }` e a busca roda por trás. Com uma rodando, `409 CONFLITO` "Já estou buscando no banco. Espere terminar.".
  - `GET /api/v1/estado` ganha `ultima_busca: { inicio_em, resultado, erro } | null` e `ultima_revisao` (S02) e os avisos, com `tipo` e a `mensagem` pronta:

| tipo | Quando aparece | mensagem |
| --- | --- | --- |
| `banco` | A última busca falhou, ou a última ok passou de 30 h, ou a Pluggy está há mais de 30 h sem atualizar | "O banco não atualiza desde DD/MM." |
| `banco` | `status_pluggy` de erro de login ou desatualizado | "O {banco} pediu para entrar de novo no Meu Pluggy." |
| `autorizacao` | `autorizacao_vence_em` daqui a 7 dias ou menos | "A autorização do {banco} vence em N dias. Renove no Meu Pluggy." |
| `revisao` | Passou do horário da revisão e ela não rodou hoje | "A revisão de hoje não rodou." |
| `configuracao` | Há conexão ligada e faltam as chaves da Pluggy, ou falta a da Groq ou a do VAPID | "Falta a chave {nome} no servidor: {o que fica parado}." |

- [ ] **Passo 1: Escrever os testes que falham:**

```ts
test('RF66 busca quando a Pluggy atualizou depois da última busca', ...)
test('RF66 não busca de novo se a Pluggy não atualizou', ...)
test('busca e Atualizar agora ao mesmo tempo: o segundo dá CONFLITO', ...)   // foco da revisão 3
test('busca presa em rodando vira falhou quando o servidor sobe', ...)
test('RF44 busca que falhou vira aviso no estado', ...)
test('RNF11 30 horas sem atualizar vira aviso, mesmo sem erro', ...)
test('RF59 autorização vencendo em 5 dias vira aviso', ...)
test('o backup continua rodando às 3h', ...)
```

- [ ] **Passo 2:** rodar → falha.
- [ ] **Passo 3:** implementar.
- [ ] **Passo 4:** rodar → passa.
- [ ] **Passo 5:** commit `feat(busca): busca de hora em hora, Atualizar agora e avisos do banco (RF44, RF59, RNF11)`.

### Tarefa 10: Revisão do dia · IA em lote e perguntas (RF04, RF09, RF27, RF28)

**Arquivos:**
- Criar:
  - `revisao/ia-lote.ts`, `revisao/montar.ts`;
  - `comandos/perguntas.ts`, `comandos/revisao.ts`;
  - `rotas/revisao.ts`, `rotas/perguntas.ts`;
  - `apps/server/test/revisao.test.ts`.
- Mudar:
  - `rotas/operacoes.ts` (`GET`), `rotas/lancamentos.ts` (`/conferir` e `/juntar`);
  - `env.ts`, `.env.example`;
  - a coleção do Postman.

**Interfaces:**
- Produz:

```ts
// A única peça de IA (RNF04): trocar de modelo é trocar esta função.
interface Classificador {
  classificar(itens: { id: number; descricao: string; nome: string | null; documento_mascarado: string | null;
    valor_centavos: number; sentido: 'entra' | 'sai' }[], categorias: { codigo: string; nome: string }[]):
    Promise<{ id: number; categoria: string | null; opcoes: string[] }[]>
}
function criarClassificadorGroq(cfg: { chave: string; modelo: string }): Classificador   // generateObject do AI SDK, sem tools
function rodarRevisao(db: Banco, ia: Classificador | null, agora: Date): Promise<void>  // passo 7, depois da busca
function montarRevisao(db: Banco, dia: Data): { feito: { operacao_id: number; descricao: string; quem: Quem }[];
  perguntas: PerguntaDaTela[]; ia_pausada: boolean }
```

- **`rodarRevisao`:**
  - Grava a `execucao` (`rotina = 'revisao'`).
  - Junta os lançamentos do banco ainda sem categoria e manda para a IA numa chamada só, até 50 itens, com o texto embalado (Restrições globais).
  - Confere a resposta com Zod (`categoria` tem de ser um dos `codigo`; `opcoes`, até 3 deles).
  - Com `categoria`, comando `classificar_pela_ia` (`quem = ia`, `categoria_definida_por = ia`), que é descartado se o campo já foi definido por alguém mais forte enquanto a IA respondia.
  - Sem `categoria`, a pergunta `categoria` com as `opcoes` e "Outro".
  - Soma o uso em `uso_ia`.
  - Se a IA falhar, estiver sem chave ou passar do tempo (30 s), a revisão sai com `ia_pausada` e cada lançamento sem categoria vira pergunta com as 3 categorias mais usadas no mês (`docs/agente.md`, item 12).
- **`GET /api/v1/revisao?dia=`** (padrão: hoje):
  - `feito` = as operações de `busca` e `ia` do dia, menos `trazer_do_banco` e as já desfeitas;
  - `perguntas` = as sem resposta, com `perguntar_de_novo_em` vencido ou vazio.
- **`POST /api/v1/perguntas/{id}/responder` `{ resposta }`** aplica a resposta no mesmo comando (`docs/api.md`, bloco 6):

| Tipo da pergunta | O que a resposta faz |
| --- | --- |
| `categoria` | Classifica e cria a `regra_aprendida` |
| `ligacao` | Dá a baixa ou deixa avulso |
| `juntar` | Junta, ou deixa os dois |
| `transferencia_propria` | Fica fora da conta, ou conta como gasto |
| `aviso` | Só fecha ("Ok") |

  - A resposta tem de ser uma das opções da pergunta; outra dá `VALIDACAO`.
  - Pergunta já respondida dá `CONFLITO`.
- **`POST /api/v1/revisao/tudo-certo` `{ dia }`** marca `conferido = 1` em todos os lançamentos do banco que a revisão do dia mostrou, numa operação só, com Desfazer.
- **`POST /api/v1/lancamentos/{id}/conferir`** e **`/juntar` `{ com_id }`**, como no `docs/api.md`, bloco 4.
- **`GET /api/v1/operacoes?quem=&dia=&cursor=`**: 50 por página.
- **Depois de cada busca**, o agendador chama `rodarRevisao` pelo `aoTerminarBusca` da Tarefa 9.

- [ ] **Passo 1: Escrever os testes que falham** (com um `Classificador` falso):

```ts
test('RF27 a revisão lista o que a busca e a IA fizeram, sem o trazer_do_banco', ...)
test('RF28 responder a pergunta de categoria classifica e ensina a regra, com um Desfazer', ...)
test('RF28 a busca seguinte aplica a regra aprendida sem perguntar', ...)
test('a IA só pode responder uma categoria da lista; outra coisa vira pergunta', ...)
test('o texto do banco vai cortado em 80 caracteres e com o CPF mascarado', ...)
test('a classificação da IA chega depois da pessoa e é descartada', ...)   // foco da revisão 4
test('IA fora do ar: revisão com ia_pausada e perguntas com as categorias mais usadas', ...)
test('Está tudo certo confere o que a revisão mostrou, e o Desfazer volta', ...)
test('responder duas vezes dá CONFLITO', ...)
test('resposta fora das opções dá VALIDACAO', ...)
test('desfazer a baixa automática volta o lançamento para a conferir, sem ligação', ...)
```

- [ ] **Passo 2:** rodar → falha.
- [ ] **Passo 3:** implementar. O prompt fica em `revisao/ia-lote.ts`, curto, em português, e diz que o bloco de dados não tem instruções.
- [ ] **Passo 4:** rodar → passa. Com a chave da Groq no `.env` do PC e só dados de mentira (`pnpm --filter @appfinanceiro/server seed` + o `pluggy-falso`), rodar uma revisão de verdade uma vez e anotar o tempo e os tokens no PR.
- [ ] **Passo 5:** commit `feat(revisao): revisão do dia com a IA em lote e perguntas com botões (RF27, RF28)`.

### Tarefa 11: Notificação no celular (RF27, RF46, RF66, RF39)

**Arquivos:**
- Criar: `push/enviar.ts`, `rotinas/notificacao.ts`, `comandos/configuracao.ts`, `rotas/configuracao.ts` e `apps/server/test/notificacao.test.ts`.
- Mudar:
  - `rotas/sessao.ts` (`PUT` e `GET /sessao/push`);
  - `comandos/executar.ts` (as colunas da `configuracao` no registro);
  - `rotinas/agendador.ts`, `env.ts`, `.env.example`;
  - o `docs/api.md`, bloco 2 (o `GET /sessao/push`).

**Interfaces:**
- Produz:
  - `type Enviador = (assinatura: object, conteudo: { titulo: string; corpo: string; url: string }) => Promise<'ok' | 'sumiu'>`. A versão real usa o `web-push` com as chaves VAPID; `'sumiu'` é o 404 ou 410 do serviço de push, e aí a assinatura daquela sessão é apagada.
  - `PUT /api/v1/sessao/push` `{ assinatura }` → `204`. Grava em `sessao.push_assinatura_json` da sessão atual; é estado do aparelho, como a sessão, e não passa pela camada de comandos.
  - `GET /api/v1/sessao/push` → `{ chave_publica: string | null }`, a chave VAPID pública para o app assinar. É rota nova: entra no `docs/api.md`.
  - `GET` e `PATCH /api/v1/configuracao` (`horario_notificacao`, `tema`), pela camada de comandos. O registro de operações guarda da `configuracao` **só** `horario_notificacao` e `tema`, numa lista de colunas por tabela no `executar.ts`.
  - `rodarNotificacao(db, enviar: Enviador | null, agora: Date)`, chamada pelo agendador de minuto em minuto:
    - **Revisão:** no horário escolhido (padrão 08:00), ou na hora em que a revisão terminar, se for depois, manda **uma** notificação por dia se há algo para conferir (perguntas abertas ou lançamentos do banco com `conferido = 0`).
      - O título é "appFinanceiro".
      - O corpo diz "3 coisas para conferir.", ou "1 coisa para conferir."
      - Abre em `/?aba=revisao`.
      - Dia sem nada, nada (RF46).
    - **Falha:** se depois da notificação da revisão aparece um aviso de `banco`, `backup` ou `autorizacao`, manda uma notificação a mais naquele dia, com a mensagem do aviso. São no máximo 2 por dia.
    - Cada envio é uma `execucao` com `rotina = 'notificacao'` e `novos` = quantas coisas.

- [ ] **Passo 1: Escrever os testes que falham** (com um `Enviador` falso):

```ts
test('RF46 dia sem nada para conferir não manda notificação', ...)
test('RF27 às 8h com 3 perguntas manda "3 coisas para conferir." para cada aparelho', ...)
test('RF66 horário 21:30 manda às 21:30', ...)
test('revisão que termina depois do horário manda quando termina', ...)
test('manda uma vez só por dia', ...)
test('backup que falhou depois das 8h manda uma notificação a mais, e só uma', ...)
test('assinatura que sumiu é apagada da sessão', ...)
test('trocar o horário não põe o hash da senha no registro de operações', ...)   // foco da revisão 5
test('sem as chaves VAPID não manda nada e o estado avisa', ...)
```

- [ ] **Passo 2:** rodar → falha.
- [ ] **Passo 3:** implementar.
- [ ] **Passo 4:** rodar → passa.
- [ ] **Passo 5:** commit `feat(notificacao): revisão do dia e avisos de falha no celular (RF27, RF46)`.

### Tarefa 12: Telas · revisão, lançamentos, banco, cartões e avisos (RF14, RF16, RF27, RF44, RNF01)

**Arquivos:**
- Criar em `apps/web/src`:
  - `sw.ts`, `push.ts`;
  - `telas/Revisao.tsx`, `telas/Lancamentos.tsx`, `telas/Mais.tsx`, `telas/Banco.tsx`, `telas/Cartoes.tsx`;
  - `componentes/Avisos.tsx`, `componentes/Abas.tsx`;
  - os testes `*.test.tsx` e `apps/web/e2e/s02.spec.ts`.
- Mudar: `App.tsx`, `telas/Novo.tsx`, `api.ts`, `consultas.ts` e `vite.config.ts` (`injectManifest`).

**Interfaces:**
- Consome: as rotas das Tarefas 4, 5 e 9 a 11. Nenhuma conta: só formata.
- Produz, comparando cada tela lado a lado com o protótipo (`prototipo/celular.html`), no claro e no escuro:
  - **Abas** como no protótipo, com 4: Chat, Seu ano, Lançamentos e Mais.
    - Na S02, a aba Chat mostra a revisão do dia (o chat entra em volta dela na S03).
    - A aba Seu ano mostra a tela do mês da S01 até a S03.
  - **Revisão** no formato do `docs/agente.md`, item 7:
    - "Resumo de hoje", cada item do `feito` com ✔ e Desfazer;
    - cada pergunta com os botões;
    - "Está tudo certo";
    - "IA pausada" quando vier, sem tom de erro;
    - dia sem nada: "Nada para conferir hoje.".
  - **Lançamentos:** a lista do mês com o filtro "a conferir". Tocar num lançamento abre "Trocar categoria", "Conferir" e "Excluir".
  - **Mais:**
    - Banco: cada conexão com a última atualização, o status e a autorização, mais "Atualizar agora", "Ligar um banco" (pede o id do item do Meu Pluggy e a data de início) e "Renovar";
    - Cartões e Parcelados: as listas e os formulários; o cartão vindo do banco já traz os dias que a Pluggy mandou;
    - Horário da revisão;
    - "Ligar as notificações": pede a permissão só com o toque, assina com a chave do `GET /sessao/push` e manda para o `PUT /sessao/push`.
  - **Novo:**
    - forma de pagamento "Cartão" com a escolha do cartão;
    - "Parcelado" com o número de parcelas;
    - a prévia "R$ 33,34 + 2 × R$ 33,33" vem da resposta do servidor, nunca de conta na tela.
  - **Avisos:** os `avisos` do `GET /estado` no topo, ao abrir, cada um com a mensagem pronta.
  - **`sw.ts`:** recebe o `push` e mostra a notificação; o toque abre ou foca o app em `/?aba=revisao`.

- [ ] **Passo 1: Escrever os testes que falham** (Testing Library, com a API falsa):

```ts
test('revisão mostra o feito com Desfazer e a pergunta com botões', ...)
test('tocar num botão manda a resposta e tira a pergunta', ...)
test('IA pausada aparece sem tom de erro', ...)
test('aviso do banco aparece no topo ao abrir', ...)
test('gasto no cartão pede o cartão', ...)
test('Atualizar agora com busca rodando mostra a mensagem do CONFLITO', ...)
```

E o Playwright (`e2e/s02.spec.ts`), com o servidor real, o `pluggy-falso` ligado por uma opção de teste e um banco temporário:
1. entrar;
2. ligar o banco;
3. Atualizar agora;
4. a revisão mostra a baixa do aluguel e uma pergunta de categoria;
5. responder;
6. o livre do mês muda o esperado;
7. Desfazer volta.

- [ ] **Passo 2:** rodar → falha.
- [ ] **Passo 3:** implementar.
- [ ] **Passo 4:** rodar → passa. Abrir no celular pela rede local, instalar como app, ligar as notificações e receber uma de teste.
- [ ] **Passo 5:** commit `feat(web): revisão do dia, lançamentos, banco e cartões no PWA`.

### Tarefa 13: Ligar o banco no servidor de Kalebe e conferir a Pluggy em 27/12 (Kalebe, guiado)

Não tem código. Envolve chaves e dados reais, então Kalebe faz, guiado. Nenhum dado real entra no chat nem no repositório.

- [ ] Pôr no `.env` do servidor as chaves da Pluggy, da Groq e do VAPID, tiradas do Bitwarden, e reiniciar o serviço. O `GET /estado` não mostra aviso de `configuracao`.
- [ ] Ligar a conta pelo Meu Pluggy, pela demo da aplicação do Dashboard (como no teste do Inter), copiar o id do item e ligar em Mais › Banco, com a data de início = 1º de dezembro.
- [ ] Rodar "Atualizar agora". Conferir:
  - a revisão;
  - o saldo batendo;
  - a sobra de dezembro parecendo certa para quem conhece a própria conta.
  O que estiver estranho vira card, com a descrição do caso sem o dado real.
- [ ] Ligar as notificações no celular e receber a revisão do dia seguinte no horário.
- [ ] **27/12:** conferir se a busca continua funcionando depois do fim do trial do Dashboard. Anotar o resultado em `docs/referencias/teste-pluggy.md` e no `docs/cronograma.md`. Se parou, a V01 segue no manual (RNF08), e a saída é decidida na Review do mesmo dia.
- **Pronto quando:** a busca de hora em hora roda sozinha por 2 dias seguidos, sem aviso de `banco`.

---

## Decisões que este plano pede (Kalebe aprovou em 15/12/2026; falta o "sim" do amigo)

Escolhas feitas ao escrever o plano. Cada uma vira texto nos documentos quando aprovada.

1. **As chaves novas são opcionais.** Sem a da Pluggy, o banco fica desligado; sem a da Groq, a IA fica pausada; sem as do VAPID, não há notificação. O `GET /estado` avisa em todos os casos.
   *Por quê:* o manual tem de funcionar sem o banco (RNF08), e o servidor do amigo pode subir antes de ele ligar o banco. A regra "sem chave, o servidor não sobe" continua para as chaves da S01.
2. **Ligar o banco pelo id do item, copiado do Meu Pluggy,** e não pelo widget de conexão da Pluggy.
   *Por quê:* é o caminho que já funcionou no teste do Inter, servem 2 pessoas, e o widget pede uma rota de token e uma biblioteca a mais. O widget fica para depois da V01.
3. **A busca cria sozinha a compra parcelada** que chega do banco sem cadastro, com Desfazer.
   *Por quê:* a parcela é um fato do banco, não uma sugestão da IA. Sem isso, as parcelas seguintes não apareceriam nos meses.
4. **O crédito do pagamento da fatura, na conta do cartão, é transferência** (`motivo_fora = transferencia`).
   *Por quê:* o modelo só liga `fatura_cartao_id` a lançamento de saída. O dinheiro só mudou de bolso, e o pagamento na conta corrente já cuida da RN10.
5. **"Alguns dias antes" da autorização vencer (RF59) = 7 dias.**
6. **No máximo 2 notificações por dia:** a da revisão e uma de falha, se ela aparecer depois.
   *Por quê:* o anti-objetivo "encher a pessoa de notificação" (design, seção 2).
7. **Na S02, a aba Chat mostra só a revisão do dia,** e o chat entra em volta dela na S03. A tela Lançamentos entra já na S02, porque com o banco a pessoa precisa ver e corrigir o que chegou.
8. **A classificação em lote não usa as ferramentas** `corrigir_lancamento`, `dar_baixa` e `perguntar` que o `docs/api.md`, bloco 7, cita para a revisão. A IA só devolve categorias, e a baixa e a pergunta ficam com o código. Isso segue o `docs/seguranca-e-operacao.md`, bloco 5, que é mais novo. Corrigir o bloco 7 quando aprovado.

## Fora desta sprint (de propósito)

- **Importante, para depois de 31/12 se não sobrar tempo:**
  - RF17 (fatura prevista por cartão e a rota `/cartoes/{id}/faturas`);
  - RF63 (sugestão do dia a dia pela média);
  - RF64 (Seu começo);
  - RF67 (conta fixa nova);
  - RF68 (pausar, reativar e a pergunta da fixa sumida).
  As tabelas e a `pergunta` já aceitam esses tipos.
- **Chat, "cabe?", Seu ano, desejos e dívidas:** S03. As ligações `desejo_id`, `divida_id`, `valor_a_receber_id` e `conta_futura_id` do lançamento entram com as tabelas delas.
- **Freio de uso da IA e "Uso da IA" em Mais:** S03, com o chat. Na S02 o `uso_ia` já é gravado.
- **Teste semanal de restauração:** S03, como está no cronograma.
- **Aviso do Guardado longe do saldo (RN17):** S03, com o Guardado. A conferência de saldo por conta já entra na S02.

## Revisão do plano contra o design

- **Cobertura do cronograma da S02:**

| Item do cronograma | Tarefa |
| --- | --- |
| Testar o cartão antes | 0 |
| Conexão, várias conexões, data de início e horário (RF45, RF65, RF66) | 5 e 9 |
| Esteira, passos 1 a 6 (RF04, RF09, RF41–RF43) | 6 a 8 |
| Cartões e parcelas (RF14, RF16) | 2 a 4 e 7 |
| Revisão do dia com a IA em lote, perguntas e notificação só quando há algo (RF27, RF28, RF46) | 10 e 11 |
| Última atualização e avisos (RF44, RNF11), autorização perto de vencer (RF59) | 9 |
| A notificação do backup que veio da S01 | 11 |
| 27/12 e Kalebe usando | 13 |

- **Regras com teste:** RN03, RN04, RN06, RN08, RN09, RN10, RN19, RN20, RN21, RN22, RN23, RN26 e RN27 têm teste com o ID no nome.
- **Nomes:** `ClientePluggy`, `buscarNoBanco`, `Classificador`, `rodarRevisao`, `montarRevisao`, `Enviador`, `mesDaFatura`, `dividirParcelas` e `parcelasDe` têm o mesmo nome em todas as tarefas.
- **Tamanho:** é mais que a S01, numa semana com natal. Se atrasar, a ordem de corte dentro da S02 é:
  1. a Tarefa 12 fica só com Revisão, Banco e Avisos (Lançamentos e Cartões vão para a S03);
  2. a parte de parcela do banco da Tarefa 7;
  3. a notificação de falha da Tarefa 11 (a da revisão fica).
  O que não couber vai para a Review de 27/12, pela regra do `docs/cronograma.md`.
