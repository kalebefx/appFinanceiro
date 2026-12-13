# Plano da S01 · Esqueleto no ar e a conta da sobra

> **Para quem executa:** use superpowers:executing-plans, tarefa por tarefa, seguindo a skill `.claude/skills/appfinanceiro-dev`. Cada tarefa é um card do Trello, uma branch e um PR. Os passos usam caixas (`- [ ]`) para acompanhar.

**Meta (14/12 → 20/12):** entrar pelo celular, lançar à mão e ver a sobra do mês certa.

**Arquitetura:** monorepo pnpm. `packages/core` tem a conta da sobra como função pura, sem banco e sem relógio (recebe `hoje`). `apps/server` (Hono + Drizzle + SQLite) carrega os dados, chama o `core` e muda dados só pela camada de comandos. `apps/web` (React + Vite, PWA) só mostra o que o servidor devolve.

**Stack:** TypeScript estrito, pnpm, Node 24 LTS, Hono, Zod, Drizzle + better-sqlite3, @node-rs/argon2, React + Vite + vite-plugin-pwa, TanStack Query, Vitest + Testing Library, Playwright, GitHub Actions, Caddy, rclone.

**Spec:** `docs/superpowers/specs/2026-12-12-v01-design.md` (seções 5.3 e 5.7), com `docs/regras-de-negocio.md` (RN01–RN05, RN13, RN14, RN24, RN27, RN28), `docs/diagramas/modelo-de-dados.md` (blocos 1, 2, 4 e 6), `docs/api.md` (blocos 1 a 5 e 8), `docs/seguranca-e-operacao.md` (blocos 1 a 4) e `docs/processo.md` (blocos 3 e 4).

## Restrições globais

- Dinheiro em centavos inteiros (`number`, sempre `Number.isInteger`), nome terminando em `_centavos`. Nunca `float` para dinheiro.
- Datas `AAAA-MM-DD` no dia de São Paulo; mês `AAAA-MM`. "Hoje" vem de `hojeEmSaoPaulo(new Date())`, nunca de `new Date().toISOString()`.
- Nomes de tabela, coluna e campo da API em português sem acento, iguais ao modelo de dados e ao `docs/api.md` (snake_case nos dados; camelCase só em nomes de função).
- Previsão, sobra, folga e Guardado nunca são gravados.
- Toda mudança de dado passa por `executarComando` (Tarefa 5). Nenhuma rota escreve no banco direto.
- Erro sempre no formato `{ "erro": { "codigo", "mensagem", "campos"? } }`, com os códigos do `docs/api.md`, bloco 1, item 3. Mensagem escrita para a pessoa.
- TypeScript `strict`, sem `any`. Dependências com versão fixa (sem `^`).
- Texto de tela: resposta primeiro, sem exclamação, sem culpa, sem a palavra "controle". Cores lisas, sem degradê; âmbar = apertado; vermelho só no tracinho da fita.
- Nenhuma senha, chave ou dado real em código, teste, log ou commit. `.env` fora do Git.
- Nome de teste de regra começa com o ID: `RN04 dia 20 com gasto acima do reservado`.

## Foco da revisão

Casos que as RN não escrevem, mas que vão aparecer no uso. Cada um tem teste na tarefa dona do código.

1. **Dia que não existe no mês** (janela até o dia 31 em fevereiro, conta que vence dia 30): vale o último dia do mês. Testes na Tarefa 2 (`diaNoMes`) e na Tarefa 3.
2. **Virada do dia no fuso:** servidor em UTC às 01h de 01/02 é ainda 31/01 em São Paulo. Teste de `hojeEmSaoPaulo` na Tarefa 2.
3. **Dois toques com a mesma `Chave-Comando`**, inclusive em sequência rápida: uma linha só e a mesma resposta. Teste na Tarefa 5.
4. **Valor inválido** (zero, negativo, `19.9` em vez de `1990`, texto): `400 VALIDACAO` com o campo. Testes na Tarefa 7 e na Tarefa 8.
5. **Desfazer depois de outra mudança no mesmo registro**, e Desfazer do próprio Desfazer: `409 CONFLITO` no primeiro, e o segundo volta ao estado anterior. Testes na Tarefa 5.

## Mapa das tarefas e dos cards

| Tarefa | Card do Trello | Quem |
| --- | --- | --- |
| 0 | Servidor de Kalebe na Oracle (parte da conta) | Kalebe, guiado |
| 1 | Repositório, CI e proteção da `main` | código |
| 2 e 3 | `packages/core`: a sobra do mês (vira 2 PRs) | código |
| 4 e 5 | Banco de dados e camada de comandos (vira 2 PRs) | código |
| 6 | Login, sessão, saúde (parte do servidor) | código |
| 7 e 8 | Cadastros e lançamento à mão (vira 2 PRs) | código |
| 9 | PWA: tela do mês, entrar e "+ Novo" | código |
| 10 | Servidor na Oracle (script) e publicação automática | código + Kalebe roda |
| 11 | Backup diário e aviso de falha | código + Kalebe roda |

Os cards que viram 2 PRs são divididos no Trello quando a tarefa começar (com pedido de Kalebe).

## Estrutura de arquivos

