# Modelo de dados da V01

Etapa 9 do `docs/engenharia.md`. Começou em 12/12/2026. Banco: SQLite com Drizzle (`docs/tech-stack.md`). O diagrama fica em `modelo-de-dados.drawio`, nesta pasta, com o PNG exportado.

![Modelo de dados da V01](modelo-de-dados.png)

Cada bloco fecha com o "sim" de Kalebe, com a data. No fim, o Claude revisa o modelo inteiro contra os requisitos e as regras (pedido de Kalebe em 12/12/2026).

## Bloco 1 · Combinados para todas as tabelas (aprovado em 12/12/2026)

1. **Uma pessoa por banco de dados.** As tabelas não têm coluna de usuário; o login fica numa tabela de uma linha só.
   *Por quê:* cada pessoa tem o próprio servidor. Uma coluna de usuário em toda tabela seria trabalho e risco à toa (uma consulta sem o filtro misturaria dados).
2. **Nomes em português, sem acento:** `lancamento`, `conta_fixa`, `valor_centavos`.
   *Por quê:* a mesma língua dos documentos e das regras; o teste da RN02 lê `conta_fixa.status` sem tradução no meio.
3. **Dinheiro e datas.** Valor em centavos, inteiro, com o nome terminando em `_centavos`. Data como texto `AAAA-MM-DD`, já no dia de São Paulo; mês como `AAAA-MM`.
   *Por quê:* centavos evitam o erro da vírgula (RN01); a data já convertida evita compra pulando de mês (RN27); e texto nesse formato fica em ordem certa quando o banco ordena.
4. **Excluir.** Cadastro com lançamentos ligados não some: ganha `excluido_em` e sai das telas e da conta. Lançamento solto pode ser apagado de vez, porque o registro de operações guarda como ele era (Desfazer, RN28).
   *Por quê:* apagar a conta de luz deixaria os pagamentos antigos apontando para nada, e o histórico e o Guardado dos meses fechados mudariam sozinhos.

## Bloco 2 · Entradas e contas fixas (aprovado em 12/12/2026)

1. **`entrada`** (RF01, RF02, RF05): `nome`, `tipo` (salário, freela, extra, outro), `valor_centavos`, `certeza` (certa ou incerta), `recorrente`, `dia_inicio` e `dia_fim` (a janela), `mes` (só para entrada que não se repete), `documento`, `nome_extrato`, `excluido_em`.
   *Por quê:* a janela é o que permite dizer "atrasado" (RN05); documento e nome no extrato são o que o código usa para dar baixa sozinho (RN23).
2. **`conta_fixa`** (RF07, RF08): `nome`, `tipo`, `valor_centavos`, `valor_varia`, `dia_vencimento`, `documento`, `nome_extrato`, `excluido_em`. **`conta_fixa_status`** (RF68): `conta_fixa_id`, `status` (ativa ou pausada), `desde_mes`, uma linha a cada mudança.
   *Por quê:* com o histórico, a academia pausada em março e reativada em junho continua contando em janeiro e fevereiro e sai só de março a maio (RN24).
3. **A previsão não é gravada: sai do cadastro.** A função da sobra monta os meses na hora a partir do cadastro. O pagamento real fica no lançamento, que aponta para o que pagou (`entrada_id` ou `conta_fixa_id`) e para o mês (`mes_caixa`).
   *Por quê:* previsão gravada obrigaria a corrigir 12 linhas quando o aluguel muda, e uma esquecida daria número errado. O `mes_caixa` faz o salário adiantado contar no mês certo (RN06).
4. **`excecao_mes`**: `entrada_id`, `mes`, `tipo` ("não vai vir" ou "data nova"), `data_nova`.
   *Por quê:* "esse mês o salário não vem" e "sai dia 15" valem só para aquele mês (RN05); mudar o cadastro mudaria todos.

Mudar o valor no cadastro (aluguel reajustado) vale do mês atual em diante. Os meses passados não mudam, porque neles vale o valor real (RN03).

## Bloco 3 · Cartão, parcelas, dívidas, a receber e contas futuras (aprovado em 12/12/2026)

Mesma ideia do bloco 2: as parcelas não são gravadas uma a uma. O cadastro guarda a compra ou a dívida inteira, a função da sobra monta as parcelas na hora, e o pagamento real é o lançamento que aponta para "parcela 2 da compra X".

1. **`cartao`** (RF16): `apelido`, `dia_fechamento`, `dia_vencimento`, `limite_centavos` (opcional), `conta_banco_id` (o cartão vindo do banco, quando houver), `excluido_em`. Não existe coluna para o número do cartão.
   *Por quê:* fechamento e vencimento bastam para achar o mês da compra (RN08); sem coluna para o número, ele não tem como vazar.
2. **`compra_parcelada`** (RF14): `descricao`, `cartao_id` (opcional: carnê e boleto também existem), `categoria_id`, `numero_parcelas`, `valor_parcela_centavos`, `primeira_parcela_centavos`, `primeiro_mes`, `desejo_id` (quando veio de um desejo comprado), `excluido_em`.
   *Por quê:* a 1ª parcela tem coluna própria por causa dos centavos que sobram (RN09): R$ 100 em 3x = 3334 + 3333 + 3333.
3. **`divida`** e **`valor_a_receber`**, separadas (RF18–RF20, RF52–RF54). As duas: `pessoa`, `descricao`, `motivo`, `total_centavos`, `numero_parcelas`, `valor_parcela_centavos`, `primeira_parcela_centavos`, `primeiro_mes`, `excluido_em`. Só a `divida`: `juros_mes_centesimos` (opcional; 2% ao mês = `200`). Só a `valor_a_receber`: `conta_como_certo` e `documento` da pessoa.
   *Por quê:* as regras são opostas (dívida sempre conta; a receber só quando cai, RN07); uma tabela só obrigaria o código a perguntar "qual dos dois?" em todo lugar. Juros em centésimos inteiros seguem a lógica dos centavos. Juros que mudam todo mês (RF51, "se der tempo") ganham uma tabela `divida_mes` se entrarem.
4. **`conta_futura`** (RF15): `descricao`, `valor_centavos`, `vencimento`, `categoria_id`, `excluido_em`.
   *Por quê:* conta única não precisa de janela nem de histórico; paga, o lançamento aponta para ela e conta no mês em que saiu (RN12).

Para o bloco 5: o lançamento terá várias ligações opcionais (`entrada_id`, `conta_fixa_id`, `compra_parcelada_id` + `numero_parcela`, `divida_id` + `numero_parcela`, `valor_a_receber_id` + `numero_parcela`, `conta_futura_id`), com uma trava para no máximo uma preenchida.

## Bloco 4 · Desejos, categorias e ajustes do mês (aprovado em 12/12/2026)

Mesma ideia das parcelas: o desejo guarda o mês e as parcelas, e a função da sobra monta os meses na hora. O Guardado continua calculado; só o valor inicial e as reservas são gravados.

1. **`desejo`** (RF22–RF25): `descricao`, `numero_parcelas` (1 = à vista), `valor_parcela_centavos`, `primeira_parcela_centavos`, `mes` (o mês escolhido; no parcelado, o da 1ª parcela), `situacao` (planejado, comprado ou desistiu), `situacao_em`, `excluido_em`, `mensagem_id` e `mensagem_posicao` (o cartão do chat que guardou o desejo, quando houver).
   *Por quê:* "Mudar de mês" troca uma coluna só, e o parcelado ocupa os meses seguintes sem uma linha por mês (RN15). Comprado à vista, vira lançamento com `desejo_id`; parcelado, vira `compra_parcelada` com `desejo_id` (bloco 3). Assim ele não entra de novo no dia a dia (RN04). Desistir só muda a situação, sem bronca.
2. **`categoria`** (RF10, RNF12): `nome`, `tipo` (gasto ou entrada), `codigo` (só nas 8 de começo, ex.: `alimentacao`), `ordem`, `excluido_em`.
   *Por quê:* o `codigo` fixo é o que o código usa para traduzir a categoria da Pluggy (seção 5.4), mesmo que a pessoa renomeie "Alimentação" para "Comida". O `tipo` separa a lista de gasto da de entrada (o RF10 fala em "tipo" sem dizer qual; ver "Pontos decididos").
3. **`ajuste_sobra`** (RF63, RN04, RN13): `desde_mes`, `dia_a_dia_centavos`, `folga_pct_centesimos` (5% = `500`), `folga_minima_centavos` (R$ 50 = `5000`), uma linha a cada mudança.
   *Por quê:* como no aluguel reajustado, mudar o dia a dia vale do mês atual em diante e não mexe nos meses passados. O aviso mensal do RF63 compara o gasto real com o valor que valia naquele mês.
4. **`reserva_guardado`** (RN16–RN18, RF47): `mes`, `valor_centavos`, `desejo_id` (opcional). **`guardado_inicial`** (RF64, RN17), uma linha só: `valor_centavos` (pode ser negativo), `mes_inicio`.
   *Por quê:* o Guardado nunca é gravado (RN17): a função soma o inicial às sobras reais dos meses fechados desde `mes_inicio` e tira as reservas dos meses abertos. Reserva de mês já fechado deixa de contar sozinha, sem ninguém "liberar" (RN18).

## Bloco 5 · Banco (aprovado em 12/12/2026)

O banco entra em duas camadas (seção 5.7): o bruto guarda o que a Pluggy mandou, como veio; o `lancamento` é a nossa leitura, e é a única que a função da sobra lê. Lançamento feito à mão (chat ou tela) só tem a segunda camada.

1. **`conexao_pluggy`** (RF44, RF45, RF59, RF65): `item_id_pluggy`, `banco_nome`, `status_pluggy`, `ultima_atualizacao_pluggy_em`, `autorizacao_vence_em`, `data_inicio`, `documento_titular`, `excluido_em`. **`conta_banco`**: `conexao_id`, `conta_id_pluggy`, `tipo` (conta ou cartão), `nome`, `saldo_centavos`, `saldo_em`, `saldo_inicial_centavos`, `cursor_pluggy`, `excluido_em`.
   *Por quê:* toda `conta_banco` e o `documento_titular` definem o que é conta própria, sem cadastro à mão (RN19). O saldo serve à conferência diária (saldo inicial + bruto = saldo da Pluggy) e ao aviso do Guardado longe do real (RN17). Não há coluna para número de conta nem de cartão.
   O `saldo_inicial_centavos` é gravado na primeira busca que traz o saldo da conta: o saldo da Pluggy menos a soma dos brutos confirmados (sem os pendentes e os que sumiram) desde a `data_inicio`. Como o saldo, é o que a Pluggy mandou: a busca grava direto, sem comando. A conferência vale só na conta corrente; no cartão, o saldo da Pluggy é a fatura. Religar o banco apaga o saldo inicial, e a primeira busca depois dele o refaz. *(a confirmar com dados reais: se o saldo da Pluggy já desconta os pendentes, a conta precisa somá-los)* (16/12/2026, Tarefa 8 da S02).
2. **`lancamento_bruto`**: `conta_banco_id`, `execucao_id` (a busca que trouxe), `transacao_id_pluggy` (único), `data_hora_pluggy` e `valor_centavos` como vieram, `descricao`, `documento_contraparte`, `nome_contraparte`, `categoria_pluggy`, `pendente`, `dados_json`, `visto_por_ultimo_em`, `sumiu_em`. Só a busca escreve nele, e ele nunca é apagado. Quando a mesma transação vem de novo, a busca atualiza o `valor_centavos` e limpa o `sumiu_em` (27/12/2026). O bruto e o saldo da `conta_banco` são o que a Pluggy mandou, não a nossa leitura: a busca grava os dois direto, como grava a `execucao`, sem comando nem Desfazer. A nossa leitura (o `lancamento` e as perguntas) passa pelos comandos, com `quem = busca` (15/12/2026, Tarefa 6 da S02).
   *Por quê:* o id único impede gravar a mesma transação duas vezes (RN20). `visto_por_ultimo_em` mostra o que sumiu na releitura dos 7 dias (RN22). Guardar como veio deixa refazer a leitura quando uma regra muda, sem pedir de novo à Pluggy. O `dados_json` é gravado sem o número do cartão.
3. **`lancamento`** (RF10, RF11): `lancamento_bruto_id` (só no do banco, único), `origem` (banco, chat ou tela), `sentido` (entra ou sai), `valor_centavos`, `data`, `mes_caixa`, `descricao`, `categoria_id`, `forma_pagamento` (Pix, débito, dinheiro, cartão ou outro) com `cartao_id`, `conta_banco_id`, `conferido`, `estado` (interpretado, fora da conta, juntado ou sumiu), `motivo_fora` (transferência, fatura ou tirado pela pessoa), `juntado_com_id`.
   *Por quê:* todo bruto vira exatamente um lançamento, e cada um fica num estado com nome: nada fica órfão nem sai da conta calado. A exceção é o bruto de R$ 0,00 (tarifa zerada, estorno de teste): ele não muda dinheiro e o `lancamento` não aceita valor zero, então fica só no bruto, sem lançamento; o próprio `valor_centavos = 0` diz por quê (decidido em 15/12/2026, na Tarefa 6 da S02). A sobra lê só os "interpretados"; "a conferir" é `conferido` = não, porque um lançamento pode valer e ainda esperar conferência (RN03). No repetido (RN20, RN21), o do banco fica valendo, o outro vira "juntado" apontando para ele, e a categoria da pessoa passa para o do banco.
4. **`lancamento`, as ligações** (RN06, RN10, RN26): `entrada_id`, `conta_fixa_id`, `compra_parcelada_id`, `divida_id` e `valor_a_receber_id` (os três com `numero_parcela`), `conta_futura_id`, `desejo_id`, e `fatura_cartao_id` + `fatura_mes` no pagamento de fatura, com trava de no máximo uma. E quem definiu: `categoria_definida_por`, `ligacao_definida_por`, `estado_definido_por` (pessoa, regra, Pluggy ou IA).
   *Por quê:* a ligação é a baixa: o lançamento ocupa o lugar da previsão e assume o mês dela (RN06). A parte da fatura sem compra registrada não é gravada; sai na hora de valor pago − compras daquela fatura, então cadastrar uma compra antiga corrige sozinho (RN10). O `_definido_por` impede a Pluggy ou a IA de desfazer a correção da pessoa (RN26).