```
package.json, pnpm-workspace.yaml, tsconfig.base.json, eslint.config.js, .prettierrc, .nvmrc, .env.example
.github/workflows/ci.yml, .github/workflows/publicar.yml, .github/pull_request_template.md
packages/core/src/
  index.ts            exporta tudo
  dinheiro.ts         paraCentavos, formatarReais
  datas.ts            hojeEmSaoPaulo, dataLocal, mesDe, diasNoMes, diaNoMes, somarMeses, listaMeses
  sobra/tipos.ts      DadosSobra e os tipos de entrada e saída
  sobra/folga.ts      calcularFolga, situacaoDoMes (RN13)
  sobra/dia-a-dia.ts  diaADia (RN04)
  sobra/calcular.ts   calcularMeses, detalharMes (RN02, RN03, RN05, RN14, RN24)
apps/server/src/
  env.ts              lê e valida o .env
  index.ts            sobe o servidor e o agendador
  app.ts              criarApp(db): Hono com rotas, sessão e erros
  erros.ts            ErroApi e o tratador de erro
  db/schema.ts, db/abrir.ts, drizzle/ (migrações geradas)
  comandos/executar.ts, comandos/desfazer.ts, comandos/*.ts (um arquivo por recurso)
  auth/senha.ts, auth/sessao.ts
  sobra/carregar.ts   carregarDadosSobra(db, hoje)
  rotas/sessao.ts, rotas/saude.ts, rotas/cadastros.ts, rotas/entradas.ts, rotas/lancamentos.ts,
  rotas/baixas.ts, rotas/meses.ts, rotas/ajustes.ts, rotas/operacoes.ts, rotas/estado.ts
  rotinas/backup.ts, rotinas/agendador.ts
  cli/definir-senha.ts, cli/seed.ts
apps/server/test/ajuda.ts   criarAppDeTeste, pedir
apps/web/src/
  api.ts, main.tsx, App.tsx, tema.css
  telas/Entrar.tsx, telas/Mes.tsx, telas/Novo.tsx, componentes/Fita.tsx, componentes/SemConexao.tsx
apps/web/e2e/s01.spec.ts
infra/instalar.sh, infra/Caddyfile, infra/appfinanceiro.service, infra/publicar-no-servidor.sh
```

---

### Tarefa 0: Conta e máquina da Oracle (Kalebe, segunda 14/12 cedo)

Não tem código. Kalebe faz, porque envolve cartão e senha; o Claude prepara o passo a passo na hora e confere cada resultado pelo que Kalebe mostrar (sem chave nem senha no chat).

- [ ] Criar a conta Oracle, passar para "Pay As You Go" e criar o alerta de orçamento de US$ 1.
- [ ] Pedir a máquina ARM Always Free (Ubuntu 24.04, 2 OCPU, 12 GB). Se der "out of capacity", tentar em outro horário; no fim do dia 15/12 sem máquina, começar na AMD grátis.
- [ ] Gerar a chave SSH no PC, colocar a pública na máquina e guardar a privada no Bitwarden.
- [ ] Criar o subdomínio no DuckDNS apontando para o IP; token no Bitwarden.
- **Pronto quando:** `ssh ubuntu@<ip>` entra só com a chave.

### Tarefa 1: Repositório, CI e modelo de PR

**Arquivos:**
- Criar: `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `eslint.config.js`, `.prettierrc`, `.nvmrc` (`24`), `.env.example`, `.github/workflows/ci.yml`, `.github/pull_request_template.md`, e o esqueleto dos três pacotes (`package.json`, `tsconfig.json`, `src/index.ts`).
- Mudar: `.gitignore` (`.env`, `*.db`, `node_modules`, `dist`, `playwright-report`).
- Teste: `packages/core/src/index.test.ts` (um teste que importa o pacote).

**Interfaces:**
- Produz: pacotes `@appfinanceiro/core`, `@appfinanceiro/server`, `@appfinanceiro/web`; scripts na raiz: `pnpm dev`, `pnpm test`, `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm e2e`.

- [ ] **Passo 1:** instalar o pnpm pelo Corepack (`corepack enable`) e criar o workspace com os três pacotes; `packageManager` fixo no `package.json`.
- [ ] **Passo 2:** `tsconfig.base.json` com `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`; ESLint com `@typescript-eslint/no-explicit-any: error`.
- [ ] **Passo 3:** `pnpm dev` sobe o servidor (`tsx watch`) e a tela (`vite`) juntos, com o proxy do Vite mandando `/api` para o servidor.
- [ ] **Passo 4:** `ci.yml` em todo push e PR: `pnpm install --frozen-lockfile`, `typecheck`, `lint`, `test`, `build` e `e2e` (o Playwright entra quando a Tarefa 9 existir).
- [ ] **Passo 5:** `pull_request_template.md` com o texto exato do `docs/processo.md`, bloco 3, item 3.
- [ ] **Passo 6:** `.env.example` com as chaves da S01, sem valores: `PORTA`, `CAMINHO_BANCO`, `PASTA_BACKUPS`, `RCLONE_DESTINO`, `RCLONE_CONFIG_BACKUP_PASSWORD`.
- [ ] **Passo 7: Verificar.** `pnpm typecheck && pnpm lint && pnpm test && pnpm build` → tudo verde; o CI do PR fica verde.
- [ ] **Passo 8:** commit `chore: cria o monorepo com CI e modelo de PR`. Depois do merge, Kalebe liga a proteção da `main` no GitHub (PR obrigatório, 1 aprovação, CI verde); o Claude passa o caminho das telas.

### Tarefa 2: `core` · dinheiro e datas (RN01, RN27)

**Arquivos:** criar `packages/core/src/dinheiro.ts`, `datas.ts` e os testes `dinheiro.test.ts`, `datas.test.ts`.

**Interfaces:**
- Produz:
  - `type Centavos = number`, `type Data = string` (`AAAA-MM-DD`), `type Mes = string` (`AAAA-MM`).
  - `paraCentavos(texto: string): Centavos`: aceita `"19,90"`, `"R$ 1.433,33"`, `"40"`; lança `Error` em texto inválido.
  - `formatarReais(c: Centavos): string`: `"R$ 1.433,33"`; sem `,00` quando os centavos são zero (`"R$ 420"`); negativo como `"−R$ 50"`.
  - `hojeEmSaoPaulo(agora: Date): Data`, `dataLocal(iso: string): Data` (RN27), `mesDe(d: Data): Mes`, `diasNoMes(m: Mes): number`, `diaNoMes(m: Mes, dia: number): Data` (dia maior que o mês vira o último dia), `somarMeses(m: Mes, n: number): Mes`, `listaMeses(de: Mes, ate: Mes): Mes[]`.

- [ ] **Passo 1: Escrever os testes que falham.**

```ts
test('RN01 R$ 19,90 vira 1990', () => expect(paraCentavos('19,90')).toBe(1990));
test('RN01 10 + 20 centavos é 30', () => expect(paraCentavos('0,10') + paraCentavos('0,20')).toBe(30));
test('formata sem ,00 e com milhar', () => {
  expect(formatarReais(42000)).toBe('R$ 420');
  expect(formatarReais(143333)).toBe('R$ 1.433,33');
  expect(formatarReais(-5000)).toBe('−R$ 50');
});
test('RN27 compra às 22h de 31/01 em SP fica em janeiro', () =>
  expect(dataLocal('2026-02-01T01:00:00Z')).toBe('2026-01-31'));
test('RN27 data sem horário fica como veio', () =>
  expect(dataLocal('2026-02-01T00:00:00.000Z')).toBe('2026-02-01'));
test('hoje em SP na virada do dia', () =>
  expect(hojeEmSaoPaulo(new Date('2026-02-01T01:00:00Z'))).toBe('2026-01-31'));
test('dia 31 em fevereiro vira o último dia', () => {
  expect(diaNoMes('2027-02', 31)).toBe('2027-02-28');
  expect(diaNoMes('2028-02', 31)).toBe('2028-02-29');
});
test('meses atravessam o ano', () => {
  expect(somarMeses('2026-12', 1)).toBe('2027-01');
  expect(listaMeses('2026-11', '2027-02')).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
});
```

- [ ] **Passo 2:** `pnpm --filter @appfinanceiro/core test` → falha (funções não existem).
- [ ] **Passo 3:** implementar. Fuso com `Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' })`; "sem horário" = horário exatamente `00:00:00` UTC.
- [ ] **Passo 4:** rodar de novo → passa.
- [ ] **Passo 5:** commit `feat(core): dinheiro em centavos e datas no dia de São Paulo (RN01, RN27)`.

### Tarefa 3: `core` · a sobra do mês (RN02–RN05, RN13, RN14, RN24)

**Arquivos:** criar `packages/core/src/sobra/tipos.ts`, `folga.ts`, `dia-a-dia.ts`, `calcular.ts` e os testes ao lado (`*.test.ts`).

**Interfaces:**
- Consome: `Centavos`, `Data`, `Mes`, `diaNoMes`, `listaMeses`, `somarMeses` (Tarefa 2).
- Produz (`sobra/tipos.ts`):

```ts
interface EntradaSobra { id: number; nome: string; valor_centavos: Centavos; certeza: 'certa' | 'incerta';
  recorrente: boolean; dia_inicio: number; dia_fim: number; mes: Mes | null }
interface ContaFixaSobra { id: number; nome: string; valor_centavos: Centavos; dia_vencimento: number;
  status: { status: 'ativa' | 'pausada'; desde_mes: Mes }[] }
interface ExcecaoSobra { entrada_id: number; mes: Mes; tipo: 'nao_vai_vir' | 'data_nova'; data_nova: Data | null }
interface LancamentoSobra { id: number; sentido: 'entra' | 'sai'; valor_centavos: Centavos; data: Data; mes_caixa: Mes;
  estado: 'interpretado' | 'fora_da_conta' | 'juntado' | 'sumiu'; entrada_id: number | null; conta_fixa_id: number | null }
interface AjusteSobra { desde_mes: Mes; dia_a_dia_centavos: Centavos; folga_pct_centesimos: number; folga_minima_centavos: Centavos }
interface DadosSobra { hoje: Data; entradas: EntradaSobra[]; contas_fixas: ContaFixaSobra[]; excecoes: ExcecaoSobra[];
  lancamentos: LancamentoSobra[]; ajustes: AjusteSobra[] }
type Situacao = 'cabe' | 'apertado' | 'negativo'
interface ResumoMes { mes: Mes; entradas_certas_centavos: Centavos; fixas_centavos: Centavos; parcelas_centavos: Centavos;
  futuras_centavos: Centavos; dia_a_dia_centavos: Centavos; desejos_centavos: Centavos; buraco_anterior_centavos: Centavos;
  livre_centavos: Centavos; folga_centavos: Centavos; situacao: Situacao }
interface LinhaMes { tipo: 'entrada' | 'conta_fixa' | 'dia_a_dia'; descricao: string; previsto_centavos: Centavos;
  real_centavos: Centavos | null; estado: 'previsto' | 'real' | 'atrasado' | 'incerto'; ligado_a: number | null }
interface DetalheMes extends ResumoMes { linhas: LinhaMes[] }
```

- Produz (funções):
  - `calcularFolga(entradasCertas: Centavos, ajuste: AjusteSobra): Centavos` = máximo entre `Math.round(entradasCertas × pct / 10000)` e a mínima.
  - `situacaoDoMes(livre: Centavos, folga: Centavos): Situacao`.
  - `diaADia(reservado: Centavos, gasto: Centavos, mes: Mes, hoje: Data): Centavos` = máximo entre o reservado e `gasto + Math.round(reservado × diasQueFaltam / diasNoMes)`, com `diasQueFaltam = diasNoMes − dia de hoje`. Mês futuro: o reservado. Mês passado: o gasto.
  - `calcularMeses(dados: DadosSobra, de: Mes, ate: Mes): ResumoMes[]` e `detalharMes(dados: DadosSobra, mes: Mes): DetalheMes`.
  - Na S01, `parcelas_centavos`, `futuras_centavos` e `desejos_centavos` são sempre 0 (entram na S02 e na S03).

**Como a conta é montada** (é a parte que o teste não decide sozinho):
- **Ajuste do mês:** a linha de `ajustes` com o maior `desde_mes` ≤ mês. Sem nenhuma: dia a dia 0, folga `500` e `5000`.
- **Mês fechado** (antes do mês de hoje): só o real. Entradas = lançamentos `entra`; fixas = lançamentos `sai` com `conta_fixa_id`; dia a dia = lançamentos `sai` sem ligação. Conta só `estado = interpretado`, pelo `mes_caixa`. Não leva buraco adiante (RN14).
- **Mês atual** (RN03): para cada entrada do mês, se há lançamento ligado nele, vale a soma real; se não, certa vale o previsto, incerta vale 0, "não vai vir" vale 0. Para cada fixa ativa no mês (o último `status` com `desde_mes` ≤ mês), real se paga, previsto se não. Fixa pausada só conta o que foi pago. Lançamento `entra` sem ligação soma nas entradas. Dia a dia pela `diaADia` com o gasto sem ligação.
- **Mês futuro:** tudo previsto; dia a dia = reservado.
- **Buraco (RN14):** do mês atual em diante, `buraco_anterior` = o livre final do mês anterior se negativo, senão 0. Por isso a conta sempre começa no mês de hoje, mesmo se `de` for depois.
- **Linhas do detalhe:** entrada certa sem baixa e com `hoje` depois do fim da janela (ou da `data_nova`) = `atrasado`; incerta sem baixa = `incerto`; com baixa = `real`; o resto = `previsto`. Entrada com "não vai vir" não aparece.