## Bloco 6 · IA e operação (aprovado em 12/12/2026)

1. **`mensagem`** (RF12, RF26): `papel` (pessoa ou IA), `texto`, `resultado_json` (na mensagem da IA, `{ eventos }`: tudo o que a resposta mostrou, com o cartão do número oficial; na da pessoa, `{ resposta_id }`, vazio até a resposta ser guardada; 22/12/2026), `chave` (a `Chave-Comando` do pedido, só na mensagem da pessoa; 18/12/2026, decisão 5 do plano da S03: sem ela, reenviar a mensagem no celular sem sinal lançaria o gasto duas vezes). **`pergunta`** (RF27, RF28, RF67, RF68): `tipo`, `texto`, `opcoes_json` (os botões), `chave`, `lancamento_id`, `conta_fixa_id`, `entrada_id`, `mes`, `resposta`, `respondida_em`, `perguntar_de_novo_em`, `criada_por` (busca ou IA).
   *Por quê:* o cartão do número é montado pela tela com o resultado da ferramenta; guardado, a conversa reaberta mostra o mesmo número. A `chave` é única ("fixa nova: CNPJ tal"): um "não" fica guardado e a pergunta não volta (RN25); "Ainda vou pagar" só muda `perguntar_de_novo_em` (RN24). Avisos de uma vez só (fatura sem registro, Guardado longe do saldo, dia a dia longe do real) usam a mesma tabela, com o botão "Ok". Chaves da busca (16/12/2026): `cartao_sem_cadastro:{conta_banco_id}`, `fatura_sem_registro:{cartao_id}:{mes}`, `transferencia_propria:{lancamento_id}` e `fatura:{lancamento_id}` (a pergunta `ligacao` de qual cartão é o pagamento).
   *Chaves da busca (16/12/2026, Tarefa 8 da S02):* `ligacao:{lancamento_id}` (baixa em dúvida, com a previsão que o lançamento ocupa em `conta_fixa_id` ou `entrada_id` e o `mes` dela), `juntar:{lancado_a_mao_id}:{lancamento_id}` (RN21, valor parecido) e `saldo:{conta_banco_id}:{diferenca}` (aviso da conferência de saldo, uma vez por diferença).
2. **`regra_aprendida`** (RF28, RF56): `tipo_chave` (documento ou descrição), `chave`, `categoria_id`. **`uso_ia`** (RNF04): `dia`, `modelo`, `pedidos`, `tokens_entrada`, `tokens_saida`.
   *Por quê:* a regra pelo CPF/CNPJ vem antes da regra pela descrição ("JOAO S.") (seção 5.7), e, por ser aplicada pelo código, continua valendo com a IA pausada. O uso é por dia porque o limite grátis do Groq é diário; o mês, em Mais, é a soma.
3. **`operacao`** (RNF05, RN28): `chave_comando` (única), `comando`, `quem` (pessoa, IA ou busca), `descricao`, `resposta_json`, `mensagem_id`, `desfaz_operacao_id`. **`operacao_item`**: `operacao_id`, `tabela`, `registro_id`, `versao`, `antes_json`, `depois_json`.
   *Por quê:* a chave única faz o mesmo comando valer uma vez. O `resposta_json` (entrou em 13/12/2026, na S01) guarda a resposta da primeira chamada: quando a mesma `Chave-Comando` chega de novo, o servidor devolve essa resposta sem rodar nada (`docs/api.md`, bloco 1, item 4). Cada registro mudado ganha uma versão; Desfazer só passa se aquele item ainda é a última versão do registro, sem contar mudanças posteriores que já foram desfeitas (uma mudança e o seu desfazer se anulam; esclarecido em 13/12/2026, na Tarefa 5 da S01, para valer o caso difícil da RN28: desfeita a mais recente, a original volta a poder ser desfeita), e um comando com vários itens (juntar repetidos) volta inteiro (RN28). Apagar um cadastro com filhos em cascata (as exceções de uma entrada, os status de uma conta fixa) anota cada filho como item da mesma operação, para o Desfazer devolver tudo. Desfazer a criação de algo que outro registro já usa (um gasto na categoria nova) avisa que está em uso, sem apagar (revisão de 13/12/2026). Depois de desfazer o desfazer, desfazer a mudança original de novo desfaz o último desfazer da cadeia, porque cada operação só pode ser desfeita uma vez (`desfaz_operacao_id` é único). É daqui que a revisão lista "o que a IA fez", com Desfazer.
4. **`configuracao`**, uma linha só (RF66): `horario_notificacao` (padrão `08:00`), `tema` e, sem uso desde 22/12/2026, `senha_hash`, `tentativas_erradas` e `bloqueado_ate`. **`sessao`**: `token_hash`, `aparelho`, `ultimo_uso_em`, `expira_em`, `push_assinatura_json`. **`execucao`** (RF39, RF44, RNF11): `rotina` (busca, revisão, notificação, backup ou restauração; a restauração é o teste semanal da cópia, RF39, que entrou na S03), `gatilho` (agenda ou pessoa), `inicio_em`, `fim_em`, `resultado` (rodando, ok, sem novidade ou falhou), `erro`, `novos`.
   *Por quê:* celular e PC são duas sessões, e cada aparelho tem a própria assinatura de notificação. A `execucao` é o que deixa o app dizer ao abrir "a busca de hoje não rodou", mostrar a última cópia de segurança e impedir duas buscas ao mesmo tempo (só uma "rodando" por rotina).

## Todas as tabelas

São 28 tabelas: bloco 2 (4), bloco 3 (5), bloco 4 (5), bloco 5 (4) e bloco 6 (10, com a `aparelho_conhecido`, que entrou em 14/12/2026). O desenho está em `modelo-de-dados.drawio`.

Combinados técnicos, além dos do bloco 1:
- Toda tabela começa com `id INTEGER PRIMARY KEY` e tem `criado_em TEXT NOT NULL`. Eles não se repetem nas tabelas abaixo, só onde o `id` tem regra própria.
- **Carimbo de hora** (`criado_em`, `excluido_em`, toda coluna terminada em `_em` e `configuracao.bloqueado_ate`): texto ISO em UTC, ex.: `2026-12-12T13:45:00Z`. É registro técnico, não decide mês. A data do dinheiro continua `AAAA-MM-DD` no dia de São Paulo (bloco 1, item 3).
- Sim/não: `INTEGER NOT NULL CHECK (col IN (0,1))`.
- "data" quer dizer `CHECK (col GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]')`; "mês" quer dizer `CHECK (col GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]')`.
- **Ao excluir o pai: RESTRICT em quase tudo.** É a rede de segurança do bloco 1, item 4: o banco recusa apagar de vez um cadastro com algo ligado, e o código usa `excluido_em`. CASCADE só onde o filho é parte do pai: `excecao_mes`, `conta_fixa_status`, `pergunta.lancamento_id` e `operacao_item`.
- `PRAGMA foreign_keys = ON` ao abrir o banco (no SQLite vem desligado).
- **Migração que reconstrói uma tabela** (15/12/2026, migração `0002`, que troca as travas da `lancamento`): o migrator do Drizzle roda tudo dentro de uma transação, onde o `PRAGMA foreign_keys = OFF` do SQL gerado não vale. Por isso quem desliga as chaves estrangeiras durante a migração é o `abrirBanco`, que no fim confere tudo com `PRAGMA foreign_key_check`: se sobrar alguma ligação quebrada, o banco não abre e a cópia de antes da migração volta. *Por quê:* sem isso, apagar a `lancamento` antiga falharia em todo banco com um lançamento `juntado` (ele aponta para a própria tabela).