- [ ] **Passo 1: Escrever os testes que falham.** Um teste para cada exemplo e cada caso difícil das RN, com os valores do `docs/regras-de-negocio.md`. Os dados vêm de uma função `dados(parcial)` no próprio arquivo de teste, com `hoje: '2027-01-10'`.

```ts
test('RN02 livre de R$ 300', ...)                    // entra 300000; fixas 120000; dia a dia 100000 → livre do futuro = 80000 (sem parcelas e desejo na S01)
test('RN02 freela incerto aparece mas não soma', ...) // + incerta 40000 → entradas_certas_centavos continua 300000
test('RN02 conta fixa pausada não entra', ...)
test('RN03 luz prevista 130 paga por 143 conta 143', ...)
test('RN03 internet ainda não paga conta o previsto', ...)
test('RN04 dia 10 com gasto de 200 vale o reservado', () =>
  expect(diaADia(100000, 20000, '2026-11', '2026-11-10')).toBe(100000));
test('RN04 dia 20 com gasto de 1.100 vale 1.433', () =>
  expect(diaADia(100000, 110000, '2026-11', '2026-11-20')).toBe(143333));
test('RN05 salário atrasado continua contando e aparece atrasado', ...) // janela 1–5, hoje 2027-01-07
test('RN05 não vai vir sai da conta', ...)
test('RN05 data nova tira o atrasado', ...)
test('RN05 incerta só conta quando cai', ...)
test('RN13 folga de R$ 150 com entradas de R$ 3.000', () =>
  expect(calcularFolga(300000, ajustePadrao)).toBe(15000));
test('RN13 entradas de R$ 800 usam a mínima de R$ 50', ...)
test('RN13 sem entrada certa a folga é R$ 50', ...)
test('RN13 livre igual à folga é cabe', () => expect(situacaoDoMes(15000, 15000)).toBe('cabe'));
test('RN13 livre entre 0 e a folga é apertado', ...)
test('RN14 fevereiro −500 leva março de 400 para −100', ...)
test('RN14 sobra positiva não passa adiante', ...)
test('RN14 mês fechado não passa nada', ...)
test('RN24 fixa pausada em março sai de março em diante e conta em fevereiro', ...)
test('fixa com vencimento dia 31 em fevereiro', ...)  // foco da revisão 1
test('ajuste novo vale do mês dele em diante', ...)
test('mês fechado usa só o real', ...)
```

- [ ] **Passo 2:** rodar → falha.
- [ ] **Passo 3:** implementar `folga.ts`, `dia-a-dia.ts` e `calcular.ts` como descrito acima.
- [ ] **Passo 4:** rodar → passa. `pnpm typecheck` verde.
- [ ] **Passo 5:** commit `feat(core): calcula a sobra do mês (RN02 a RN05, RN13, RN14, RN24)`.

### Tarefa 4: Banco de dados com Drizzle

**Arquivos:** criar `apps/server/src/db/schema.ts`, `db/abrir.ts`, `drizzle.config.ts`, a primeira migração em `apps/server/drizzle/` e `apps/server/src/db/abrir.test.ts`.

**Interfaces:**
- Produz: `type Banco = BetterSQLite3Database<typeof schema>`; `abrirBanco(caminho: string | ':memory:', opcoes?: { pastaBackups?: string }): Banco` (liga `foreign_keys` e `journal_mode = WAL`, faz backup antes de migrar se houver migração pendente num arquivo que já existe, roda as migrações e, se falharem, devolve o arquivo do backup e lança o erro).
- Tabelas da S01, com as colunas do modelo de dados (todas com `id INTEGER PRIMARY KEY` e `criado_em TEXT NOT NULL`): `configuracao`, `sessao`, `entrada`, `excecao_mes`, `conta_fixa`, `conta_fixa_status`, `categoria`, `lancamento`, `ajuste_sobra`, `operacao`, `operacao_item`, `execucao`.
- `lancamento` na S01 leva: `origem`, `sentido`, `valor_centavos`, `data`, `mes_caixa`, `descricao`, `categoria_id`, `forma_pagamento`, `cartao_id` (sem chave estrangeira até a S02), `conferido`, `estado`, `motivo_fora`, `juntado_com_id`, `entrada_id`, `conta_fixa_id`, `categoria_definida_por`, `ligacao_definida_por`, `estado_definido_por`. As outras colunas do bloco 5 entram na S02, por migração.
- `operacao` ganha `resposta_json` (a resposta da primeira chamada, devolvida quando a mesma chave chega de novo; `docs/api.md`, bloco 1, item 4). **Atualizar o `modelo-de-dados.md` (bloco 6, item 3) nesta tarefa.**
- Travas no banco: `CHECK (valor_centavos > 0)` em `lancamento`, `entrada` e `conta_fixa`; `CHECK` dos valores de cada `tipo`, `estado` e `sentido`; `UNIQUE (chave_comando)` em `operacao`; no máximo uma ligação preenchida em `lancamento` (`CHECK`).
- Semente da migração: as 8 categorias de gasto do protótipo, com `codigo`: Alimentação `alimentacao`, Transporte `transporte`, Casa `casa`, Saúde `saude`, Estudos `estudos`, Lazer `lazer`, Compras `compras`, Outro `outro`; e uma linha em `configuracao` com `horario_notificacao = '08:00'` e `tema = 'sistema'`.

- [ ] **Passo 1: Escrever os testes que falham:** `abre em memória com as 8 categorias`, `recusa valor zero em lançamento`, `recusa duas ligações no mesmo lançamento`, `recusa chave de comando repetida`, `faz backup antes de migrar um banco que já existe` (pasta temporária).
- [ ] **Passo 2:** rodar → falha.
- [ ] **Passo 3:** escrever `schema.ts`, gerar a migração com `drizzle-kit generate` e acrescentar as travas `CHECK` e a semente à mão no SQL gerado; escrever `abrirBanco` (backup com `sqlite.backup()`).
- [ ] **Passo 4:** rodar → passa.
- [ ] **Passo 5:** commit `feat(banco): tabelas da S01 com Drizzle e backup antes de migrar`.

### Tarefa 5: Camada de comandos e Desfazer (RNF05, RN28)

**Arquivos:** criar `apps/server/src/erros.ts`, `comandos/executar.ts`, `comandos/desfazer.ts`, `rotas/operacoes.ts` e `apps/server/test/comandos.test.ts`.

**Interfaces:**
- Consome: `Banco`, `abrirBanco` (Tarefa 4).
- Produz:

```ts
type CodigoErro = 'NAO_AUTENTICADO' | 'VALIDACAO' | 'NAO_ENCONTRADO' | 'CONFLITO' | 'BLOQUEADO' | 'BANCO_FORA' | 'ERRO_INTERNO'
class ErroApi extends Error { constructor(codigo: CodigoErro, mensagem: string, campos?: Record<string, string>) }
type Quem = 'pessoa' | 'ia' | 'busca'
interface Registro {
  inserir(tabela: NomeTabela, linha: object): number          // devolve o id
  atualizar(tabela: NomeTabela, id: number, campos: object): void
  apagar(tabela: NomeTabela, id: number): void
}
interface Comando<E, R> { nome: string; esquema: z.ZodType<E>;
  executar(reg: Registro, entrada: E, tx: Banco): { descricao: string; resultado: R } }
function executarComando<E, R>(db: Banco, cmd: Comando<E, R>, entrada: unknown,
  ctx: { chave: string; quem: Quem }): { operacao_id: number; resultado: R }
function desfazer(db: Banco, operacaoId: number, ctx: { chave: string; quem: Quem }): { operacao_id: number }
```

- `executarComando`: se a chave já existe, devolve o `resposta_json` guardado sem rodar nada; senão valida com Zod (erro vira `VALIDACAO` com `campos` pelo caminho de cada problema), abre uma transação, roda o comando, grava `operacao` e um `operacao_item` por linha mudada (`antes_json`, `depois_json`, `versao` = maior versão daquele registro + 1) e guarda a resposta.
- `desfazer`: para cada item, confere se ele é a última versão do registro (mudanças posteriores já desfeitas não contam: uma mudança e o seu desfazer se anulam); se algum não for, `CONFLITO` com "Isso mudou depois. Desfaça a mudança mais recente primeiro.". Aplica o inverso na ordem contrária, como uma operação nova com `desfaz_operacao_id`. Desfazer uma operação já desfeita também é `CONFLITO`.
- Rota: `POST /api/v1/operacoes/{id}/desfazer` (o `GET /api/v1/operacoes` fica para a S02, com a revisão).

- [ ] **Passo 1: Escrever os testes que falham** (com um comando de teste `criarCategoria`):

```ts
test('RN28 mesma chave duas vezes grava uma vez e devolve a mesma resposta', ...) // count(categoria) +1; operacao_id igual
test('RN28 desfazer apaga o que foi criado', ...)
test('RN28 desfazer depois de outra mudança no mesmo registro dá CONFLITO', ...)
test('RN28 comando com vários itens volta inteiro', ...)
test('RN28 desfazer o desfazer volta ao estado anterior', ...)
test('erro no meio do comando não grava nada', ...)        // lança no fim: nenhuma linha nova, nenhuma operacao
test('Zod inválido vira VALIDACAO com o campo', ...)
```

- [ ] **Passo 2:** rodar → falha.
- [ ] **Passo 3:** implementar.
- [ ] **Passo 4:** rodar → passa.
- [ ] **Passo 5:** commit `feat(comandos): porta única para mudar dados, com chave e Desfazer (RN28)`.

### Tarefa 6: Servidor, login, sessão e saúde (RNF13)

**Arquivos:** criar `apps/server/src/env.ts`, `app.ts`, `index.ts`, `auth/senha.ts`, `auth/sessao.ts`, `rotas/sessao.ts`, `rotas/saude.ts`, `cli/definir-senha.ts`, `apps/server/test/ajuda.ts` e `apps/server/test/sessao.test.ts`.

**Interfaces:**
- Consome: `Banco`, `ErroApi`, `executarComando`.
- Produz:
  - `lerEnv(env: NodeJS.ProcessEnv): Env`: Zod; se faltar uma chave, encerra com "Falta PORTA no .env" (o nome da que falta).
  - `criarApp(db: Banco, opcoes?: { agora?: () => Date }): Hono`: monta as rotas, o tratador de erro (`ErroApi` → seu código; qualquer outro → `500 ERRO_INTERNO` com um código curto, que é o id da linha no log) e o `exigirSessao` em todo `/api/v1/*` menos `POST /api/v1/sessao` e `GET /api/v1/saude`.
  - `exigirSessao`: lê o cookie `sessao`, compara o SHA-256 com `sessao.token_hash`, confere `expira_em`, renova para +90 dias e atualiza `ultimo_uso_em`.
  - `gerarHashSenha(senha: string): Promise<string>` e `conferirSenha(hash: string, senha: string): Promise<boolean>`, com Argon2id (`@node-rs/argon2`); senha com menos de 12 caracteres é recusada.
  - Ajuda de teste: `criarAppDeTeste(): Promise<{ app: Hono; db: Banco; cookie: string }>` (banco em memória, senha de teste já criada, sessão aberta) e `pedir(app, metodo, caminho, opcoes?: { corpo?: unknown; cookie?: string; chave?: string })`.
- Rotas: `POST`, `GET`, `DELETE /api/v1/sessao`, `PUT /api/v1/senha`, `GET /api/v1/saude` (`200 { ok: true }`; `503` se `select 1` falhar). Cookie `sessao`: `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/`.
- CLI: `pnpm --filter @appfinanceiro/server senha` lê a senha do terminal sem mostrar e sem passar por argumento (nunca fica no histórico do shell).