**O que já está no banco, por sprint** (18/12/2026):
- **S01** (`0000`, `0001`): blocos 2, 4 (`categoria` e `ajuste_sobra`) e 6 (`operacao`, `operacao_item`, `configuracao`, `sessao`, `aparelho_conhecido`, `execucao`), e a `lancamento` com as ligações `entrada_id` e `conta_fixa_id`.
- **S02** (`0002_banco_e_cartao`): `cartao` e `compra_parcelada` (bloco 3, sem o `desejo_id`), o bloco 5 inteiro e `pergunta`, `regra_aprendida` e `uso_ia` (bloco 6). A `lancamento` ganha `lancamento_bruto_id`, `conta_banco_id`, `compra_parcelada_id`, `numero_parcela`, `fatura_cartao_id` e `fatura_mes`, a chave estrangeira do `cartao_id` e as travas delas.
- **S03** (`0003_chat_e_desejos`, 18/12/2026): `divida` (bloco 3), `desejo` (bloco 4) e `mensagem` (bloco 6, com a `chave`). A `lancamento` ganha `divida_id` e `desejo_id`, que entram na trava de uma ligação, na de sentido (`sai`) e na de `ligacao_definida_por`; o `numero_parcela` passa a valer para `compra_parcelada_id` ou `divida_id`. A `compra_parcelada` ganha `desejo_id` (único), a `operacao.mensagem_id` ganha a chave estrangeira e a `execucao` aceita a rotina `restauracao`. A `lancamento`, a `operacao` e a `execucao` são reconstruídas; a `compra_parcelada` só ganha a coluna e um índice único.
- **S03** (`0004_desejo_do_cartao`, 22/12/2026): o `desejo` ganha `mensagem_id` e `mensagem_posicao`, com o índice único do cartão. São duas colunas novas e vazias, sem reconstruir tabela.
- **S04** (`0005_janeiro`, 25/12/2026, na branch `feat/s04-banco-de-janeiro`): `valor_a_receber`, `conta_futura`, `reserva_guardado` e `guardado_inicial`, com as ligações `valor_a_receber_id` (entra) e `conta_futura_id` (sai) na `lancamento`, que é reconstruída uma vez só. O `numero_parcela` passa a valer também para o `valor_a_receber_id`.

### Bloco 2 · Entradas e contas fixas

**`entrada`**

| Coluna | Tipo | Obrigatória | Ligação · ao excluir | Observação |
| --- | --- | --- | --- | --- |
| nome | TEXT | sim | | |
| tipo | TEXT | sim | | IN ('salario','freela','extra','outro') |
| valor_centavos | INTEGER | sim | | > 0 |
| certeza | TEXT | sim | | IN ('certa','incerta') |
| recorrente | INTEGER | sim | | sim/não |
| dia_inicio | INTEGER | não | | BETWEEN 1 AND 31 |
| dia_fim | INTEGER | não | | BETWEEN 1 AND 31 |
| mes | TEXT | não | | mês |
| documento | TEXT | não | | só dígitos (CPF/CNPJ de quem paga) |
| nome_extrato | TEXT | não | | |
| excluido_em | TEXT | não | | |

CHECK: `recorrente = 1` ⇒ `mes IS NULL AND dia_inicio IS NOT NULL AND dia_fim IS NOT NULL`; `recorrente = 0` ⇒ `mes IS NOT NULL`. CHECK `(dia_inicio IS NULL) = (dia_fim IS NULL)`.

**`excecao_mes`**

| Coluna | Tipo | Obrigatória | Ligação · ao excluir | Observação |
| --- | --- | --- | --- | --- |
| entrada_id | INTEGER | sim | `entrada` · CASCADE | |
| mes | TEXT | sim | | mês |
| tipo | TEXT | sim | | IN ('nao_vai_vir','data_nova') |
| data_nova | TEXT | não | | data |

CHECK `(tipo = 'data_nova') = (data_nova IS NOT NULL)`. UNIQUE (entrada_id, mes).

**`conta_fixa`**

| Coluna | Tipo | Obrigatória | Ligação · ao excluir | Observação |
| --- | --- | --- | --- | --- |
| nome | TEXT | sim | | |
| tipo | TEXT | sim | | IN ('moradia','internet_telefone','assinaturas','educacao','transporte','saude','outro') (RF07) |
| valor_centavos | INTEGER | sim | | > 0 (aproximado quando varia) |
| valor_varia | INTEGER | sim | | sim/não |
| dia_vencimento | INTEGER | sim | | BETWEEN 1 AND 31 |
| documento | TEXT | não | | só dígitos |
| nome_extrato | TEXT | não | | |
| excluido_em | TEXT | não | | |

**`conta_fixa_status`**

| Coluna | Tipo | Obrigatória | Ligação · ao excluir | Observação |
| --- | --- | --- | --- | --- |
| conta_fixa_id | INTEGER | sim | `conta_fixa` · CASCADE | |
| status | TEXT | sim | | IN ('ativa','pausada') |
| desde_mes | TEXT | sim | | mês |

UNIQUE (conta_fixa_id, desde_mes): duas mudanças no mesmo mês atualizam a linha daquele mês (vale a última). Conta nova nasce com uma linha `ativa`.

### Bloco 3 · Cartão, parcelas, dívidas, a receber e contas futuras

**`cartao`**

| Coluna | Tipo | Obrigatória | Ligação · ao excluir | Observação |
| --- | --- | --- | --- | --- |
| apelido | TEXT | sim | | |
| dia_fechamento | INTEGER | sim | | BETWEEN 1 AND 31 |
| dia_vencimento | INTEGER | sim | | BETWEEN 1 AND 31 |
| limite_centavos | INTEGER | não | | > 0 |
| conta_banco_id | INTEGER | não | `conta_banco` · RESTRICT | UNIQUE (um cadastro por cartão do banco) |
| excluido_em | TEXT | não | | |

Não existe coluna de número do cartão.

**`compra_parcelada`**

| Coluna | Tipo | Obrigatória | Ligação · ao excluir | Observação |
| --- | --- | --- | --- | --- |
| descricao | TEXT | sim | | |
| cartao_id | INTEGER | não | `cartao` · RESTRICT | carnê e boleto não têm cartão |
| categoria_id | INTEGER | não | `categoria` · RESTRICT | |
| numero_parcelas | INTEGER | sim | | >= 2 |
| valor_parcela_centavos | INTEGER | sim | | > 0 |
| primeira_parcela_centavos | INTEGER | sim | | > 0 (RN09) |
| primeiro_mes | TEXT | sim | | mês (mês de caixa da 1ª parcela) |
| desejo_id | INTEGER | não | `desejo` · RESTRICT | UNIQUE |
| excluido_em | TEXT | não | | |