- [ ] **Passo 1: Escrever os testes que falham:**

```ts
test('RNF13 senha certa abre sessão com cookie HttpOnly, Secure e SameSite=Strict', ...)
test('RNF13 senha errada dá NAO_AUTENTICADO', ...)
test('RNF13 cinco senhas erradas bloqueiam por 15 minutos', ...)   // 6ª tentativa, mesmo certa: 429 BLOQUEADO; agora + 16 min: 204
test('RNF13 sessão vencida dá NAO_AUTENTICADO', ...)
test('RNF13 usar a sessão renova para 90 dias', ...)
test('RNF13 trocar a senha fecha as outras sessões', ...)
test('rota sem sessão dá 401 no formato de erro', ...)
test('saúde responde sem login', ...)
test('senha com menos de 12 caracteres é recusada', ...)
test('falta de chave no .env diz qual', ...)
```

- [ ] **Passo 2:** rodar → falha.
- [ ] **Passo 3:** implementar. O relógio vem de `opcoes.agora`, para o teste do bloqueio não esperar 15 minutos.
- [ ] **Passo 4:** rodar → passa. Conferir no Postman: `POST /sessao`, `GET /sessao`, `GET /saude`.
- [ ] **Passo 5:** commit `feat(sessao): login com Argon2id, bloqueio e rota de saúde (RNF13)`.

### Tarefa 7: Cadastros · entradas, contas fixas, categorias e dia a dia (RF01, RF02, RF05–RF08, RF63, RNF12)

**Arquivos:** criar `comandos/entradas.ts`, `comandos/contas-fixas.ts`, `comandos/categorias.ts`, `comandos/ajustes.ts`, `rotas/cadastros.ts`, `rotas/entradas.ts`, `rotas/ajustes.ts` e `apps/server/test/cadastros.test.ts`.

**Interfaces:**
- Consome: `executarComando`, `Registro`, `criarAppDeTeste`, `pedir`.
- Produz:
  - `rotasDeCadastro<T>(recurso: string, tabela: NomeTabela, esquemaCriar: z.ZodType<T>, esquemaEditar: z.ZodType<Partial<T>>): Hono`: as cinco rotas do `docs/api.md`, bloco 5. Excluir com lançamento ligado grava `excluido_em`; sem, apaga. Toda mudança devolve `{ operacao_id, item }`.
  - Usada para `entradas`, `contas-fixas` e `categorias`.
  - Criar conta fixa grava também a primeira linha de `conta_fixa_status` (`ativa`, desde o mês de hoje), no mesmo comando.
  - `POST /api/v1/entradas/{id}/excecoes` e `DELETE /api/v1/entradas/{id}/excecoes/{excecao_id}` (RF06, RN05).
  - `GET /api/v1/ajustes` e `PUT /api/v1/ajustes` (RF63 à mão; `sugestao_dia_a_dia_centavos` devolve `null` até a S02). O `PUT` grava uma linha nova com `desde_mes` = mês de hoje (ou atualiza a do mês, se já houver).
- Esquemas Zod: valores `z.number().int().positive()`; dias `1–31`; `dia_inicio ≤ dia_fim`; `certeza` e `tipo` como enumerações do modelo.

- [ ] **Passo 1: Escrever os testes que falham:**

```ts
test('RF01 cadastra salário certo com janela do dia 1 ao 5', ...)
test('RF05 cadastra freela incerto', ...)
test('RF06 não vai vir neste mês, e Desfazer volta', ...)
test('RF07 cadastra conta fixa e ela nasce ativa', ...)
test('RNF12 começa com 8 categorias e aceita criar mais', ...)
test('excluir entrada com lançamento ligado só marca excluido_em', ...)
test('excluir entrada sem lançamento apaga', ...)
test('RF63 dia a dia novo vale do mês atual em diante', ...)
test('valor zero, negativo ou com vírgula dá VALIDACAO com o campo', ...)   // foco da revisão 4
test('janela com fim antes do início dá VALIDACAO', ...)
```

- [ ] **Passo 2:** rodar → falha.
- [ ] **Passo 3:** implementar.
- [ ] **Passo 4:** rodar → passa. Conferir as rotas na coleção do Postman; ajustar a coleção se algum corpo mudou.
- [ ] **Passo 5:** commit `feat(cadastros): entradas, contas fixas, categorias e dia a dia`.

### Tarefa 8: Lançamento à mão, baixa e os meses (RF03, RF10, RF11, RN03, RN06)

**Arquivos:** criar `comandos/lancamentos.ts`, `comandos/baixas.ts`, `sobra/carregar.ts`, `rotas/lancamentos.ts`, `rotas/baixas.ts`, `rotas/meses.ts`, `cli/seed.ts` e os testes `lancamentos.test.ts`, `meses.test.ts`.

**Interfaces:**
- Consome: `calcularMeses`, `detalharMes`, `mesDe`, `hojeEmSaoPaulo`, `executarComando`.
- Produz:
  - `carregarDadosSobra(db: Banco, hoje: Data): DadosSobra`: lê os cadastros sem `excluido_em`, as exceções, os lançamentos e os ajustes.
  - `POST /api/v1/lancamentos`: `origem = 'tela'`, `conferido = true`, `estado = 'interpretado'`, `mes_caixa = mesDe(data)` (o cartão é da S02: com `forma_pagamento = 'cartao'`, devolve `VALIDACAO` "Cartão entra na próxima versão."). `GET` com filtro por `mes` (sem cursor na S01; até 500 itens), `GET /{id}`, `PATCH /{id}` (categoria marca `categoria_definida_por = 'pessoa'`) e `DELETE /{id}` (lançamento à mão é apagado; o registro guarda como era).
  - `POST /api/v1/baixas` só com `tipo` = `entrada` ou `conta_fixa` na S01. Sem `lancamento_id`, cria o lançamento ligado; com, liga o que existe. **O lançamento assume o mês da previsão** (`mes_caixa` = `mes` da baixa), mesmo com a data no mês anterior (RN06). Previsão já baixada no mês: `CONFLITO`.
  - `GET /api/v1/meses?de=&ate=` (padrão: mês de hoje + 11) e `GET /api/v1/meses/{mes}`, com os formatos do `docs/api.md`, bloco 3.
  - `pnpm --filter @appfinanceiro/server seed`: a pessoa de mentira (salário, freela incerto, aluguel, luz que varia, academia, dia a dia de R$ 1.000 e alguns lançamentos), só para o banco do PC.