**`divida`**

| Coluna | Tipo | Obrigatória | Ligação · ao excluir | Observação |
| --- | --- | --- | --- | --- |
| pessoa | TEXT | sim | | |
| descricao | TEXT | sim | | |
| motivo | TEXT | não | | |
| total_centavos | INTEGER | sim | | > 0 |
| numero_parcelas | INTEGER | sim | | >= 1 |
| valor_parcela_centavos | INTEGER | sim | | > 0 |
| primeira_parcela_centavos | INTEGER | sim | | > 0 |
| primeiro_mes | TEXT | sim | | mês |
| juros_mes_centesimos | INTEGER | não | | >= 0 (2% = 200) |
| excluido_em | TEXT | não | | |

**`valor_a_receber`**

| Coluna | Tipo | Obrigatória | Ligação · ao excluir | Observação |
| --- | --- | --- | --- | --- |
| pessoa | TEXT | sim | | |
| descricao | TEXT | sim | | |
| motivo | TEXT | não | | |
| total_centavos | INTEGER | sim | | > 0 |
| numero_parcelas | INTEGER | sim | | >= 1 |
| valor_parcela_centavos | INTEGER | sim | | > 0 |
| primeira_parcela_centavos | INTEGER | sim | | > 0 |
| primeiro_mes | TEXT | sim | | mês |
| conta_como_certo | INTEGER | sim | | sim/não, padrão 0 |
| documento | TEXT | não | | só dígitos (CPF de quem deve) |
| excluido_em | TEXT | não | | |

**`conta_futura`**

| Coluna | Tipo | Obrigatória | Ligação · ao excluir | Observação |
| --- | --- | --- | --- | --- |
| descricao | TEXT | sim | | |
| valor_centavos | INTEGER | sim | | > 0 |
| vencimento | TEXT | sim | | data |
| categoria_id | INTEGER | não | `categoria` · RESTRICT | |
| excluido_em | TEXT | não | | |

### Bloco 4 · Desejos, categorias e ajustes do mês

**`desejo`**

| Coluna | Tipo | Obrigatória | Ligação · ao excluir | Observação |
| --- | --- | --- | --- | --- |
| descricao | TEXT | sim | | |
| numero_parcelas | INTEGER | sim | | >= 1, padrão 1 |
| valor_parcela_centavos | INTEGER | sim | | > 0 |
| primeira_parcela_centavos | INTEGER | sim | | > 0 |
| mes | TEXT | sim | | mês |
| situacao | TEXT | sim | | IN ('planejado','comprado','desistiu'), padrão 'planejado' |
| situacao_em | TEXT | não | | |
| excluido_em | TEXT | não | | |
| mensagem_id | INTEGER | não | `mensagem` · RESTRICT | a resposta da IA com o cartão "cabe?" que guardou o desejo |
| mensagem_posicao | INTEGER | não | | a posição do cartão nos eventos dela, a partir de 0 |

UNIQUE `(mensagem_id, mensagem_posicao) WHERE excluido_em IS NULL AND situacao <> 'desistiu'`: um cartão guarda um desejo só, e o Desfazer não traz um segundo de volta (22/12/2026).

CHECK `(situacao = 'planejado') = (situacao_em IS NULL)`. CHECK `numero_parcelas > 1 OR primeira_parcela_centavos = valor_parcela_centavos` (à vista tem um valor só). Total = primeira + (n − 1) × parcela, como na `compra_parcelada`.

**`categoria`**

| Coluna | Tipo | Obrigatória | Ligação · ao excluir | Observação |
| --- | --- | --- | --- | --- |
| nome | TEXT | sim | | único entre as não excluídas: `CREATE UNIQUE INDEX ... ON categoria(nome) WHERE excluido_em IS NULL` |
| tipo | TEXT | sim | | IN ('gasto','entrada') |
| codigo | TEXT | não | | UNIQUE (só nas 8 de começo) |
| ordem | INTEGER | sim | | >= 0 |
| excluido_em | TEXT | não | | |

As 8 de começo (RNF12) entram pela migração inicial: Alimentação, Transporte, Casa, Saúde, Estudos, Lazer, Compras, Outro (as do protótipo), com `codigo`. A tradução Pluggy → `codigo` fica no código (`packages/core`), não em tabela.

**`ajuste_sobra`**

| Coluna | Tipo | Obrigatória | Ligação · ao excluir | Observação |
| --- | --- | --- | --- | --- |
| desde_mes | TEXT | sim | | mês, UNIQUE |
| dia_a_dia_centavos | INTEGER | sim | | >= 0 |
| folga_pct_centesimos | INTEGER | sim | | >= 0, padrão 500 |
| folga_minima_centavos | INTEGER | sim | | >= 0, padrão 5000 |

Vale a linha com o maior `desde_mes` <= o mês pedido.

**`reserva_guardado`**

| Coluna | Tipo | Obrigatória | Ligação · ao excluir | Observação |
| --- | --- | --- | --- | --- |
| mes | TEXT | sim | | mês |
| valor_centavos | INTEGER | sim | | > 0 |
| desejo_id | INTEGER | não | `desejo` · RESTRICT | |

Apagar uma reserva é apagar de vez (o registro de operações guarda para o Desfazer). Desistir de um desejo apaga a reserva dele no mesmo comando.

**`guardado_inicial`**

| Coluna | Tipo | Obrigatória | Ligação · ao excluir | Observação |
| --- | --- | --- | --- | --- |
| id | INTEGER | sim | | CHECK (id = 1): uma linha só |
| valor_centavos | INTEGER | sim | | pode ser negativo |
| mes_inicio | TEXT | sim | | mês (primeiro mês que entra no Guardado) |

### Bloco 5 · Banco

**`conexao_pluggy`**

| Coluna | Tipo | Obrigatória | Ligação · ao excluir | Observação |
| --- | --- | --- | --- | --- |
| item_id_pluggy | TEXT | sim | | UNIQUE |
| banco_nome | TEXT | sim | | |
| status_pluggy | TEXT | sim | | sem CHECK: valor da Pluggy (UPDATED, LOGIN_ERROR, OUTDATED...), lido pelo código |
| ultima_atualizacao_pluggy_em | TEXT | não | | `lastUpdatedAt` |
| autorizacao_vence_em | TEXT | não | | carimbo de hora, como a Pluggy manda (RF59) |
| data_inicio | TEXT | sim | | data (RF45) |
| documento_titular | TEXT | não | | só dígitos (RN19) |
| excluido_em | TEXT | não | | |

Até 5 conexões é limite da Pluggy, não do banco de dados.

**`conta_banco`**

| Coluna | Tipo | Obrigatória | Ligação · ao excluir | Observação |
| --- | --- | --- | --- | --- |
| conexao_id | INTEGER | sim | `conexao_pluggy` · RESTRICT | |
| conta_id_pluggy | TEXT | sim | | UNIQUE |
| tipo | TEXT | sim | | IN ('conta','cartao') |
| nome | TEXT | sim | | nome que a Pluggy dá; sem número |
| saldo_centavos | INTEGER | não | | pode ser negativo |
| saldo_em | TEXT | não | | |
| saldo_inicial_centavos | INTEGER | não | | saldo em `data_inicio` (conferência diária) |
| cursor_pluggy | TEXT | não | | cursor do `GET /v2/transactions` |
| excluido_em | TEXT | não | | |

**`lancamento_bruto`**

| Coluna | Tipo | Obrigatória | Ligação · ao excluir | Observação |
| --- | --- | --- | --- | --- |
| conta_banco_id | INTEGER | sim | `conta_banco` · RESTRICT | |
| execucao_id | INTEGER | sim | `execucao` · RESTRICT | a busca que trouxe |
| transacao_id_pluggy | TEXT | sim | | UNIQUE |
| data_hora_pluggy | TEXT | sim | | como veio (UTC) |
| valor_centavos | INTEGER | sim | | com sinal, como veio |
| descricao | TEXT | sim | | |
| documento_contraparte | TEXT | não | | |
| nome_contraparte | TEXT | não | | |
| categoria_pluggy | TEXT | não | | |
| pendente | INTEGER | sim | | sim/não |
| dados_json | TEXT | sim | | objeto inteiro, sem número do cartão |
| visto_por_ultimo_em | TEXT | sim | | |
| sumiu_em | TEXT | não | | |

Índice em (conta_banco_id, data_hora_pluggy) para a releitura e a junção por conteúdo (RN20).

**`lancamento`**

| Coluna | Tipo | Obrigatória | Ligação · ao excluir | Observação |
| --- | --- | --- | --- | --- |
| origem | TEXT | sim | | IN ('banco','chat','tela') |
| sentido | TEXT | sim | | IN ('entra','sai') |
| valor_centavos | INTEGER | sim | | > 0 |
| data | TEXT | sim | | data (São Paulo, RN27) |
| mes_caixa | TEXT | sim | | mês |
| descricao | TEXT | sim | | |
| conferido | INTEGER | sim | | sim/não (banco nasce 0; chat e tela nascem 1) |
| estado | TEXT | sim | | IN ('interpretado','fora_da_conta','juntado','sumiu'), padrão 'interpretado' |
| motivo_fora | TEXT | não | | IN ('transferencia','fatura','pessoa') |
| juntado_com_id | INTEGER | não | `lancamento` · RESTRICT | |
| fatura_cartao_id | INTEGER | não | `cartao` · RESTRICT | |
| fatura_mes | TEXT | não | | mês (= `mes_caixa` das compras daquela fatura) |
| forma_pagamento | TEXT | não | | IN ('pix','debito','dinheiro','cartao','outro') |
| cartao_id | INTEGER | não | `cartao` · RESTRICT | |
| desejo_id | INTEGER | não | `desejo` · RESTRICT | |
| compra_parcelada_id | INTEGER | não | `compra_parcelada` · RESTRICT | |
| categoria_id | INTEGER | não | `categoria` · RESTRICT | |
| conta_futura_id | INTEGER | não | `conta_futura` · RESTRICT | |
| divida_id | INTEGER | não | `divida` · RESTRICT | |
| valor_a_receber_id | INTEGER | não | `valor_a_receber` · RESTRICT | |
| numero_parcela | INTEGER | não | | >= 1 |
| entrada_id | INTEGER | não | `entrada` · RESTRICT | |
| conta_fixa_id | INTEGER | não | `conta_fixa` · RESTRICT | |
| lancamento_bruto_id | INTEGER | não | `lancamento_bruto` · RESTRICT | UNIQUE |
| conta_banco_id | INTEGER | não | `conta_banco` · RESTRICT | |
| categoria_definida_por | TEXT | não | | IN ('pessoa','regra','pluggy','ia') |
| ligacao_definida_por | TEXT | não | | IN ('pessoa','regra','pluggy','ia') |
| estado_definido_por | TEXT | não | | IN ('pessoa','regra','pluggy','ia') |

CHECKs do `lancamento`:
- **Trava de uma ligação:** `(entrada_id IS NOT NULL) + (conta_fixa_id IS NOT NULL) + (compra_parcelada_id IS NOT NULL) + (divida_id IS NOT NULL) + (valor_a_receber_id IS NOT NULL) + (conta_futura_id IS NOT NULL) + (desejo_id IS NOT NULL) + (fatura_cartao_id IS NOT NULL) <= 1`.
- `(numero_parcela IS NOT NULL) = (compra_parcelada_id IS NOT NULL OR divida_id IS NOT NULL OR valor_a_receber_id IS NOT NULL)`.
- `(fatura_mes IS NOT NULL) = (fatura_cartao_id IS NOT NULL)`; `motivo_fora = 'fatura'` ⇔ `fatura_cartao_id IS NOT NULL`.
- `(origem = 'banco') = (lancamento_bruto_id IS NOT NULL)`.
- `(estado = 'fora_da_conta') = (motivo_fora IS NOT NULL)`; `(estado = 'juntado') = (juntado_com_id IS NOT NULL)`; `juntado_com_id <> id`; `estado = 'sumiu'` ⇒ `origem = 'banco'`.
- `(forma_pagamento = 'cartao') = (cartao_id IS NOT NULL)`; `sentido = 'sai'` ⇒ `forma_pagamento IS NOT NULL` (RF11).
- Sentido da ligação: `entrada_id` ou `valor_a_receber_id` ⇒ `sentido = 'entra'`; `conta_fixa_id`, `compra_parcelada_id`, `divida_id`, `conta_futura_id`, `desejo_id`, `fatura_cartao_id` ⇒ `sentido = 'sai'`.
- `(categoria_definida_por IS NOT NULL) = (categoria_id IS NOT NULL)`; `ligacao_definida_por IS NOT NULL` ⇔ alguma ligação preenchida.
- Nos três `_definido_por`, `regra` quer dizer o código: a regra aprendida e as regras fixas da busca (transferência, fatura, repetido, sumiu e baixa automática, RN19 a RN23). A ordem de força é a da RN26: pessoa > regra > Pluggy > IA.
- Índices: (mes_caixa, estado), (cartao_id, mes_caixa) para a fatura prevista (RF17), (conferido).

Excluir lançamento: o de chat ou tela é apagado de vez (bloco 1, item 4); o do banco não é apagado (o bruto ficaria órfão): vira `fora_da_conta` com `motivo_fora = 'pessoa'`.

### Bloco 6 · IA e operação

**`mensagem`**

| Coluna | Tipo | Obrigatória | Ligação · ao excluir | Observação |
| --- | --- | --- | --- | --- |
| papel | TEXT | sim | | IN ('pessoa','ia') |
| texto | TEXT | sim | | |
| resultado_json | TEXT | não | | da IA: `{ eventos }`, com os cartões do número; da pessoa: `{ resposta_id }`, o id da resposta |
| chave | TEXT | não | | UNIQUE; a `Chave-Comando` do pedido (decisão 5 da S03) |

CHECK `(papel = 'pessoa') = (chave IS NOT NULL)`: só a mensagem da pessoa tem chave, e ela sempre tem.

**`pergunta`**