- [ ] **Passo 1: Escrever os testes que falham:**

```ts
test('RF10 lança gasto à mão e a sobra do mês cai o valor', ...)   // via GET /meses antes e depois
test('RF11 guarda forma de pagamento, origem tela e conferido', ...)
test('RF03 recebi o salário: baixa cria o lançamento ligado', ...)
test('RN06 salário de fevereiro caído em 30/01 conta em fevereiro', ...)
test('RN03 luz paga por 143 aparece real no detalhe do mês', ...)
test('baixa repetida no mesmo mês dá CONFLITO', ...)
test('Desfazer o lançamento volta a sobra de antes', ...)
test('mudar categoria marca categoria_definida_por pessoa', ...)
test('meses devolve 12 meses a partir do atual', ...)
test('mês fora do formato AAAA-MM dá VALIDACAO', ...)
```

- [ ] **Passo 2:** rodar → falha.
- [ ] **Passo 3:** implementar.
- [ ] **Passo 4:** rodar → passa. Conferir no Postman com o seed.
- [ ] **Passo 5:** commit `feat(lancamentos): lançamento à mão, baixa e a sobra dos meses (RN03, RN06)`.

### Tarefa 9: PWA · entrar, tela do mês e "+ Novo" (RNF01, RNF12)

**Arquivos:** criar em `apps/web/src`: `api.ts`, `main.tsx`, `App.tsx`, `tema.css`, `telas/Entrar.tsx`, `telas/Mes.tsx`, `telas/Novo.tsx`, `componentes/Fita.tsx`, `componentes/SemConexao.tsx`, os testes `*.test.tsx`, `vite.config.ts` (com `vite-plugin-pwa`), os ícones em `public/` e `apps/web/e2e/s01.spec.ts`.

**Interfaces:**
- Consome: as rotas das Tarefas 6 a 8; os tipos `ResumoMes`, `DetalheMes` e a função `formatarReais` do `core` (só para formatar; nenhuma conta).
- Produz:
  - `api.ts`: `pedir<T>(metodo, caminho, corpo?): Promise<T>`, que põe `Chave-Comando: crypto.randomUUID()` em todo `POST`, `PUT`, `PATCH` e `DELETE` e transforma a resposta de erro em `ErroDaApi { codigo, mensagem, campos }`. Uma chave por toque: a mesma chave é reenviada se a rede falhar no meio.
  - Telas e cores seguindo `prototipo/index.html` (paleta A · Caderno, claro e escuro pelo `prefers-color-scheme` e pelo `tema` da configuração). A tela do mês mostra o livre, a fita e as linhas do `GET /meses/{mes}`; âmbar quando `situacao = 'apertado'`; vermelho só no tracinho da fita quando negativo.
  - "+ Novo" com o formulário de gasto (valor, data, descrição, categoria, forma de pagamento) e de entrada e conta fixa. Depois de salvar: o aviso com "Desfazer" (que chama `POST /operacoes/{id}/desfazer`).
  - Sem internet (RNF01 e design 5.7): os dados da última leitura ficam guardados (persistência do TanStack Query no `localStorage`), o aviso "Sem conexão. Mostrando os últimos dados." aparece, e salvar fica desligado.
  - Estados: carregando, vazio ("Cadastre o salário e as contas fixas para ver a sobra do mês.") e erro (a `mensagem` da API, nunca em branco).

- [ ] **Passo 1: Escrever os testes que falham** (Testing Library, com a API falsa):

```ts
test('mostra o livre formatado e a situação do mês', ...)          // livre 42000 → "R$ 420"
test('mês apertado usa a cor âmbar', ...)
test('erro da API aparece com a mensagem', ...)
test('sem conexão mostra o aviso e desliga o salvar', ...)
test('salvar gasto manda Chave-Comando e mostra Desfazer', ...)
```

E o Playwright (`e2e/s01.spec.ts`), com o servidor real e um banco temporário: entrar → cadastrar salário de R$ 3.000 → lançar gasto de R$ 40 → o livre do mês cai R$ 40 → Desfazer → volta.

- [ ] **Passo 2:** rodar → falha.
- [ ] **Passo 3:** implementar, comparando cada tela lado a lado com o protótipo no tamanho de celular (`prototipo/celular.html`).
- [ ] **Passo 4:** rodar → passa; ligar o `pnpm e2e` no CI. Abrir no celular pela rede local, nos temas claro e escuro, e instalar como app.
- [ ] **Passo 5:** commit `feat(web): entrar, tela do mês e lançamento à mão no PWA`.

### Tarefa 10: Servidor na Oracle e publicação automática

**Arquivos:** criar `infra/instalar.sh`, `infra/Caddyfile`, `infra/appfinanceiro.service`, `infra/publicar-no-servidor.sh`, `infra/LEIA-ME.md` (o passo a passo para Kalebe) e `.github/workflows/publicar.yml`.

**Interfaces:**
- Consome: a máquina da Tarefa 0, o `GET /api/v1/saude` (Tarefa 6), `lerEnv` (Tarefa 6).
- Produz:
  - `instalar.sh` (roda uma vez, como `sudo`, idempotente): cria o usuário `appfinanceiro` sem login, instala Node 24, pnpm, Caddy, rclone e `unattended-upgrades`; liga o firewall só com 22, 80 e 443 (`ufw` e as regras da Oracle, que o `LEIA-ME.md` explica); tira senha e root do SSH; cria `/opt/appfinanceiro/{versoes,dados,backups}` e o `.env` com permissão `600`, que Kalebe preenche.
  - `Caddyfile`: o domínio do DuckDNS → `localhost:PORTA`, com `Strict-Transport-Security: max-age=31536000`.
  - `appfinanceiro.service`: systemd com `User=appfinanceiro`, `EnvironmentFile`, `Restart=always`.
  - `publicar-no-servidor.sh <versao>`: descompacta em `versoes/<versao>`, `pnpm install --prod --frozen-lockfile`, troca o link `atual`, reinicia o serviço e chama o `/saude` por até 60 segundos. Se falhar, volta o link para a versão anterior, reinicia e sai com erro. Guarda as 5 últimas versões.
  - `publicar.yml`: em todo push na `main`, depois do CI verde, empacota o build, envia por `scp` e roda o `publicar-no-servidor.sh` por SSH. Usa os *Secrets* `SSH_CHAVE_DEPLOY`, `SSH_HOST` e `SSH_USUARIO`, que Kalebe cria. A publicação pela tag no servidor do amigo fica pronta, mas desligada, até o servidor dele existir.