| Coluna | Tipo | Obrigatória | Ligação · ao excluir | Observação |
| --- | --- | --- | --- | --- |
| tipo | TEXT | sim | | IN ('categoria','ligacao','juntar','fixa_nova','fixa_sumiu','fixa_voltou','entrada_atrasada','transferencia_propria','aviso') |
| texto | TEXT | sim | | |
| opcoes_json | TEXT | sim | | os botões |
| chave | TEXT | sim | | UNIQUE (ex.: `fixa_nova:doc:12345678000199`, `fixa_sumiu:7:2027-03`) |
| lancamento_id | INTEGER | não | `lancamento` · CASCADE | pergunta sobre um lançamento apagado não tem sentido |
| conta_fixa_id | INTEGER | não | `conta_fixa` · RESTRICT | |
| entrada_id | INTEGER | não | `entrada` · RESTRICT | |
| mes | TEXT | não | | mês |
| resposta | TEXT | não | | |
| respondida_em | TEXT | não | | |
| perguntar_de_novo_em | TEXT | não | | dia `AAAA-MM-DD`, de São Paulo ("Ainda vou pagar" e "Ainda vem": 5 dias depois, RN24 e RN05) |
| criada_por | TEXT | sim | | IN ('busca','ia') |

CHECK `(resposta IS NULL) = (respondida_em IS NULL)`.

**`regra_aprendida`**

| Coluna | Tipo | Obrigatória | Ligação · ao excluir | Observação |
| --- | --- | --- | --- | --- |
| tipo_chave | TEXT | sim | | IN ('documento','descricao') |
| chave | TEXT | sim | | documento só dígitos; descrição normalizada (maiúscula, sem acento) |
| categoria_id | INTEGER | sim | `categoria` · RESTRICT | |

UNIQUE (tipo_chave, chave). Apagar regra é apagar de vez (nada aponta para ela).

**`uso_ia`**

| Coluna | Tipo | Obrigatória | Ligação · ao excluir | Observação |
| --- | --- | --- | --- | --- |
| dia | TEXT | sim | | data |
| modelo | TEXT | sim | | |
| pedidos | INTEGER | sim | | >= 0 |
| tokens_entrada | INTEGER | sim | | >= 0 |
| tokens_saida | INTEGER | sim | | >= 0 |

UNIQUE (dia, modelo). Custo em reais fica para quando houver modelo pago (seção 5.5); aí entra por migração.

**`operacao`**

| Coluna | Tipo | Obrigatória | Ligação · ao excluir | Observação |
| --- | --- | --- | --- | --- |
| chave_comando | TEXT | sim | | UNIQUE |
| comando | TEXT | sim | | nome do comando (ex.: `lancar_gasto`) |
| quem | TEXT | sim | | IN ('pessoa','ia','busca') |
| descricao | TEXT | sim | | frase da revisão ("Internet R$ 120: marquei como paga") |
| resposta_json | TEXT | não | | a resposta da primeira chamada, devolvida quando a mesma `Chave-Comando` chega de novo (13/12/2026) |
| pedido_hash | TEXT | não | | SHA-256 do comando, do item do caminho e do corpo; a mesma chave com outro pedido dá `CONFLITO` (14/12/2026, migração `0001`). Vazio nas operações gravadas antes |
| mensagem_id | INTEGER | não | `mensagem` · RESTRICT | |
| desfaz_operacao_id | INTEGER | não | `operacao` · RESTRICT | UNIQUE |

**`operacao_item`**

| Coluna | Tipo | Obrigatória | Ligação · ao excluir | Observação |
| --- | --- | --- | --- | --- |
| operacao_id | INTEGER | sim | `operacao` · CASCADE | |
| tabela | TEXT | sim | | nome da tabela mudada |
| registro_id | INTEGER | sim | | |
| versao | INTEGER | sim | | >= 1, sobe 1 a cada mudança no registro |
| antes_json | TEXT | não | | NULL = o registro foi criado |
| depois_json | TEXT | não | | NULL = o registro foi apagado |

CHECK `antes_json IS NOT NULL OR depois_json IS NOT NULL`. UNIQUE (tabela, registro_id, versao). Assim não é preciso uma coluna `versao` em cada tabela dos blocos 2 a 5.

**`configuracao`**

| Coluna | Tipo | Obrigatória | Ligação · ao excluir | Observação |
| --- | --- | --- | --- | --- |
| id | INTEGER | sim | | CHECK (id = 1): uma linha só |
| senha_hash | TEXT | não | | sem uso desde 22/12/2026 (login só com Google). A coluna fica: migração só acrescenta |
| tentativas_erradas | INTEGER | sim | | >= 0, padrão 0; sem uso desde 22/12/2026 |
| bloqueado_ate | TEXT | não | | sem uso desde 22/12/2026 |
| horario_notificacao | TEXT | sim | | padrão '08:00'; CHECK GLOB '[0-2][0-9]:[0-5][0-9]' |
| tema | TEXT | sim | | IN ('claro','escuro','sistema'), padrão 'sistema' |

**`sessao`**

| Coluna | Tipo | Obrigatória | Ligação · ao excluir | Observação |
| --- | --- | --- | --- | --- |
| token_hash | TEXT | sim | | UNIQUE |
| aparelho | TEXT | não | | vazio na sessão aberta pelo Google |
| ultimo_uso_em | TEXT | sim | | |
| expira_em | TEXT | sim | | |
| push_assinatura_json | TEXT | não | | assinatura Web Push daquele aparelho |

"Sair" e "Sair de todos os aparelhos" apagam de vez.

**`aparelho_conhecido`** (sem uso desde 22/12/2026, com o login só com Google; entrou em 14/12/2026, migração `0001`, no QA da S01)

| Coluna | Tipo | Obrigatória | Ligação · ao excluir | Observação |
| --- | --- | --- | --- | --- |
| token_hash | TEXT | sim | | UNIQUE; SHA-256 do cookie `aparelho`, que o servidor nunca guarda |
| tentativas_erradas | INTEGER | sim | | >= 0, padrão 0 |
| bloqueado_ate | TEXT | não | | |
| ultimo_uso_em | TEXT | sim | | |

Histórico: guardava a contagem de senhas erradas de cada aparelho. A tabela fica no banco porque migração neste projeto só acrescenta.

**`execucao`**

| Coluna | Tipo | Obrigatória | Ligação · ao excluir | Observação |
| --- | --- | --- | --- | --- |
| rotina | TEXT | sim | | IN ('busca','revisao','notificacao','backup','restauracao') |
| gatilho | TEXT | sim | | IN ('agenda','pessoa') |
| inicio_em | TEXT | sim | | |
| fim_em | TEXT | não | | |
| resultado | TEXT | sim | | IN ('rodando','ok','sem_novidade','falhou') |
| erro | TEXT | não | | |
| novos | INTEGER | não | | >= 0 |

CHECK `(resultado = 'rodando') = (fim_em IS NULL)`; `resultado = 'falhou'` ⇒ `erro IS NOT NULL`. **Trava única:** `CREATE UNIQUE INDEX ... ON execucao(rotina) WHERE resultado = 'rodando'`.

## Cobertura dos requisitos

Todos os requisitos Essenciais e Importantes. "Cálculo" quer dizer que o número sai da função da sobra na hora, sem tabela própria; "tela" quer dizer que é só interface.

| Requisito | Prioridade | Onde fica |
| --- | --- | --- |
| RNF13 login | Essencial | `sessao` |
| RF01 entradas | Essencial | `entrada` |
| RF02 janela | Essencial | `entrada.dia_inicio`, `entrada.dia_fim` |
| RF03 confirmar entrada | Essencial | `lancamento` (origem tela, `entrada_id`) |
| RF04 entrada pelo banco | Essencial | `lancamento.entrada_id`, `entrada.documento`, `entrada.nome_extrato` |
| RF05 incerta | Essencial | `entrada.certeza` |
| RF06 atrasada | Essencial | cálculo + `excecao_mes` + `pergunta` (entrada_atrasada) |
| RF07, RF08 fixas | Essencial | `conta_fixa` |
| RF09 baixa na fixa | Essencial | `lancamento.conta_fixa_id`, `conta_fixa.documento`, `conta_fixa.nome_extrato` |
| RF10, RF11 avulsos | Essencial | `lancamento`, `categoria` |
| RF14 parceladas | Essencial | `compra_parcelada` |
| RF16 cartões | Essencial | `cartao` |
| RF18, RF20 dívidas | Essencial | `divida` + cálculo |
| RF21 próximos 12 meses | Essencial | cálculo/tela |
| RF22, RF23 desejos | Essencial | `desejo` |
| RF24 Mudar de mês | Essencial | `desejo.mes` + cálculo |
| RF25 comprado/desistiu | Essencial | `desejo.situacao`, `lancamento.desejo_id`, `compra_parcelada.desejo_id` |
| RF63 dia a dia à mão | Essencial | `ajuste_sobra` |
| RF27 revisão com botões | Essencial | `pergunta`, `operacao`, `lancamento.conferido` |
| RF28 pergunta e aprende | Essencial | `pergunta`, `regra_aprendida` |
| RF44 última atualização | Essencial | `conexao_pluggy`, `execucao` |
| RF45 data de início | Essencial | `conexao_pluggy.data_inicio` |
| RF46 notificação só com algo | Essencial | `pergunta` + `lancamento.conferido` + `sessao.push_assinatura_json` |
| RF59 autorização | Essencial | `conexao_pluggy.autorizacao_vence_em` |
| RF65 várias conexões | Essencial | `conexao_pluggy`, `conta_banco` |
| RF66 horário | Essencial | `configuracao.horario_notificacao`, `execucao` |
| RF12, RF26 chat | Essencial | `mensagem`, `operacao`, `lancamento` (origem chat) |
| RF29 "cabe?" | Essencial | cálculo + `desejo` (guardar como desejo) |
| RF56 lança direto | Essencial | `lancamento.categoria_definida_por`, `regra_aprendida` |
| RF62 não entendeu | Essencial | tela |
| RF39 backup | Essencial | `execucao` (rotina backup); a cópia fica fora do banco |
| RF41 transferência | Essencial | `lancamento.motivo_fora`, `conta_banco`, `conexao_pluggy.documento_titular` |
| RF42 fatura | Essencial | `lancamento.fatura_cartao_id`, `lancamento.fatura_mes` + cálculo |
| RF43 repetido | Essencial | `lancamento_bruto.transacao_id_pluggy` (UNIQUE), `lancamento.juntado_com_id` |
| RNF01, RNF06, RNF07 | Essencial | tela |
| RNF03 IA integrada | Essencial | `mensagem` + cálculo |
| RNF04 limite de uso | Essencial | `uso_ia` |
| RNF05 Desfazer | Essencial | `operacao`, `operacao_item` |
| RNF08 manual sempre funciona | Essencial | `lancamento` sem bruto |
| RNF09 migração | Essencial | tabela de migrações do próprio Drizzle |
| RNF11 nunca falha calado | Essencial | `execucao`, `conexao_pluggy` |
| RNF12 8 categorias | Essencial | `categoria` (migração inicial) |
| RF15 contas futuras | Importante | `conta_futura` |
| RF17 fatura prevista | Importante | cálculo sobre `lancamento` (`cartao_id`, `mes_caixa`) e `compra_parcelada` |
| RF47 mês negativo com saída | Importante | `reserva_guardado`, `desejo.mes` |
| RF52–RF54 a receber | Importante | `valor_a_receber`, `lancamento.valor_a_receber_id` |
| RF63 sugestão automática | Importante | cálculo sobre o histórico da Pluggy (não gravado) + `pergunta` (aviso mensal) |
| RF64 Seu começo | Importante | `guardado_inicial` + cadastros confirmados |
| RF67 fixa nova | Importante | `pergunta` (fixa_nova, chave única) |
| RF68 ativa/pausada | Importante | `conta_fixa_status`, `pergunta` (fixa_sumiu, fixa_voltou) |

Nenhum requisito Essencial ou Importante ficou sem tabela ou sem cálculo.

## Pontos decididos (12/12/2026)

Kalebe aprovou a etapa 9 inteira em 12/12/2026. Com isso, cada ponto abaixo fica como está escrito: onde há proposta, vale a proposta; onde não há, o modelo fica como está.

1. **"Tipo" do RF10:** nenhum documento diz o que é; a proposta é `categoria.tipo` (gasto ou entrada). Confirmar ou dizer o que era.
2. **Carimbo de hora em UTC** (`criado_em` e as colunas `_em`): o bloco 1 só fala da data do dinheiro; confirmar o UTC para os registros técnicos.
3. **Histórico de antes da `data_inicio` não é gravado:** o RF63 (sugestão) e o RF64 (Seu começo) leem da Pluggy na hora; refazer a sugestão depois pede nova leitura.
4. **Dívida e conta futura sem baixa automática:** não têm `documento` nem `nome_extrato` (bloco 3), então o pagamento pelo banco chega "a conferir" até a pessoa ligar.
5. **RF60 (preferências) fica fora da v1:** o modelo não guarda avisos nem "jeito da IA falar", só o `tema`.
6. **Juros que mudam (RF51) e "faltam 27 dias" (RF58)** são "se der tempo": a `divida_mes` do bloco 3 não entra agora.
7. **`regra` no `_definido_por`:** a RN26 fala em "regra aprendida"; o modelo põe na mesma força as regras fixas do código (transferência, fatura, repetido, baixa automática), para a IA não desfazer o que o código decidiu. Confirmar.
8. **Valor a receber "conta como certo" que atrasa (RN07):** o aviso usa a `pergunta` (`entrada_atrasada`, com o id na `chave`), mas não há onde guardar "não vai vir" para ele: a `excecao_mes` só liga a `entrada`. Hoje a saída seria editar o valor a receber. Dizer se precisa da mesma opção da entrada.
9. **Cartão do banco sem `cartao` cadastrado:** sem dia de fechamento não dá para achar o mês da compra (RN08). A proposta é a revisão pedir o cadastro do cartão na primeira compra e, até lá, a compra ficar "a conferir" no mês da data, com `forma_pagamento = 'outro'`. Confirmar. *Feito na S02 (16/12/2026):* o aviso usa a `pergunta` com a chave `cartao_sem_cadastro:{conta_banco_id}`, uma vez por cartão. As compras que chegaram antes do cadastro vão para a fatura na busca seguinte (27/12/2026; antes ficavam no mês da data).