- [ ] **Passo 1: Escrever o teste que falha:** `infra/publicar-no-servidor.test.sh`, que roda o script numa pasta temporária com um `/saude` falso que falha e confere que o link `atual` voltou para a versão anterior. E `shellcheck` nos scripts, no CI.
- [ ] **Passo 2:** rodar → falha.
- [ ] **Passo 3:** escrever os scripts e o `LEIA-ME.md`.
- [ ] **Passo 4:** rodar → passa. Kalebe roda o `instalar.sh` na máquina, preenche o `.env`, cria a senha com o CLI e os *Secrets* no GitHub; um merge na `main` publica; `https://<dominio>/api/v1/saude` responde `{ ok: true }`. Kalebe cria o monitor no UptimeRobot (a cada 5 minutos, e-mail depois de 2 falhas).
- [ ] **Passo 5:** commit `ci: publica na Oracle com volta automática se o /saude falhar`.

### Tarefa 11: Backup diário e aviso de falha (RF39)

**Arquivos:** criar `apps/server/src/rotinas/backup.ts`, `rotinas/agendador.ts`, `rotas/estado.ts` e `apps/server/test/backup.test.ts`.

**Interfaces:**
- Consome: `Banco`, a tabela `execucao`, `hojeEmSaoPaulo`, `lerEnv`.
- Produz:
  - `fazerBackup(db: Banco, cfg: { pastaBackups: string; rcloneDestino: string }, agora: Date, rclone?: Rclone): Promise<void>`: grava uma `execucao` (`rotina = 'backup'`), faz a cópia própria do SQLite (`sqlite.backup()`), envia com o rclone para `diario/AAAA-MM-DD.db`, e também para `semanal/` no domingo e `mensal/` no dia 1, apaga as velhas e fecha a `execucao` com `ok` ou `falhou` + `erro`. A criptografia é do próprio rclone (remoto `crypt`), com a senha no `.env`.
  - `type Rclone = { copiar(origem: string, destino: string): Promise<void>; listar(pasta: string): Promise<string[]>; apagar(caminho: string): Promise<void> }`: a implementação real chama o binário `rclone`; o teste usa uma falsa.
  - `escolherParaApagar(arquivos: string[], manter: number): string[]`: os mais velhos além dos `manter` (7 diários, 4 semanais e 12 mensais).
  - `iniciarAgendador(db: Banco, cfg, agora?: () => Date): () => void`: confere de minuto em minuto; às 03:00 de São Paulo, sem backup `ok` naquele dia, roda o `fazerBackup`. Devolve a função para parar.
  - `GET /api/v1/estado` na S01: `{ ultimo_backup: { criado_em, resultado } | null, avisos: Aviso[] }`, com o aviso "A cópia de segurança não roda desde {data}." quando o último backup falhou ou o último `ok` tem mais de 36 horas. Os outros campos do `docs/api.md` entram na S02 e na S03.

- [ ] **Passo 1: Escrever os testes que falham:**

```ts
test('RF39 backup ok grava a execução e manda para diario/', ...)
test('RF39 domingo também manda para semanal/', ...)
test('RF39 guarda 7 diários e apaga o mais velho', () =>
  expect(escolherParaApagar(oitoDias, 7)).toEqual(['diario/2026-12-01.db']));
test('RF39 falha do rclone fica como falhou, com o erro, e não derruba o servidor', ...)
test('RF39 último backup com mais de 36 horas vira aviso no estado', ...)
test('agendador roda às 3h de São Paulo e só uma vez por dia', ...)
```

- [ ] **Passo 2:** rodar → falha.
- [ ] **Passo 3:** implementar.
- [ ] **Passo 4:** rodar → passa. No servidor: Kalebe configura o `rclone config` (Drive com acesso só à pasta do app, e o remoto `crypt`), guarda a senha no Bitwarden, roda um backup à mão e confere o arquivo no Drive.
- [ ] **Passo 5:** commit `feat(backup): cópia diária criptografada no Drive com aviso de falha (RF39)`.

---

## Fora desta sprint (de propósito)

- **Notificação do backup que falhou:** depende do Web Push, que entra na S02 com a revisão do dia. Na S01 o aviso aparece no app ao abrir. **Ajustar o card do backup no Trello.**
- **RN03, lançamento "a conferir" ocupando a previsão:** só existe com o banco ligado (S02).
- **Pausar e reativar conta fixa (RF68):** é Importante; na S01 a tabela de status já existe e a conta nasce ativa.
- **Cartão, parcelas, contas futuras, desejos e Guardado:** S02 e S03. Os campos já saem no `ResumoMes` valendo 0.
- **Teste de restauração semanal e o ensaio a cada 3 meses** (`docs/seguranca-e-operacao.md`, bloco 2): S02, depois que o primeiro backup existir.

## Revisão do plano contra o design

- **Cobertura:** cada item da S01 no `docs/cronograma.md` tem tarefa: repositório (1), Oracle (0 e 10), login e saúde (6), publicação (10), backup (11), banco e comandos (4 e 5), `core` (2 e 3), cadastros e lançamento (7 e 8), tela do mês (9).
- **Nomes:** `DadosSobra`, `ResumoMes`, `executarComando`, `criarAppDeTeste` e `pedir` têm o mesmo nome em todas as tarefas.
- **Tamanho:** as tarefas 3, 8 e 9 são as maiores; se passarem de 400 linhas, viram dois PRs.
