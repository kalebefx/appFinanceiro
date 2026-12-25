# Contrato da API e ferramentas da IA (V01)

Etapa 10 do `docs/engenharia.md`. Começou em 12/12/2026. Servidor: Node + Hono, validação com Zod (`docs/tech-stack.md`). Os nomes de tabela e coluna são os do `docs/diagramas/modelo-de-dados.md`. A coleção do Postman com todas as rotas fica em `docs/postman/`.

Todos os blocos foram aprovados por Kalebe em 12/12/2026: o bloco 1 sozinho, e os blocos 2 a 8, escritos de uma vez a pedido dele, com a aprovação da etapa.

**Como ler as tabelas:** "Muda dado" = leva o cabeçalho `Chave-Comando` e devolve `operacao_id` (bloco 1, item 4). Toda rota, menos as duas do login com o Google e o `GET /api/v1/saude`, exige sessão; sem ela, `401 NAO_AUTENTICADO`. Todo corpo é validado com Zod; dado errado dá `400 VALIDACAO`. Esses dois erros não se repetem nas tabelas.

## Bloco 1 · Combinados para toda a API (aprovado em 12/12/2026)

1. **Estilo:** JSON, tudo debaixo de `/api/v1/`. Recursos no plural (`/api/v1/contas-fixas`); ação que não é criar, ler, editar ou excluir ganha caminho próprio (`POST /api/v1/cabe`). Dinheiro e datas como no modelo de dados: centavos inteiros, `AAAA-MM-DD` e `AAAA-MM`.
   *Por quê:* o `/v1` deixa mudar a API sem quebrar o app já instalado (RNF09); o formato igual ao do banco evita conversão no meio do caminho.
   **Valor sem teto de produto** (decidido em 14/12/2026, no lugar do teto de R$ 10 milhões do QA da S01): um valor vai até o limite técnico de R$ 90 bilhões (`9000000000000` centavos); acima disso, `VALIDACAO` "use no máximo R$ 90 bilhões". Se mesmo assim a soma de um mês passar do inteiro exato do JavaScript, o `packages/core` dá erro em vez de um número errado.
   *Por quê:* o produto não limita quanto a pessoa ganha ou gasta. O limite técnico é o ponto em que a conta do mês continua exata: só passaria do inteiro seguro com mais de mil itens desse tamanho no mesmo mês.
   **Outros tetos** (do QA da S01, 13/12/2026; aprovados pela dupla em 15/12/2026): a folga até 100% (`10000`) e o corpo de um pedido até 100 KB; acima disso, `VALIDACAO` ("O pedido é grande demais."). As mensagens padrão do Zod saem em português.
   *Por quê:* sem teto no corpo, qualquer um, até sem sessão, fazia o servidor guardar centenas de MB na memória.
   **Datas e textos** (decidido em 14/12/2026): a data de um lançamento ou de uma baixa, e o mês de uma baixa, vão até 10 anos antes ou depois de hoje, o mesmo alcance do `GET /meses`; fora disso, `VALIDACAO` "use uma data até 10 anos antes ou depois de hoje". Texto da pessoa (descrição, nome, nome do aparelho) não aceita caractere de controle (`\u0000`, quebra de linha, tab): `VALIDACAO` "tire os caracteres invisíveis".
   *Por quê:* `0000-01-01` e `9999-12-31` eram aceitas e caíam fora de qualquer mês que a tela mostra; caractere de controle é invisível na tela e só serve para sujar o banco.
2. **Login:** a volta do Google vira um cookie de sessão que o JavaScript da página não lê (`HttpOnly`, `Secure`, `SameSite=Strict`). O servidor guarda só o hash do token, na tabela `sessao`. Sem senha desde 22/12/2026 (bloco 2).
   *Por quê:* um bug na página não consegue roubar o cookie, e quem lê o banco não consegue usar a sessão (RNF13).
3. **Um formato só de erro:** `{ "erro": { "codigo": "VALIDACAO", "mensagem": "O valor precisa ser maior que zero.", "campos": { "valor_centavos": "maior que zero" } } }`. Códigos fixos: `NAO_AUTENTICADO` 401, `ORIGEM_RECUSADA` 403 (pedido que muda dado com a `Origin` de outro site; 22/12/2026), `VALIDACAO` 400, `NAO_ENCONTRADO` 404, `CONFLITO` 409 (Desfazer que não dá mais, item já excluído), `BANCO_FORA` 502, `ERRO_INTERNO` 500. (O `BLOQUEADO` 429 era do bloqueio da senha e saiu com ela, em 22/12/2026.) A `mensagem` já vem escrita para a pessoa.
   *Por quê:* tela, chat e ferramentas da IA tratam o erro do mesmo jeito, e nada falha calado; a IA lê o `codigo` e explica, sem inventar.
4. **Chave do comando e Desfazer:** toda chamada que muda dado leva o cabeçalho `Chave-Comando` com um código único criado pelo app. A mesma chave duas vezes devolve a resposta da primeira e não repete nada. A chave vale para um pedido só: usada num comando diferente (um Desfazer com a chave de um lançamento, QA da S01, 13/12/2026), em outro item do caminho (`PATCH /lancamentos/8` com a chave do `/7`) ou com outro corpo (14/12/2026), dá `CONFLITO` "Essa chave já foi usada em outro pedido. Tente de novo." O corpo é comparado com as chaves em ordem, então a mesma coisa escrita em outra ordem é o mesmo pedido. A chave tem até 128 caracteres; mais que isso dá `VALIDACAO`. Toda resposta de mudança traz `operacao_id`, que é o que o Desfazer usa.
   *Por quê:* dois toques, internet ruim ou a IA repetindo a chamada não lançam o gasto em dobro (RN28). A chave fica em `operacao.chave_comando`, que não aceita repetido; a impressão do pedido (SHA-256 do comando, do item e do corpo) fica em `operacao.pedido_hash`. Devolver a resposta antiga para um pedido diferente fingiria que ele deu certo.

## Bloco 2 · Login e sessão (aprovado em 12/12/2026; login com Google desde 22/12/2026)

**Entrar com Google (decidido por Kalebe em 22/12/2026, no lugar da senha):**

| Rota | Para quê | Resposta | Atende |
| --- | --- | --- | --- |
| `GET /api/v1/sessao/google` | Começar: leva para a página de login do Google | `302` para o Google + cookie temporário (10 minutos); `302` para `/?entrar=desligado` sem as chaves no `.env` | RNF13 |
| `GET /api/v1/sessao/google/retorno` | O Google devolve a pessoa aqui | `302` para `/` com o cookie da sessão, ou para `/?entrar=recusado`, `cancelado`, `falhou` ou `desligado` | RNF13 |

- **Só entra o e-mail do dono**, escrito no `.env` do servidor (`GOOGLE_EMAIL_DONO`) e confirmado pelo Google (`email_verified`). Outra conta volta com `recusado`, sem dizer qual é o e-mail certo.
  *Por quê:* cada servidor é de uma pessoa só. Sem essa trava, qualquer conta Google entraria.
- **O app nunca vê a senha do Google** nem guarda os tokens dele: usa a resposta uma vez, para saber o e-mail, e abre a sessão de sempre (90 dias, renovada a cada uso). Pede só `openid email`.
- **Com a sessão aberta, o Google não é consultado.** Se ele sair do ar, quem já entrou continua usando.
- **São páginas, não chamadas da tela** (22/12/2026, na implementação): a tela abre `/api/v1/sessao/google` com um link comum, nunca com `fetch`. Por isso a resposta é sempre um `302`, também no erro, e não o JSON de erro do bloco 1. O destino é sempre `/`, sem parâmetro que o mude. As duas respondem `Cache-Control: no-store`. A tela explica cada `entrar`: `recusado` (a conta não é a do dono), `cancelado` (a pessoa desistiu), `falhou` (tentar de novo: o Google não respondeu, passou de 10 minutos ou a volta não confere) e `desligado` (faltam as chaves).
- **As chaves são opcionais e vêm juntas**, como as da Pluggy: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_EMAIL_DONO` e `URL_DO_APP`. O endereço de retorno sai sempre de `URL_DO_APP`, nunca do cabeçalho `Host`. Passo a passo em `infra/LEIA-ME.md`, passo 9.
- **O que protege a volta:** `state`, `nonce` e PKCE (S256), novos a cada entrada. O `state` é conferido antes de tudo; depois, no ID token, `iss`, `aud`, `exp`, `nonce`, `email_verified` (`true`, ou o texto `"true"` do exemplo do Google) e o e-mail. A assinatura do ID token não é conferida, porque ele vem direto do Google, por HTTPS e com a chave secreta, caso em que a documentação do Google diz que se pode confiar nele. Se o Google não responder em 10 segundos, volta com `falhou`.
- **Freio na volta (22/12/2026, QA da S03):** no máximo 10 por minuto por endereço e 60 ao todo, contando só as que têm o `state` certo e chamariam o Google. Acima disso, `falhou`; no minuto seguinte, volta a funcionar. A ida não tem freio: não chama ninguém nem guarda nada.
- **O cookie temporário** é um por entrada (`google_<state>`), `HttpOnly`, `Secure`, `SameSite=Lax`, só para o caminho `/api/v1/sessao/google`, e é apagado na volta. O da sessão continua `SameSite=Strict`.
  *Por quê:* a volta do Google é uma navegação que vem de outro site, e um cookie `Strict` não chegaria nela. Um por entrada deixa duas abas entrarem ao mesmo tempo. Depois do login, a tela lê a sessão com um pedido do próprio site, que já leva o cookie `Strict`.
- **A sessão aberta pelo Google fica sem nome de aparelho** (`aparelho` = `null`): o login começa por um link, sem corpo. Nenhuma tela usa esse nome hoje.
- **A senha saiu do código em 22/12/2026,** junto com a troca da tela Entrar: `POST /sessao`, `PUT /senha`, o bloqueio por tentativas, o cookie `aparelho` e o comando `pnpm senha`. As colunas `senha_hash`, `tentativas_erradas` e `bloqueado_ate` da `configuracao` e a tabela `aparelho_conhecido` continuam no banco, sem uso.
  *Por quê:* migração neste projeto só acrescenta, para a versão anterior abrir o mesmo banco se for preciso voltar.

**A sessão:**

| Rota | Para quê | Corpo → resposta | Erros | Atende |
| --- | --- | --- | --- | --- |
| `GET /api/v1/sessao` | O app saber se está logado | → `{ aparelho, expira_em }` | — | RNF13 |
| `DELETE /api/v1/sessao` | Sair (Ajustes › Conta) | → `204` | — | RNF13 |
| `DELETE /api/v1/sessoes` | Sair de todos os aparelhos, inclusive deste (Ajustes › Conta, com confirmação; 22/12/2026) | → `204` | — | RNF13 |
| `GET /api/v1/sessao/push` | A chave pública para o app assinar a notificação (S02, Tarefa 11, 16/12/2026) | → `{ chave_publica }`, `null` sem as chaves VAPID | — | RF27, RF46 |
| `PUT /api/v1/sessao/push` | Guardar a assinatura de notificação deste aparelho | `{ assinatura }` → `204` | `VALIDACAO` | RF27, RF46 |

- **A assinatura de notificação (S02, Tarefa 11, 16/12/2026)** é a do navegador (`PushSubscription.toJSON()`: `endpoint` HTTPS e `keys.p256dh`, `keys.auth`) e fica na sessão do aparelho (`sessao.push_assinatura_json`), gravada direto, como a sessão. Sair apaga a sessão e, com ela, a assinatura. Quando o serviço de push responde que ela não vale mais (404 ou 410), o servidor apaga a assinatura daquela sessão. O `endpoint` aceita qualquer endereço HTTPS: só quem tem sessão grava, e o conteúdo vai criptografado; limitar aos serviços conhecidos (Google, Apple, Mozilla) fica para depois, se precisar.
- **"Sair de todos os aparelhos" (22/12/2026)** fecha todas as sessões, inclusive a de quem pediu, e apaga as assinaturas de notificação que ficam nelas. Cada aparelho precisa entrar de novo. Como o `DELETE /sessao`, não leva `Chave-Comando` nem tem Desfazer.
  *Por quê:* é o que a pessoa usa quando perde o celular, e, sem senha, não há outra forma de derrubar as outras sessões.
- **Sair apaga também o que o aparelho guardou** (meses, lançamentos, conversa) para abrir sem internet.
- **A sessão dura 90 dias** e é renovada a cada uso, no banco e no cookie.
  *Por quê:* o RNF13 pede sessão que fica aberta no celular.
- **Login e sessão não passam pela camada de comandos nem levam `Chave-Comando`** (decidido em 13/12/2026, na Tarefa 6 da S01). Gravam direto na tabela `sessao`, como `operacao` e `execucao`.
  *Por quê:* são estado de segurança do sistema, não dado da pessoa. Pelo registro de operações, um "Sair" poderia ser desfeito.
- **Sem sessão, toda rota de `/api/v1/` responde `401 NAO_AUTENTICADO`**, menos `GET /api/v1/sessao/google`, `GET /api/v1/sessao/google/retorno` e `GET /api/v1/saude`. É assim que o app sabe que precisa mostrar a tela Entrar (`GET /api/v1/sessao`).

## Bloco 3 · Meses, "cabe?" e Guardado (aprovado em 12/12/2026)

Tudo aqui é resultado da mesma função pura de `packages/core` (seção 5.7 do design). As rotas de leitura não gravam nada.

| Rota | Para quê | Corpo → resposta | Erros | Atende |
| --- | --- | --- | --- | --- |
| `GET /api/v1/meses?de=&ate=` | Os blocos do "Seu ano" (padrão: mês atual + 11) | → `[{ mes, entradas_certas_centavos, fixas_centavos, parcelas_centavos, futuras_centavos, dia_a_dia_centavos, desejos_centavos, buraco_anterior_centavos, guardado_centavos, livre_centavos, folga_centavos, situacao }]`, com `situacao` = `cabe`, `apertado` ou `negativo` | — | RF20, RF21, RF53, RN02–RN04, RN13, RN14 |
| `GET /api/v1/meses/{mes}` | O mês em detalhe: cada linha prevista ou real | → `{ ...resumo, linhas: [{ tipo, descricao, previsto_centavos, real_centavos, estado, ligado_a }] }`, com `tipo` = `entrada`, `conta_fixa`, `parcela`, `fatura_sem_registro` ou `dia_a_dia` e `estado` = `previsto`, `real`, `atrasado`, `a_receber`, `incerto` ou `a_conferir` (conta fixa do mês atual que passou do vencimento sem pagamento vem `atrasado`, 14/12/2026; `parcela`, `fatura_sem_registro` e `a_conferir` desde a S02, 15/12/2026) | `NAO_ENCONTRADO` | RF05, RF06, RF17, RN03, RN05, RN07 |
| `POST /api/v1/cabe` | Responder "cabe?" sem gravar | `{ numero_parcelas, valor_parcela_centavos, primeira_parcela_centavos?, mes?, cartao_id?, desejo_id? }` → `{ resposta, mes_que_aperta, primeiro_mes_que_cabe, guardado_necessario_centavos, reservas_necessarias: [{ mes, valor_centavos }], meses: [{ mes, livre_antes_centavos, livre_depois_centavos, situacao }] }`, com `resposta` = `cabe`, `apertado`, `cabe_com_guardado` ou `nao_cabe` | — | RF22, RF23, RF29, RN13–RN16 |
| `GET /api/v1/guardado` | Quanto há guardado | → `{ valor_centavos, inicial_centavos, mes_inicio, meses_fechados_centavos, reservado_centavos, reservas: [{ id, mes, valor_centavos, desejo_id }], sugestao_inicial_centavos, diferenca_saldo_centavos }` | — | RN17 |
| `PUT /api/v1/guardado-inicial` | Definir o valor inicial (Seu começo, Ajustes) | `{ valor_centavos, mes_inicio }` → muda dado | — | RF64, RN17 |
| `POST /api/v1/reservas` | Cobrir um mês ou um desejo com o Guardado | `{ mes, valor_centavos, desejo_id? }` → muda dado | `CONFLITO` (Guardado não cobre) | RF47, RN16, RN18 |
| `DELETE /api/v1/reservas/{id}` | Tirar a reserva | → muda dado | `NAO_ENCONTRADO` | RN18 |
| `GET /api/v1/ajustes` | Dia a dia e folga em vigor | → `{ desde_mes, dia_a_dia_centavos, folga_pct_centesimos, folga_minima_centavos, sugestao_dia_a_dia_centavos }` | — | RF63, RN13 |
| `PUT /api/v1/ajustes` | Mudar dia a dia ou folga (vale do mês atual em diante) | `{ dia_a_dia_centavos?, folga_pct_centesimos?, folga_minima_centavos? }` → muda dado | — | RF63, RN04, RN13 |

- **O servidor sempre calcula; o app nunca manda número calculado.** O `mes_caixa`, a sobra e a resposta do "cabe?" saem só do servidor.
  *Por quê:* se o app mandasse a conta pronta, um app velho ou com bug gravaria número errado; e a tela, o chat e a IA dariam números diferentes (RN02).
- **O "Mudar de mês" do desejo usa o `POST /api/v1/cabe` uma vez para cada um dos 12 meses**, pelo `GET /api/v1/desejos/{id}/onde-cabe` (bloco 5).
  *Por quê:* uma conta só, igual em todo lugar.
- **Ajustes antes do primeiro valor (S01, 13/12/2026):** sem nenhum dia a dia definido, o `GET /api/v1/ajustes` devolve `desde_mes` e `dia_a_dia_centavos` como `null`, com a folga padrão (500 e 5000). O primeiro `PUT` precisa trazer `dia_a_dia_centavos`; sem ele, `400 VALIDACAO` no campo. Um `PUT` no mesmo mês atualiza a linha daquele mês em vez de criar outra (`desde_mes` é único). O `PUT` devolve `{ operacao_id, item }`, com o item no formato do `GET`.
  *Por quê:* inventar um dia a dia de R$ 0 daria uma sobra falsa; e a linha por mês segue o modelo de dados (bloco 4, item 3).
- **Meses na S01 (13/12/2026, Tarefa 8):** `de` e `ate` são opcionais (sem `de`, o mês de hoje; sem `ate`, `de` + 11). Mês fora de `AAAA-MM`, `ate` antes de `de`, mais de 36 meses num pedido ou mês a mais de 10 anos de hoje dão `400 VALIDACAO` no campo. O `GET /api/v1/meses/{mes}` responde para qualquer mês nesse alcance (o `NAO_ENCONTRADO` da tabela não acontece na S01); as linhas da S01 são `entrada`, `conta_fixa` e `dia_a_dia`, e o estado `a_receber` chega com os valores a receber. Na S02 (15/12/2026) chegam as linhas `parcela` (uma por parcela do mês, `ligado_a` = a compra parcelada) e `fatura_sem_registro` (a parte do pagamento da fatura sem compra registrada, RN10, `ligado_a` = o pagamento), e o estado `a_conferir`: na fatura sem registro e na entrada ou conta fixa ocupada por um lançamento ainda sem ligação (RN03).
  *Por quê:* a conta anda mês a mês desde hoje, por causa do buraco que passa adiante (RN14); um mês em 9999 viraria milhares de meses calculados num pedido só.
- **O "cabe?" na S03 (18/12/2026, Tarefa 5):**
  - `POST /cabe` só lê: não pede a `Chave-Comando` e não grava operação. `numero_parcelas` vai de 1 a 72. Sem `mes`, vale o mês de hoje; com `cartao_id`, o mês da fatura de uma compra feita hoje (RN08), e mandar o `mes` junto dá `VALIDACAO` no `mes`. Sem `primeira_parcela_centavos`, ela é igual à parcela; à vista com as duas diferentes dá `VALIDACAO`. Com `desejo_id`, o desejo sai da conta antes, para não contar duas vezes. `400 VALIDACAO`: mês que já passou (nunca um erro interno), mês a mais de 10 anos, cartão ou desejo que não existe.
  - O `cabe_com_guardado` chegou na S05 (abaixo). `meses` vai do mês de hoje até 11 meses depois, ou até a última parcela.
  - A conta é o `cabe` do `packages/core`; o servidor só lê os dados e tira o desejo avaliado (`responderCabe`, a mesma função da ferramenta `cabe` do chat).
  - `GET /meses/{mes}` ganha as linhas `divida` (`ligado_a` = a dívida) e `desejo` (`ligado_a` = o desejo). O desejo comprado à vista vem pelo real, com o nome do desejo.
  - A entrada ou conta fixa excluída com o mês já recebido ou pago vem em `GET /meses/{mes}` com o nome dela, `estado` = `real` e `ligado_a` = `null`: não há mais cadastro para abrir (RN03, 23/12/2026).
  *Por quê:* o mês que já passou não tem como receber compra nova, e o core recusa; a rota responde antes, com o campo certo.

- **O Guardado na S05 (25/12/2026, cards 5.1 a 5.5):**
  - Sem o valor inicial, os cinco números do `GET /guardado` vêm `null`, e o "cabe?" responde como antes. O `mes_inicio` é o mês de hoje ou um que já passou, e o valor pode ser negativo.
    *Por quê:* inventar R$ 0 daria um "não cabe" falso.
  - A `sugestao_inicial_centavos` é o saldo das contas **no começo do mês de hoje**: o saldo de agora menos o que andou no mês. A `diferenca_saldo_centavos` compara esse saldo com o Guardado antes das reservas. As duas vêm `null` sem conta ligada.
    *Por quê:* o mês atual só entra no Guardado quando fecha; com o saldo de hoje, ele contaria duas vezes (RN17).
  - `cabe_com_guardado`: o `guardado_necessario_centavos` é a soma das `reservas_necessarias`, o que falta em cada mês que a compra deixou abaixo de zero. O `primeiro_mes_que_cabe` continua sendo o primeiro mês em que cabe **sem** o Guardado. Nas outras respostas, `null` e lista vazia. O `onde-cabe` e o `cabe` do `GET /desejos` usam a mesma conta, com o `motivo` "usando R$ 200 do Guardado".
  - `POST /desejos` aceita `usar_guardado_centavos`, o valor que a pessoa viu e confirmou: guarda o desejo e reserva, numa operação só. O servidor calcula de novo, e valor diferente dá `409 CONFLITO`, sem gravar nada. Para o desejo que já está na lista, `POST /desejos/{id}/usar-guardado` `{ valor_centavos }`, com o `guardado_necessario_centavos` do `cabe` dele no `GET /desejos`.
  - `POST /reservas` responde 201, com o `mes` de hoje em diante (`400 VALIDACAO`); sem valor inicial ou acima do que há, `409 CONFLITO`. Mudar o mês ou o valor do desejo, desistir, excluir ou comprar em outro mês devolve a reserva dele ao Guardado, no mesmo comando.
  - `GET /meses` ganha o `guardado_centavos` (zero no mês fechado, RN18), e `GET /meses/{mes}`, uma linha `guardado` por reserva (`ligado_a` = a reserva).
  - Se o Guardado se afasta mais de R$ 100 do saldo, a busca do banco deixa um `aviso` na revisão, uma vez para cada valor inicial.

## Bloco 4 · Lançamentos (aprovado em 12/12/2026)

| Rota | Para quê | Corpo → resposta | Erros | Atende |
| --- | --- | --- | --- | --- |
| `GET /api/v1/lancamentos?mes=&de=&ate=&categoria_id=&conferido=&origem=&busca=&cursor=` | Tela Lançamentos e consultas da IA | → `{ itens: [...], proximo_cursor }` (50 por página) | — | RF10, RF21 |
| `GET /api/v1/lancamentos/somas?de=&ate=&agrupar=` | Somar por categoria ou por mês | → `[{ grupo, rotulo, total_centavos, quantidade }]`, com `agrupar` = `categoria` ou `mes` | — | RNF03 |
| `GET /api/v1/lancamentos/{id}` | Um lançamento, com o bruto do banco quando houver | → lançamento + `bruto` | `NAO_ENCONTRADO` | RF11 |
| `POST /api/v1/lancamentos` | Lançar à mão (tela) | `{ sentido, valor_centavos, data, descricao, categoria_id, forma_pagamento, cartao_id? }` → muda dado + o lançamento com `mes_caixa` | — | RF10, RF11, RN01, RN08, RN27 |
| `PATCH /api/v1/lancamentos/{id}` | Corrigir categoria, descrição ou ligação; valor e data só se não veio do banco | campos a mudar → muda dado | `NAO_ENCONTRADO`; valor ou data de lançamento do banco dá `VALIDACAO`; `sentido` dá `VALIDACAO` "o sentido não muda: exclua e anote de novo" | RF28, RN26 |
| `POST /api/v1/lancamentos/{id}/conferir` | Marcar como conferido | → muda dado | `NAO_ENCONTRADO` | RN03 |
| `POST /api/v1/lancamentos/{id}/juntar` | Juntar dois que são o mesmo | `{ com_id }` → muda dado | `NAO_ENCONTRADO`, `CONFLITO` | RF43, RN20, RN21 |
| `DELETE /api/v1/lancamentos/{id}` | Tirar da conta | → muda dado | `NAO_ENCONTRADO` | RNF05 |
| `POST /api/v1/baixas` | Dar baixa à mão: "recebi", "paguei por fora", parcela recebida ou paga | `{ tipo, id, mes?, numero_parcela?, valor_centavos?, data?, forma_pagamento?, cartao_id?, lancamento_id? }` → muda dado | `NAO_ENCONTRADO`, `CONFLITO` (já tem baixa) | RF03, RF54, RN07, RN24 |

- **Corrigir a categoria de um lançamento do banco ensina uma regra.** O `PATCH` marca `categoria_definida_por = pessoa` e cria a `regra_aprendida` pelo documento ou pela descrição.
  *Por quê:* a correção da pessoa vira aprendizado (RF28) e nunca é desfeita pela Pluggy ou pela IA (RN26).
  - **Detalhes (16/12/2026, Tarefa 8 da S02):** a chave sai do bruto: o `documento_contraparte`, se ele tem; senão, a `descricao` do banco normalizada (sem acento, em maiúsculas, um espaço entre as palavras). A regra é criada no mesmo comando do `PATCH`, e um Desfazer volta as duas coisas. Se já existe uma regra com aquela chave, ela não muda: a correção vale só para aquele lançamento, como no caso difícil da RN26 ("JOAO S. = Lanche", e um dia só Presente). Tirar a categoria (`categoria_id: null`) e corrigir um lançamento feito à mão não ensinam nada. O texto anterior dizia "cria ou atualiza"; a RN26 manda não atualizar.
- **Conferir (16/12/2026, Tarefa 8 da S02):** `POST /lancamentos/{id}/conferir`, sem corpo, marca `conferido = 1` e devolve `{ operacao_id, item }`, com Desfazer. O lançamento que já foi conferido dá `409 CONFLITO` "Esse lançamento já foi conferido.", para um toque repetido não gravar uma mudança vazia. Conferir não liga nem responde a pergunta da revisão: a ligação continua pelo `POST /baixas`, e a pergunta, pela revisão.
  *Por quê:* o "a conferir" é o `conferido = 0` (modelo de dados, bloco 5, item 3); a tela Lançamentos já mostra o botão.
- **Excluir depende da origem.** Lançamento do banco não é apagado: vira `estado = fora_da_conta`, `motivo_fora = pessoa`. Lançamento feito à mão é apagado de vez; o registro de operações guarda como ele era.
  *Por quê:* o bruto do banco nunca some (busca seguinte o traria de volta), e o Desfazer precisa do "antes" (bloco 1 do modelo de dados, item 4).
- **Uma rota só para toda baixa à mão.** O `tipo` diz o que está sendo baixado: `entrada`, `conta_fixa`, `conta_futura`, `compra_parcelada`, `divida` ou `valor_a_receber`. Com `lancamento_id`, liga um lançamento que já existe; sem ele, cria um lançamento à mão ligado.
  *Por quê:* as seis baixas fazem a mesma coisa (ligar um lançamento a uma previsão); seis rotas iguais seriam seis lugares para errar.
- **Detalhes dos lançamentos na S01 (13/12/2026, Tarefa 8):**
  - Toda mudança devolve `{ operacao_id, item }`, com o lançamento inteiro (colunas do modelo de dados; sim/não como `1` e `0`). O `POST /lancamentos` responde `201`.
  - `POST /lancamentos`: grava `origem = tela`, `conferido = 1`, `estado = interpretado` e `mes_caixa` = mês da data. A data pode ser futura, até 10 anos (14/12/2026): o lançamento conta no mês dele, inclusive num mês que ainda é só previsão (RN04). `categoria_id` é opcional e tem de ser uma categoria não excluída do tipo certo (gasto na saída, entrada na entrada); com ela, `categoria_definida_por = pessoa`. `forma_pagamento` é obrigatória na saída. No cartão (S02, 15/12/2026): `forma_pagamento = cartao` pede o `cartao_id` de um cartão não excluído (sem ele, `VALIDACAO` "escolha o cartão" no `cartao_id`), o `cartao_id` só vem com `forma_pagamento = cartao`, cartão é só para saída, e o `mes_caixa` é o mês da fatura da compra (`mesDaFatura`, RN08), não o da data. Qualquer campo com "numero" ou "number" no nome dá `VALIDACAO` no campo: o número do cartão nunca é aceito nem gravado.
  - `GET /lancamentos`: na S01, só o filtro `mes` (mês de caixa), sem páginas: até 500 itens, os mais novos primeiro, com `proximo_cursor` sempre `null`; passando de 500, `400 VALIDACAO` no `mes` pede um mês, em vez de cortar a lista calada. Os outros filtros chegam com a tela Lançamentos. O `GET /lancamentos/{id}` traz `bruto: null` (o bruto chega com o banco, na S02).
  - `PATCH /lancamentos/{id}`: muda `valor_centavos`, `data`, `descricao`, `categoria_id`, `forma_pagamento` ou `cartao_id`; o lançamento inteiro, como vai ficar, passa pelas travas do `POST`. Mudar a data ou o cartão recalcula o `mes_caixa` (o mês da data, ou o da fatura no cartão), menos no lançamento com ligação (baixa, parcela ou fatura), que continua no mês dela (RN06). Trocar a forma de pagamento de `cartao` para outra tira o `cartao_id` junto (15/12/2026). A ligação muda pelo `POST /baixas`.
  - `POST /baixas`, na S01 só com `tipo` = `entrada` ou `conta_fixa`. Sem `lancamento_id`, cria o lançamento ligado com o nome da previsão, o `valor_centavos` informado ou o previsto, a `data` informada ou hoje e, na conta fixa, a `forma_pagamento` informada ou `outro`; responde `201`. Com `lancamento_id`, liga o lançamento que já existe e responde `200`; nesse caso `valor_centavos`, `data` e `forma_pagamento` não vão (dão `VALIDACAO`), porque valem os do lançamento. O `mes` padrão é o mês da data. Conta fixa paga no cartão (S02, 15/12/2026): `forma_pagamento = cartao` com o `cartao_id`, que só vem junto com ela; o lançamento continua no mês da conta (RN06), não no da fatura. Entrada de um mês só aceita baixa no mês dela. `409 CONFLITO`: a previsão já tem baixa naquele mês, ou o lançamento já está ligado a outra previsão ou fora da conta.
  *Por quê:* o lançamento assume o mês da previsão (RN06) sem a tela mandar conta pronta; e nenhum campo é ignorado calado.

- **Busca e somas (18/12/2026, Tarefa 7 da S03):**
  - `GET /lancamentos` só com `mes`, ou sem nada, responde como na S01 (até 500, sem páginas). Com qualquer outro filtro ou com `cursor`, vem em páginas de 50, dos mais novos para os mais velhos (a `data` e, no mesmo dia, o `id`). O `proximo_cursor` é `AAAA-MM-DD_id`, o último item da página, e vem `null` na última; a próxima página não repete nem pula lançamento do mesmo dia. Filtros: `mes` (mês de caixa), `de` e `ate` (a `data`, entrando os dois dias), `categoria_id`, `conferido` (`0` ou `1`), `origem` (`banco`, `chat` ou `tela`) e `busca` (até 100 letras). A `busca` olha a descrição sem diferenciar maiúscula nem acento ("onibus" acha "Ônibus"), e `%` e `_` são letras comuns. A lista traz todo estado, como antes. `400 VALIDACAO` no campo: filtro fora do formato, `cursor` inválido ou `ate` antes de `de`.
  - `GET /lancamentos/somas?de=&ate=&agrupar=`: os três obrigatórios. Soma os gastos interpretados com a `data` no período (o mesmo filtro da lista); o estorno no cartão (RN08, `ehEstorno` do `packages/core`) entra negativo, e o que está fora da conta ou juntado não entra. `quantidade` conta os lançamentos somados, estornos junto. Por `categoria`, o `grupo` é o id da categoria (ou `sem_categoria`, rótulo "Sem categoria") e o maior total vem primeiro; por `mes`, o `grupo` e o `rotulo` são o mês de caixa `AAAA-MM`, na ordem dos meses. A tela e a ferramenta `somar` do chat usam a mesma função.
  *Por quê:* o cursor só com o `id` pulava lançamentos, porque a lista é pela data; e `LIKE` trataria `%` como coringa.
- **Juntar à mão (16/12/2026, Tarefa 10 da S02):** `POST /lancamentos/{id}/juntar` `{ com_id }` junta um lançado à mão (tela ou chat) com um do banco, em qualquer ordem. Fica valendo o do banco, com o valor e a data dele e a categoria e a baixa da pessoa; o de mão vira `juntado` (RN21), com `estado_definido_por = pessoa`. Responde `{ operacao_id, item }`, com o do banco, e tem Desfazer. `409 CONFLITO`: os dois são do banco ou os dois à mão, um deles já não conta (fora da conta ou juntado), um entrou e o outro saiu, ou os dois já têm baixa.
  *Por quê:* a busca só junta sozinha o que é igual e pergunta o parecido; a pessoa precisa de um jeito de juntar o resto.
- **"Paguei esta parcela" da dívida (18/12/2026, Tarefa 5 da S03):** o `POST /baixas` aceita `tipo: divida`, com `numero_parcela` (sem ele, vale a primeira parcela ainda sem lançamento). Sem `lancamento_id`, cria o lançamento ligado, com o valor previsto daquela parcela, a descrição "Geladeira (1/3)" e a forma `outro` se não vier; com `lancamento_id`, liga o gasto que já existe. Nos dois casos, o lançamento fica no mês daquela parcela (RN06). O `mes` não vale para a dívida, e o `numero_parcela` só vale para ela: os dois dão `VALIDACAO` fora do lugar. `409 CONFLITO`: a parcela já foi paga, ou todas já foram. A dívida não tem baixa automática pelo banco na V01 (decisão 7 do plano da S03). O lançamento que já tem qualquer ligação (também parcela, desejo ou fatura) dá `409 CONFLITO` "Esse lançamento já está ligado a outra previsão.". Com `lancamento_id`, a pergunta de ligação ainda aberta daquele lançamento ("é qual previsão?") fica respondida no mesmo comando ("Ligado a Geladeira (1/3)"), e o Desfazer a reabre.
  *Por quê:* a RN23 só fala de conta fixa e entrada; até a pessoa ligar, o Pix conta no dia a dia e a parcela prevista também, então o mês aparece pior do que é, nunca melhor.
- **Pagar uma conta futura (25/12/2026, card 4.3 da S04):** o `POST /baixas` aceita `tipo: conta_futura`, com ou sem `lancamento_id`. O lançamento fica no mês em que o dinheiro saiu, ou no da fatura se foi no cartão (RN12), e não no do vencimento; por isso o `mes` e o `numero_parcela` dão `VALIDACAO`. Leva a categoria da conta futura, se o lançamento não tem uma. `409 CONFLITO`: ela já foi paga. Corrigir a data do pagamento recalcula o `mes_caixa`. O cadastro (`/contas-futuras`) devolve também `paga` e `lancamento_id`, que não são colunas.
  *Por quê:* conta única não se repete, então o mês real é o mais honesto (RN12). Sem baixa automática pelo banco: a conta futura não guarda o nome do extrato.
- **A ligação passa junto quando dois lançamentos são o mesmo (18/12/2026, Tarefa 5 da S03):** ao juntar o lançado à mão no do banco (RN21) ou o pendente no confirmado (RN20), passam a previsão, a parcela da compra ou da dívida (com o número) e o desejo comprado. O mês vai junto só quando está preso à ligação (RN06); o desejo comprado não tem mês previsto e fica no mês do lançamento do banco. Pelo mesmo motivo, corrigir a data de um desejo comprado à vista recalcula o `mes_caixa`, como num gasto comum.
  *Por quê:* sem isso, a TV marcada como comprada cairia no dia a dia quando o banco trouxesse a compra (foco da revisão 1 do plano da S03).

## Bloco 5 · Cadastros (aprovado em 12/12/2026)

Todos os cadastros seguem o mesmo padrão de cinco rotas. `{recurso}` é um de: `entradas`, `contas-fixas`, `cartoes`, `compras-parceladas`, `contas-futuras`, `dividas`, `valores-a-receber`, `desejos`, `categorias`. Os campos do corpo são as colunas da tabela correspondente no modelo de dados.

| Rota | Para quê | Corpo → resposta | Erros |
| --- | --- | --- | --- |
| `GET /api/v1/{recurso}` | Listar (sem os excluídos) | → `[...]` | — |
| `GET /api/v1/{recurso}/{id}` | Um item | → item | `NAO_ENCONTRADO` |
| `POST /api/v1/{recurso}` | Cadastrar | colunas da tabela → muda dado + item | — |
| `PATCH /api/v1/{recurso}/{id}` | Editar | campos a mudar → muda dado | `NAO_ENCONTRADO` |
| `DELETE /api/v1/{recurso}/{id}` | Excluir: com lançamento ligado, ganha `excluido_em`; sem, é apagado | → muda dado | `NAO_ENCONTRADO` |

Atende: RF01, RF02, RF07, RF08, RF14, RF15, RF16, RF18, RF19, RF22, RF52, RNF12.

Rotas próprias:

| Rota | Para quê | Corpo → resposta | Erros | Atende |
| --- | --- | --- | --- | --- |
| `POST /api/v1/contas-fixas/{id}/pausar` | Pausar a partir do mês. O `item` das contas fixas traz o `status`: cada mudança, com o `desde_mes` | `{ desde_mes }` → muda dado | `CONFLITO` (já pausada) | RF68, RN24 |
| `POST /api/v1/contas-fixas/{id}/reativar` | Reativar a partir do mês | `{ desde_mes }` → muda dado | `CONFLITO` (já ativa) | RF68, RN24 |
| `POST /api/v1/entradas/{id}/excecoes` | "Não vai vir" ou "data nova" neste mês | `{ mes, tipo, data_nova? }` → muda dado | `NAO_ENCONTRADO` | RF06, RN05 |
| `DELETE /api/v1/entradas/{id}/excecoes/{excecao_id}` | Tirar a exceção | → muda dado | `NAO_ENCONTRADO` | RN05 |
| `GET /api/v1/cartoes/{id}/faturas?mes=` | A fatura prevista do cartão no mês | → `{ mes, vencimento, compras: [...], parcelas: [...], total_centavos, pago_centavos, sem_registro_centavos }` | `NAO_ENCONTRADO` | RF17, RN08, RN10 |
| `POST /api/v1/dividas/calcular` | Ver parcela e juros antes de cadastrar | `{ total_centavos, numero_parcelas, juros_mes_centesimos? }` → `{ valor_parcela_centavos, primeira_parcela_centavos, total_juros_centavos }` | — | RF19, RN11 |
| `GET /api/v1/desejos/{id}/onde-cabe` | "Mudar de mês": em quais dos 12 meses cabe, e o motivo quando não cabe | → `[{ mes, resposta, motivo }]` | `NAO_ENCONTRADO`, `CONFLITO` (já comprado ou desistido) | RF24, RN15 |
| `POST /api/v1/desejos/{id}/comprar` | Marcar como comprado | `{ data, forma_pagamento, cartao_id?, valor_centavos? }` → muda dado; à vista vira lançamento, parcelado vira `compra_parcelada` | `NAO_ENCONTRADO`, `CONFLITO` (já comprado ou desistido) | RF25, RN04 |
| `POST /api/v1/desejos/{id}/desistir` | Desistir, sem bronca | → muda dado | `NAO_ENCONTRADO`, `CONFLITO` (já comprado ou desistido) | RF25 |

- **Detalhes do padrão de cadastro (S01, 13/12/2026, com entradas, contas fixas e categorias):**
  - Toda mudança devolve `{ operacao_id, item }`; o `POST` responde `201`. No `DELETE`, `item` é o item com `excluido_em` (tinha lançamento ligado) ou `null` (foi apagado). Excluir de novo dá `409 CONFLITO`; ler ou editar um item excluído dá `404 NAO_ENCONTRADO`.
  - O `PATCH` muda só os campos que vieram (corpo vazio é `VALIDACAO`), mas o item inteiro, como vai ficar, passa pelas mesmas travas do cadastro. Ex.: mudar só o `dia_inicio` para depois do `dia_fim` gravado dá `VALIDACAO` no `dia_fim`.
  - Campos de sim/não (`recorrente`, `valor_varia`) vão como `1` e `0`, iguais ao banco.
  - A entrada vem com `excecoes: [{ id, mes, tipo, data_nova }]`. Uma exceção nova para o mesmo mês troca a anterior (vale a última, como no status da conta fixa); a `data_nova` não pode ser antes do mês. O `POST .../excecoes` responde `201 { operacao_id, item }`.
  - Conta fixa nova nasce com uma linha `ativa` em `conta_fixa_status`, desde o mês de hoje, no mesmo comando (o Desfazer leva as duas).
  - Categoria: o `codigo` não entra pela API (é só das 8 de começo); a `ordem` é opcional e, sem ela, a nova vai para o fim; o `tipo` não muda depois de criada; nome repetido entre as não excluídas dá `VALIDACAO` no `nome`. Excluir uma das 8 de começo só marca `excluido_em`, mesmo sem lançamento, para não perder o `codigo`. Desfazer uma exclusão quando outra categoria ativa já tem o mesmo nome dá `409 CONFLITO`.
  - **Editar ou excluir o que já foi pago ou recebido (22/12/2026, QA de uso da S03):** o lançamento de verdade não muda, e a conta do mês não dobra nem some.
    - Entrada e conta fixa: o valor e o dia novos valem para os meses sem pagamento. A entrada de um mês só que já caiu não muda de `mes`: `VALIDACAO` no `mes`, "Esse dinheiro já caiu. Se vem outro, cadastre uma entrada nova: o que caiu continua anotado.". Mandar o mesmo `mes` pode.
    - Excluir uma entrada ou conta fixa citada por uma pergunta da revisão só marca `excluido_em`. A pergunta ainda aberta sai no mesmo comando (o Desfazer a devolve), e o lançamento dela fica no dia a dia. A categoria usada por uma compra parcelada ou por uma regra aprendida também só é marcada.
    *Por quê:* mudar o mês do bico de R$ 500 que já caiu deixava o real em dezembro e a previsão em janeiro: R$ 1.000. E a exclusão com pergunta ou regra ligada dava `ERRO_INTERNO`.
  *Por quê:* um formato só para a tela e a IA, e as travas do banco aparecem como erro no campo certo, nunca como erro interno.
- **Cartões e compras parceladas (S02, 15/12/2026, Tarefa 4):**
  - `cartoes`: `{ apelido, dia_fechamento, dia_vencimento, limite_centavos?, conta_banco_id? }`. Qualquer campo com "numero" ou "number" no nome dá `VALIDACAO` "o número do cartão nunca é guardado: use só o apelido", no `POST` e no `PATCH`. O `conta_banco_id` tem de existir e ter um cartão só. Mudar o `dia_fechamento` ou o `dia_vencimento` leva os gastos à mão daquele cartão, sem ligação, para o mês da fatura nova (RN08), na mesma operação: o Desfazer volta tudo junto. A compra parcelada guarda só o `primeiro_mes`, então não muda sozinha: para mudá-la, mande a `data_compra` de novo. Excluir um cartão com gasto, compra parcelada ou pagamento de fatura ligado só marca `excluido_em`: os gastos continuam contando, mas não entra gasto novo nele (`VALIDACAO` "esse cartão não existe"). Desfazer o cadastro de um cartão que já tem gasto dá `409 CONFLITO` "Isso já está em uso. Desfaça antes o que usa este item.".
  - `compras-parceladas`, o corpo: `{ descricao, numero_parcelas (2 a 72), total_centavos | valor_parcela_centavos, cartao_id?, data_compra?, primeiro_mes?, categoria_id? }`. Com `cartao_id`, a `data_compra` é obrigatória e o `primeiro_mes` sai da fatura dela (`mesDaFatura`, RN08); mandar `primeiro_mes` junto dá `VALIDACAO`. Sem cartão (carnê, boleto), o `primeiro_mes` é obrigatório e a `data_compra` dá `VALIDACAO`. Com `total_centavos`, as parcelas saem de `dividirParcelas` (os centavos que sobram na 1ª; o total precisa dar ao menos 1 centavo por parcela); com `valor_parcela_centavos`, todas são iguais; os dois juntos, ou nenhum, dão `VALIDACAO`. A `data_compra` e o `total_centavos` não são gravados: viram `primeiro_mes`, `primeira_parcela_centavos` e `valor_parcela_centavos`. A `categoria_id` é de gasto.
  - A compra volta com `parcelas: [{ numero, mes, valor_centavos }]` (`parcelasDe`), no `POST`, no `PATCH`, no `GET` e na lista.
  - `PATCH /compras-parceladas/{id}`: mudar o `numero_parcelas` pede o `total_centavos` ou o `valor_parcela_centavos` junto (senão o total fica ambíguo); ficar com menos parcelas que uma parcela já paga dá `409 CONFLITO`; trocar de cartão pede a `data_compra`; tirar o cartão (`cartao_id: null`) mantém o `primeiro_mes`, ou usa o que vier.
  - **Com parcela já paga (22/12/2026, QA de uso da S03; vale também para as `dividas`):** mudar o total, a parcela, o número de parcelas de um jeito que mude o valor delas, ou o mês da 1ª, dá `VALIDACAO` no campo que veio diferente (`total_centavos`, `valor_parcela_centavos`, `numero_parcelas`, `primeiro_mes`, ou `data_compra` na compra com cartão). A frase vai na `mensagem` e no campo: "Já tem parcela paga. Para mudar isso, exclua esta dívida e cadastre só o que falta: o que foi pago continua anotado." (na compra, "esta compra"). O valor igual ao de agora não é mudança, então o formulário pode mandar todos os campos. O nome, a pessoa e a categoria seguem editáveis, e uma parcela a mais do mesmo valor pode. "Paga" é a parcela com lançamento ligado; no cartão, quem liga é a busca no banco.
    *Por quê:* dívida de R$ 300 em 3x com R$ 100 pagos, editada para R$ 600, ficava com R$ 100 pagos e R$ 400 a pagar: R$ 100 sumiam.
  *Por quê:* o corpo fala como a pessoa ("R$ 100 em 3x, comprado dia 10") e toda conta sai do core; nenhum campo é ignorado calado.
- **Dívidas e desejos (S03, 18/12/2026, Tarefa 5):**
  - `dividas`, o corpo: `{ pessoa, descricao, motivo?, numero_parcelas (1 a 72), total_centavos | valor_parcela_centavos, primeiro_mes }`. Com o total, as parcelas saem de `dividirParcelas` (R$ 100 em 3x = 3334, 3333 e 3333; RN11); só com a parcela, o total gravado é parcela × número; os dois juntos só valem quando fecham (a parcela é a do `dividirParcelas`), senão `VALIDACAO` no `valor_parcela_centavos`. O `juros_mes_centesimos` dá `VALIDACAO` até o RF19 entrar. A dívida volta com `parcelas: [{ numero, mes, valor_centavos, paga, lancamento_id }]`: `lancamento_id` é o lançamento que pagou a parcela, `null` na que está em aberto (22/12/2026). No `PATCH`, mudar o `numero_parcelas` pede o total ou a parcela junto, e ficar com menos parcelas que uma já paga dá `409 CONFLITO`. Excluir com parcela paga só marca `excluido_em`.
  - `desejos`, o corpo: `{ descricao, mes, numero_parcelas? (1 a 72; sem ele, à vista), total_centavos | valor_parcela_centavos }`, com as mesmas regras dos valores; `primeira_parcela_centavos` não vai (sai da divisão). O `mes` é do mês de hoje em diante (`VALIDACAO` no `mes`; decisão 3 do plano da S03). A lista vem por `mes` e `id`, com todas as situações. Editar um desejo comprado ou desistido dá `409 CONFLITO`. Excluir o desejo com lançamento ou compra parcelada ligada só marca `excluido_em`.
  - **Guardar pelo cartão do chat (22/12/2026, QA de uso da S03):** o `POST /desejos` aceita `cartao?: { mensagem_id, posicao }`: a mensagem da IA (o id do evento `fim`, o mesmo do histórico) e a posição do cartão nos `eventos` dela, começando em 0. A posição conta como no histórico: textos seguidos são um evento só. Se ali não há um cartão `cabe`, `VALIDACAO` no `cartao`. Se esse cartão já tem um desejo valendo (planejado ou comprado), `409 CONFLITO` "Esse desejo já foi guardado.", com qualquer Chave-Comando e mesmo com outro mês. Desfeito, excluído ou desistido, dá para guardar de novo. O `cartao` só vale no `POST`. O desejo volta com `mensagem_id` e `mensagem_posicao` (vazios quando veio do formulário).
    *Por quê:* a Chave-Comando só protege o mesmo toque. Reabrir a conversa e tocar de novo criava um segundo desejo, que pesava outra vez na sobra.
  - `GET /desejos` e `GET /desejos/{id}` (22/12/2026) trazem, além das colunas, `cabe` e `mes_passou`, para o selo da lista:
    - `cabe: { resposta, mes_que_aperta, motivo }` diz se o desejo cabe no mês dele, em todas as parcelas, com os outros desejos na conta e sem contar ele mesmo duas vezes (`resposta` = `cabe`, `apertado` ou `nao_cabe`, RN13 e RN15). É a mesma resposta do `onde-cabe` naquele mês. Dois desejos que só não cabem juntos vêm os dois com `nao_cabe`.
    - `mes_passou` é `true` no planejado de um mês que já passou, que está fora da conta e pede outro mês. Nele, no comprado e no desistido, `cabe` é `null`.
    - As respostas do `POST`, do `PATCH`, do `/comprar` e do `/desistir` não trazem os dois: mudar um desejo pode mudar os outros, então a tela lê a lista de novo.
    *Por quê:* a conta sai do `situacaoDosDesejos`, do core, que calcula a sobra uma vez para a lista inteira.
  - `GET /desejos/{id}/onde-cabe` → `[{ mes, resposta, motivo }]`, os 12 meses do mês de hoje em diante, pelo `ondeCabe` do core, sem contar o próprio desejo duas vezes. O `motivo` é `null` quando cabe, "fica apertado em março" ou "Março não aguenta" (com o ano quando não é o de hoje: "março de 2027"). Desejo que não está planejado dá `409 CONFLITO`.
  - `POST /desejos/{id}/comprar` `{ data, forma_pagamento, cartao_id?, valor_centavos? }` → `200 { operacao_id, item, lancamento, compra_parcelada }`, um dos dois `null`. O `valor_centavos` é o total que saiu de verdade (sem ele, o total do desejo). À vista, cria o lançamento (`origem = tela`, `desejo_id`, `ligacao_definida_por = pessoa`) com esse valor, no mês da data, ou no da fatura no cartão (RN08); parcelado, cria a compra parcelada (que volta com `parcelas`, como nas rotas dela) com `desejo_id`, sem categoria, com o 1º mês igual e o total dividido pelo `dividirParcelas` (RN09; menos de 1 centavo por parcela dá `VALIDACAO` no `valor_centavos`). Parcelado, por enquanto, só no cartão: outra forma de pagamento dá `VALIDACAO` "Parcelado, por enquanto, só no cartão." no `forma_pagamento` (revisão do PR #53: a compra parcelada sem cartão ainda não recebe o pagamento de cada parcela e contaria duas vezes). O desejo fica `comprado`, com `situacao_em`. Uma operação só, com um Desfazer que apaga o gasto e volta o desejo para planejado.
  - O gasto do desejo comprado que sai volta o desejo para `planejado` (`situacao_em` vazio), no mesmo comando e com o mesmo Desfazer: o `DELETE /lancamentos/{id}` (apagado ou fora da conta) e o `DELETE /compras-parceladas/{id}` da compra que veio do desejo. A compra marcada como excluída perde o `desejo_id`, para o desejo poder ser comprado de novo. O desejo só volta quando não sobra nenhum gasto dele valendo.
  - `POST /desejos/{id}/desistir`, sem corpo → `200 { operacao_id, item }`, com Desfazer. Comprar ou desistir de um desejo que não está planejado dá `409 CONFLITO`.
  *Por quê:* o comprado já é gasto (lançamento ou parcelas) e conta pelo real (RN04); deixar mudar ou comprar de novo contaria duas vezes.
- **"Mudar de mês" é um `PATCH` no `mes` do desejo.** A saída em um toque do mês negativo (RF47) é esse `PATCH` ou um `POST /api/v1/reservas`, os dois com Desfazer.
- **O cadastro devolve as parcelas calculadas**, para a tela mostrar "R$ 33,34 + 2 × R$ 33,33" antes de salvar, pela mesma função da RN09.

## Bloco 6 · Banco, Seu começo e revisão do dia (aprovado em 12/12/2026)

| Rota | Para quê | Corpo → resposta | Erros | Atende |
| --- | --- | --- | --- | --- |
| `GET /api/v1/banco` | Conexões, contas, última e próxima atualização, autorização | → `[{ id, banco_nome, status_pluggy, ultima_atualizacao_pluggy_em, autorizacao_vence_em, contas: [...], ultima_busca: { inicio_em, resultado, erro } }]` | — | RF44, RF59, RF65 |
| `POST /api/v1/banco/conexoes` | Ligar um banco do Meu Pluggy | `{ item_id_pluggy, data_inicio }` → muda dado | `BANCO_FORA`, `CONFLITO` (já ligado) | RF45, RF65 |
| `DELETE /api/v1/banco/conexoes/{id}` | Desligar um banco (os lançamentos ficam) | → muda dado | `NAO_ENCONTRADO` | RF65, RNF08 |
| `POST /api/v1/banco/atualizar` | "Atualizar agora" | → `202 { execucao_id }` | `CONFLITO` (busca rodando), `BANCO_FORA` | RF66 |
| `GET /api/v1/banco/conexoes/{id}/renovar` | Endereço para renovar a autorização no Meu Pluggy | → `{ url }` | `NAO_ENCONTRADO` | RF59 |
| `GET /api/v1/estado` | O que o app checa ao abrir | → `{ ultima_busca, ultima_revisao, ultimo_backup, ultima_restauracao, ia: { situacao, pedidos_hoje, limite_dia }, avisos: [...] }` | — | RF39, RF44, RNF11 |
| `GET /api/v1/comeco/sugestoes` | Seu começo: o que o histórico do banco sugere | → `{ salario, dia_a_dia_centavos, dia_a_dia_meses, contas_fixas: [...], guardado_inicial_centavos }` | `BANCO_FORA`, `CONFLITO` (nenhum banco ligado) | RF63, RF64 |
| `POST /api/v1/comeco/confirmar` | Confirmar os itens escolhidos, de uma vez | `{ itens: [...] }` → muda dado (um Desfazer volta tudo) | `CONFLITO` (já cadastrado) | RF64 |
| `GET /api/v1/revisao?dia=` | A revisão do dia | → `{ feito: [{ operacao_id, descricao, quem }], perguntas: [...], ia_pausada, a_conferir }` | — | RF27, RF46 |
| `POST /api/v1/perguntas/{id}/responder` | Tocar num botão da revisão | `{ resposta }` → muda dado (aplica a resposta) | `NAO_ENCONTRADO`, `CONFLITO` (já respondida) | RF28, RF67, RF68, RN24, RN25 |
| `POST /api/v1/revisao/tudo-certo` | "Está tudo certo": confere o que a revisão mostrou | `{ dia }` → muda dado | — | RF27 |

- **A busca roda no servidor, sem rota para cada passo.** Dar baixa sozinho em entrada e conta fixa (RF04, RF09), tirar transferência entre contas próprias e pagamento de fatura da conta (RF41, RF42) e juntar repetidos são feitos pela busca (seção 5.4 do design) e aparecem em `GET /api/v1/revisao`, com Desfazer.
  *Por quê:* são regras do código, que valem mesmo com a IA pausada; o app só precisa ver o resultado.
- **"Atualizar agora" responde na hora e a busca roda por trás.** O app acompanha pelo `GET /api/v1/estado`.
  *Por quê:* a busca pode levar mais que o tempo de uma requisição; e a trava única (seção 5.7) vira o `409 CONFLITO` se já houver uma rodando.
  - Detalhes decididos na Tarefa 9 da S02 (16/12/2026): a resposta é `202 { execucao_id }`, sem `Chave-Comando` (a trava da busca já impede a repetida). Com uma busca rodando, a do agendador ou outro toque, `409 CONFLITO` "Já tem uma busca no banco rodando. Espere ela terminar.". Depois de cada busca, com ou sem erro, roda a revisão do dia (Tarefa 10).
- **Seu começo e o histórico** (S06, 25/12/2026; RF45, RF63, RF64):
  - `GET /comeco/sugestoes` lê do banco, na hora, até 12 meses de cada conta ligada. Nada é gravado, vai para o log ou para a IA. Ficam de fora a transferência entre contas da pessoa (RN19), o pagamento da fatura (RN10) e a parcela do cartão (RN09).
  - `salario` é o maior recebimento que se repete 2 meses seguidos (a conta da RN25); `contas_fixas`, os pagamentos que se repetem; `dia_a_dia_centavos`, a média dos últimos 3 meses inteiros do que não se repete, em reais inteiros, com `dia_a_dia_meses` dizendo quantos meses havia. O que já está cadastrado não é sugerido, e o item sem sugestão vem `null`.
  - `POST /comeco/confirmar` `{ itens }`, cada um com `item`: `salario` e `conta_fixa` (os campos da sugestão, com o valor ajustado), `dia_a_dia` e `guardado` (`{ valor_centavos }`) → `201 { operacao_id, confirmados }`. O que já caiu neste mês no banco dá a baixa na previsão nova, no mesmo comando: solto, contaria duas vezes.
  - O `sugestao_dia_a_dia_centavos` do `GET /ajustes` é a mesma média, só com os meses que o app acompanhou inteiros, sem ler o banco.
- **Conta fixa nova** (S06; RF67, RN25): a pergunta `fixa_nova` tem as opções "Sim, é conta fixa" e "Não", e nasce uma vez por quem recebe. "Sim" cadastra a conta deste mês em diante; se a pessoa já a tinha cadastrado à mão, com valor e dia parecidos, a conta dela só aprende quem recebe.
- **Responder uma pergunta aplica a resposta no mesmo comando.** "Pausei" pausa a fixa; "Sim, é conta fixa" cria a `conta_fixa`; "Comida" classifica e cria a `regra_aprendida`. Tudo com um Desfazer só.
  *Por quê:* a pessoa toca um botão e acabou; sem passo extra (RNF07).
- **Ligar o banco pelo id do item, copiado do Meu Pluggy** (plano da S02, decisão 2, 15/12/2026). Detalhes decididos na Tarefa 5 da S02 (15/12/2026):
  - `data_inicio` é opcional: sem ela, o dia 1 do mês de hoje (RF45). Data depois de hoje dá `VALIDACAO` "use uma data até hoje".
  - O servidor lê o item, as contas e o documento do titular na Pluggy e grava a conexão e as contas num comando só, com Desfazer. A resposta é `201 { operacao_id, item }`, com o `item` no formato de um elemento do `GET /api/v1/banco` (sem o documento do titular).
  - Item já ligado: `CONFLITO` "Esse banco já está ligado.". Pluggy fora ou chave errada: `BANCO_FORA` "O Meu Pluggy não respondeu. Tente de novo em alguns minutos.", e nada é gravado. Id que não existe no Meu Pluggy: `NAO_ENCONTRADO` "Não achei esse banco no Meu Pluggy. Confira o id copiado.".
  - Religar um banco desligado volta a mesma conexão e as mesmas contas, com a data nova: o bruto de antes continua ligado a elas.
  - Desligar marca `excluido_em` na conexão e nas contas; o bruto e os lançamentos ficam. Desligar de novo dá `NAO_ENCONTRADO`, e a resposta é `{ operacao_id }`.
  - No `GET /api/v1/banco`, a `ultima_busca` é a mesma em todos os bancos, porque a busca roda para todos de uma vez.
  - Sem as chaves da Pluggy no `.env` (opcionais, decisão 1), toda rota `/api/v1/banco` dá `BANCO_FORA` "O banco não está configurado neste servidor.", e o `GET /api/v1/estado` avisa (`tipo: configuracao`) se já havia um banco ligado.
  *Por quê:* o widget de conexão da Pluggy pediria uma rota de token e uma biblioteca a mais para 2 pessoas; o manual tem de funcionar sem o banco (RNF08).
- **O app avisa ao abrir pelo `GET /api/v1/estado`.** Busca que não rodou, autorização perto de vencer, backup velho e IA pausada aparecem em `avisos`.
  *Por quê:* nunca falhar calado (RNF11), num lugar só.
- **O `GET /api/v1/estado` na S02 (Tarefa 9, 16/12/2026):** `{ ultima_busca, ultima_revisao, ultimo_backup, avisos }`. `ultima_busca` e `ultima_revisao` são `{ inicio_em, fim_em, resultado, erro } | null`, a última execução da rotina, mesmo rodando (`fim_em` é `null` enquanto ela roda; desde 22/12/2026). O `ia` entra na S03. Os avisos novos, só com um banco ligado:
  - `banco` "O banco não atualiza desde DD/MM.": a última busca terminou em falha, ou o dado mais velho passou de 30 horas (RF44, RNF11). O dado é tão novo quanto a última busca boa (ou a ligação do banco, antes da primeira) e a última atualização da Pluggy em cada banco. A data é a do mais velho dos dois.
  - `banco` "O {banco} pediu para entrar de novo no Meu Pluggy.": o `status_pluggy` é `LOGIN_ERROR` ou `OUTDATED`.
  - `autorizacao` "A autorização do {banco} vence em N dias. Renove no Meu Pluggy.": faltam 7 dias ou menos (RF59, decisão 5). No dia, "vence hoje"; depois, "venceu".
  - `revisao` "A revisão de hoje não rodou.": passou do horário da notificação (`horario_notificacao`, padrão 08:00) e não há revisão de hoje que tenha rodado ou esteja rodando.
  - A falta da chave da Groq entra no `tipo: configuracao` com a Tarefa 10. Sem as chaves VAPID e com um banco ligado: `configuracao` "Falta a chave VAPID_CHAVE_PUBLICA no servidor: as notificações não chegam." (Tarefa 11, 16/12/2026).
- **A IA no `GET /api/v1/estado` (18/12/2026, Tarefa 7 da S03):** `ia: { situacao, pedidos_hoje, limite_dia }`. `pedidos_hoje` soma a `uso_ia` do dia (de São Paulo), da revisão e do chat; `limite_dia` é o `GROQ_PEDIDOS_DIA` do `.env` (padrão 1.000 até a Tarefa 0 da S03 conferir o número na Groq; decisão 6 do plano). `situacao` é `pausada` sem a chave da Groq ou com `pedidos_hoje >= limite_dia`, `perto` a partir de 80% do limite e `ok` antes. Com a chave, `perto` e `pausada` viram aviso `tipo: ia`: "A IA já usou N dos M pedidos de hoje." e "A IA pausou até amanhã: acabaram os pedidos de hoje. O formulário segue funcionando.". Sem a chave, só o `ia.situacao` diz, sem aviso.
  *Por quê:* a revisão e o chat dividem o mesmo limite; a pessoa sabe antes de a IA parar, e o formulário segue (RNF04, RNF08).
- **O `GET /api/v1/estado` na S03 (Tarefa 10, 18/12/2026):** ganha `ultima_restauracao`, o último teste semanal de restauração da cópia (`{ inicio_em, fim_em, resultado, erro } | null`, como `ultima_busca`), e o aviso `restauracao` "O teste de restauração da cópia de DD/MM falhou.", quando o último teste terminado falhou. Ele some quando um teste novo passa (`docs/seguranca-e-operacao.md`, bloco 2, item 6) e entra na notificação de falha.
- **Formato de cada aviso (13/12/2026, na S01):** `{ tipo, mensagem }`, com `tipo` fixo (na S01 só `backup`) e a `mensagem` já escrita para a pessoa. Na S01 a rota devolve só `{ ultimo_backup: { criado_em, resultado } | null, avisos }`; `ultima_busca`, `ultima_revisao` e `ia` entram na S02 e na S03. O aviso do backup diz "A cópia de segurança não roda desde DD/MM." quando a última cópia terminada falhou ou a última boa tem mais de 36 horas, e "Ainda não há cópia de segurança." antes da primeira (`docs/seguranca-e-operacao.md`, bloco 2).
  *Por quê:* o `tipo` deixa a tela escolher o ícone e o lugar do aviso sem ler o texto; o texto vem pronto para a voz ser a mesma em todo lugar.

- **A revisão do dia (16/12/2026, Tarefa 10 da S02):**
  - `GET /revisao?dia=` (padrão: hoje). `feito` são as operações da busca e da IA no dia (de São Paulo), menos o `trazer_do_banco`, as que só criam pergunta e as já desfeitas, cada uma com o `operacao_id` para o Desfazer. `perguntas` são as sem resposta, com `perguntar_de_novo_em` vencido ou vazio, no formato `{ id, tipo, texto, opcoes, lancamento_id }`; corrigir a categoria pelo `PATCH /lancamentos/{id}` responde a pergunta de categoria aberta, com o nome da categoria escolhida. `ia_pausada` é `true` quando a última revisão do dia rodou sem a IA. `a_conferir` é quantos lançamentos do banco o "Está tudo certo" conferiria agora (até o fim do dia, sem os que têm pergunta aberta): com algum, a tela mostra o botão, mesmo num dia sem nada novo (16/12/2026).
  - `POST /perguntas/{id}/responder` `{ resposta }`: a resposta tem de ser uma das `opcoes` (senão `400 VALIDACAO` no campo `resposta`), e pergunta respondida dá `409 CONFLITO`. Responde `{ operacao_id, item }`, com a pergunta respondida, e um Desfazer volta tudo. O que cada tipo faz: `entrada_atrasada` (25/12/2026, RN05) dá a baixa com "Já recebi", marca a exceção do mês com "Não vai vir" e, com "Ainda vem", só muda `perguntar_de_novo_em` para 5 dias depois, sem responder a pergunta; `fixa_sumiu` (25/12/2026, RN24) pausa a conta daquele mês em diante com "Pausei", dá a baixa com o valor previsto no dia do vencimento com "Paguei por fora" e, com "Ainda vou pagar", volta 5 dias depois; `fixa_voltou` liga o pagamento à conta pausada, naquele mês, e com "Reativar" também a deixa ativa dali em diante; `categoria` classifica com a categoria daquele nome e ensina a regra (como o `PATCH`); `ligacao` de pagamento de fatura liga no cartão escolhido, na fatura com o vencimento mais perto; `ligacao` de previsão: "Sim" dá a baixa na previsão que o lançamento ocupa, o nome de outra dá a baixa nela, no mesmo mês, e "Não" ou "Nenhuma" deixam avulso (a baixa passa pelas travas do `POST /baixas`); `juntar` com "Sim" junta, como o `/juntar`; `transferencia_propria`: "É minha" deixa fora da conta e "Foi gasto" (ou "Foi entrada") volta a contar; `aviso` só fecha. Falta o `fixa_nova` (S06).
  - `POST /revisao/tudo-certo` `{ dia }` marca `conferido = 1`, numa operação só, nos lançamentos do banco que ainda contam (nem juntados, nem sumidos, nem fora da conta), chegaram até o fim daquele dia e ainda esperam conferência, menos os que têm pergunta aberta (a pessoa responde antes). A notificação da revisão conta esses mesmos lançamentos. Responde `{ operacao_id, item: { conferidos } }`; sem nada para conferir, `409 CONFLITO` "Não há nada para conferir.".
  *Por quê:* a revisão é a lista do que o app fez sozinho, com Desfazer, e do que ele não sabe; "tudo certo" não pode passar por cima de uma pergunta sem resposta.

## Bloco 7 · Chat e ferramentas da IA (aprovado em 12/12/2026)

| Rota | Para quê | Corpo → resposta | Erros | Atende |
| --- | --- | --- | --- | --- |
| `GET /api/v1/mensagens?antes=` | Histórico do chat, do mais novo para o mais velho | → `{ itens: [{ id, criado_em, papel, texto, eventos, chave, resposta_id }], proximo_cursor }` (50 por página) | — | RF26 |
| `POST /api/v1/mensagens` | Mandar uma mensagem para a IA | `{ texto }` → resposta em fluxo (SSE), com eventos `texto`, `cartao`, `pergunta`, `operacao`, `ia_pausada`, `erro`, `fim` | `CONFLITO` (a mesma chave ainda sendo respondida, ou usada com outro texto) | RF12, RF26, RF29, RF56, RF62 |

- **A resposta vem em fluxo (SSE).** Os eventos aparecem conforme ficam prontos; o texto da IA vem inteiro, depois de conferido (22/12/2026: ele não pode trazer valor em dinheiro); o evento `cartao` traz o resultado da ferramenta, que a tela desenha com o número oficial; o evento `operacao` traz o `operacao_id` para o botão Desfazer e "Trocar categoria".
  *Por quê:* a pessoa vê a resposta começar na hora, e o número nunca passa pelo texto da IA (seção 5.7; `docs/agente.md`, item 5).
- **IA pausada não é erro.** O evento `ia_pausada` vem com uma mensagem fixa e o atalho para o formulário; o resto do app segue (RNF04, RNF08).
  *Por quê:* limite do Groq acabado não é falha do app, e a pessoa continua lançando à mão.
- **Como a conversa funciona (22/12/2026, Tarefa 8 da S03):**
  - **Pedido:** `{ texto }`, de 1 a 2.000 letras (sem contar espaço nas pontas; aceita quebra de linha), com a `Chave-Comando`. Texto fora disso dá `400 VALIDACAO` no `texto`, e nada é gravado: "IA em pausa" para um texto comprido demais esconderia o que corrigir. Os erros saem em JSON, antes de o fluxo abrir.
  - **Formato do fluxo:** cada evento é `event: {tipo}` e `data: {JSON}`, numa linha só, com o `tipo` também dentro do JSON. Os tipos são `EventoDoChat` e `CartaoDoChat` (`apps/server/src/chat/eventos.ts`): `texto { texto }` (quando vêm dois seguidos, o segundo começa com a quebra de linha: é só juntar), `cartao { cartao }`, `pergunta { texto, opcoes, apagar_lancamento_id? }`, `operacao { operacao_id, descricao, lancamento_id? }`, `ia_pausada { mensagem }`, `erro { mensagem }` e `fim { mensagem_id }`, com o id da mensagem da IA. O cartão do "cabe?" é `{ tipo: 'cabe', descricao, pedido, total_centavos, resultado }`: o `pedido` é um corpo que o `POST /cabe` aceita, o `total_centavos` é o preço inteiro, com todas as parcelas (o "Guardar como desejo" manda este número, sem a tela somar), e o `resultado`, a resposta do `POST /cabe`. Nenhum texto acompanha esse cartão: quem diz "Cabe" é a tela, com o `resultado`.
  - **O `fim` só sai com a resposta guardada.** Fluxo que acaba sem `fim` (a rede caiu, o servidor parou ou não conseguiu guardar): a tela manda de novo com a mesma chave.
  - **A mesma chave (RN28):** com a resposta guardada, devolve os mesmos eventos (o texto num pedaço só), sem chamar a IA nem gastar o freio, também quando a resposta foi `ia_pausada`; enquanto a primeira ainda está sendo feita, `409 CONFLITO` "Ainda estou respondendo essa mensagem. Espere um pouco."; com outro texto, `409 CONFLITO`. Se o servidor parou no meio, a mesma chave refaz a resposta, e "ontem" continua contando do dia em que a mensagem foi mandada. **Se a primeira tentativa já tinha mudado algum dado, a IA não é chamada de novo:** ela poderia escolher outra ação e lançar em dobro. Vêm os eventos `operacao` do que ficou feito (menos o já desfeito) e o texto "Parei no meio desta resposta. Se faltou alguma coisa, mande de novo só o que faltou." O celular que desconecta não para a resposta: ela termina e fica no histórico.
  - **Histórico:** a mensagem da IA traz os `eventos` (sem o `fim`), para a tela desenhar igual ao fluxo. A da pessoa traz a `chave` e a `resposta_id`; `resposta_id` vazio quer dizer que ela ainda não foi respondida, e mandar de novo com aquela `chave` refaz. O `antes` é o `proximo_cursor` da página anterior; errado, `400 VALIDACAO`.
  - **O histórico conta o estado de agora (22/12/2026, QA de uso da S03).** No `GET /mensagens` e na resposta repetida da mesma chave, três eventos ganham um campo. Ele fica no evento, ao lado do `tipo`, e falta quando não se aplica:
    - `cartao` do tipo `cabe`: `guardado: { operacao_id, mes }`, quando há um desejo valendo guardado por ele. A `operacao_id` é a do Desfazer, e o `mes` é o mês atual do desejo.
    - `operacao`: `desfeita: true`, quando ela foi desfeita (desfazer o desfazer tira a marca) ou quando o lançamento dela foi apagado ou tirado da conta pela pessoa.
    - `pergunta` com `apagar_lancamento_id`: `apagado: true`, quando aquele lançamento já saiu. O banco reaproveita o id de um lançamento apagado: com a marca, a tela não pode oferecer "Apagar", porque o id pode ser de outro gasto.
    Nada disso é gravado: sai da leitura, com o mesmo número de consultas para uma mensagem ou para a página cheia. No fluxo ao vivo, os campos não vêm.
  - **IA pausada:** sem a chave da Groq, na 11ª mensagem em 60 segundos (só contam as que passaram), no limite do dia, na 6ª chamada de ferramenta, com erro ou 429 do modelo, ou depois de 30 segundos. A mensagem é "A IA está em pausa. Você pode anotar pelo formulário.", e o que já apareceu antes dela fica. Não há nova tentativa sozinha. Cada chamada ao modelo conta 1 na `uso_ia` antes de sair, mesmo a que falha.
  - **O que vai para o modelo:** as instruções fixas, o resumo dos dados (os 12 meses, contas fixas ativas, cartões, categorias, dívidas, desejos e entradas com o `id`, os 10 últimos gastos e as 20 últimas categorias que a pessoa trocou em gasto do chat, para a IA lembrar (RF56); até 30 itens por lista) e até 10 mensagens dos últimos 3 dias, cada uma cortada em 300 letras. Tudo o que é texto vai embalado, e o CPF ou CNPJ que a pessoa escrever na conversa também vai mascarado.
  - **Dado recusado por uma ferramenta** volta para o modelo uma vez, com o campo, para ele corrigir ou perguntar. Na segunda, ou quando a resposta vem vazia, o código diz "Não entendi. Quer anotar pelo formulário?" (RF62). Se no mesmo passo uma ferramenta deu certo e outra foi recusada, a resposta acaba ali, com "Uma parte do que você pediu não deu certo. Mande de novo só o que faltou.": chamar a IA outra vez poderia repetir a parte feita. Um erro nosso vira o evento `erro`, com o código curto que está no log.
  - **O texto livre da IA passa por uma barreira** (`apps/server/src/chat/barreira.ts`): com um número que não seja data, parcela, contagem ou nome, dizendo se uma compra cabe, ou dizendo que fez algo que não fez, a frase inteira é descartada e não chega nem ao fluxo nem ao histórico. Sai no lugar um texto do código, ou só o cartão, se ele já responde (`docs/agente.md`, item 5).
  - **O valor tem de ter sido escrito pela pessoa (22/12/2026, QA da S03):** em `lancar`, `corrigir_lancamento`, `cadastrar` e `dar_baixa`, o valor que não está nas mensagens dela não é gravado. Vem o evento `pergunta` de sempre, com o texto e o valor do código e duas opções: a que repete o pedido com o valor ("Anotar R$ 30 em Mercado") e "Não". A tela não muda: a opção tocada é a próxima mensagem. Com vários itens, um valor não dito segura todos (`docs/agente.md`, item 3).
  - **No máximo 5 mudanças por mensagem,** somando as chamadas. A chamada que passaria disso não grava nada e vira o evento `texto` "Eu mudo até 5 coisas por mensagem. Ficou de fora: Lanche. Mande em outra mensagem.".
  - **Número de cartão na mensagem** é trocado por `****` antes de gravar: é assim que ele volta no histórico.
  - **O texto escrito junto da ferramenta** é anterior ao resultado. No passo da `cabe`, da `somar` ou da `ver_meses`, ou num passo com ferramenta recusada, ele não sai: a IA poderia dizer "Cabe" num cartão que diz "não cabe".
  - **Sem saber o que entra (22/12/2026, QA de uso da S03):** sem nenhuma entrada certa cadastrada, a `cabe` não mostra cartão; a `ver_meses` também não, se todos os meses dão zero. Vem o evento `texto` "Para responder, preciso saber o que entra. Cadastre o salário e as contas fixas em Novo, ou me conte aqui: "recebo 3000 de salário todo dia 5".". A rota `POST /cabe` não muda.
  - **Resposta cortada** (a IA bateu no tamanho máximo, no filtro dela ou parou sem dizer por quê): a frase pela metade não sai, nenhuma ferramenta daquele passo roda, e vem o texto "Minha resposta parou no meio, e nada foi anotado nem mudado. Mande de novo."
  - **A `mensagem` não passa pela camada de comandos:** é o registro da conversa, como a `execucao` e a `uso_ia`, sem Desfazer. O que a IA muda nos dados passa pelos comandos, dentro das ferramentas.
  *Por quê:* no celular sem sinal, a resposta pela metade não pode virar gasto em dobro nem pergunta sem resposta; e quem lê o histórico vê o mesmo cartão, com o mesmo número.

**Ferramentas da IA.** Cada ferramenta chama o mesmo comando ou a mesma função da rota indicada, com o mesmo esquema Zod; a IA não tem caminho próprio para mudar dado (seção 5.7). A chave do comando é criada pelo servidor: `mensagem:{id}:{n}`, com `n` contando as ações da mensagem, e a operação guarda a `mensagem_id`. O `EventoDoChat` `operacao` traz a descrição do registro e, quando a ação criou ou mudou um lançamento, o `lancamento_id`. Os valores vão em centavos, e `data` aceita também "hoje", "ontem" e "anteontem", que o código resolve pelo dia de São Paulo.

| Ferramenta | Para quê | Parâmetros | Usa por baixo | Como age |
| --- | --- | --- | --- | --- |
| `lancar` | "Gastei 40 no lanche", "comprei um fone de 300 em 3x no Nubank", "recebi 500 do freela" | `itens` (1 a 5), cada um com `sentido`, `descricao`, `valor_centavos` ou `valor_parcela_centavos`, `data?`, `categoria_id?`, `forma_pagamento?`, `cartao_id?`, `numero_parcelas?` | `POST /lancamentos` ou `POST /compras-parceladas` | Sozinha, com Desfazer e "Trocar categoria". Uma operação por item; se um é recusado, nenhum da chamada fica. Com mais de 5, só 5 são anotados, e o app diz o que ficou de fora (22/12/2026). Sem a forma de pagamento, `outro`. Se falta o cartão: com um só cadastrado, vai nele; com vários, pergunta; sem nenhum, explica onde cadastrar. Parcelado fora do cartão não é anotado: o código sugere guardar como dívida |
| `corrigir_lancamento` | "Aquele mercado foi 62, não 26" | `lancamento_id`, `valor_centavos?`, `data?`, `descricao?`, `categoria_id?`, `forma_pagamento?`, `cartao_id?` | `PATCH /lancamentos/{id}` | Sozinha, com Desfazer. O que está fora da conta dá `CONFLITO` |
| `apagar_lancamento` | "Apaga o lanche de ontem" | `lancamento_id` | `DELETE /lancamentos/{id}` | Nunca sozinha: só mostra o evento `pergunta` [Apagar] [Manter] com `apagar_lancamento_id`. Quem apaga é o toque da pessoa, pela rota (RNF05) |
| `buscar_lancamentos` | "Quanto gastei de Uber em novembro?" | `mes?`, `de?`, `ate?`, `categoria_id?`, `texto?` | `GET /lancamentos` | Só lê: um cartão com até 20 e `ha_mais`. É a única que devolve os dados ao modelo e deixa a resposta continuar, porque dela sai o `id` para corrigir ou apagar |
| `somar` | "Quanto vai de mercado por mês?" | `de`, `ate`, `agrupar` | `GET /lancamentos/somas` | Só lê; o total aparece num cartão |
| `ver_meses` | "Como fica março?" | `de?`, `ate?` | `GET /meses` | Só lê; os números aparecem num cartão |
| `cabe` | "Cabe um tênis de 300?", "e se eu parcelar o monitor em 6x?" | `descricao`, `numero_parcelas?`, `total_centavos?` ou `valor_parcela_centavos?`, `mes?`, `cartao_id?`, `desejo_id?` | `POST /cabe` | Só simula; resposta num cartão, com o botão "Guardar como desejo" (RF29). Com o preço total, quem divide as parcelas é o código (RN09), não a IA (22/12/2026). Com `desejo_id`, o mês, o preço e as parcelas saem do desejo gravado, e a IA manda só o que a pessoa quer mudar: a resposta é a mesma da lista. Desejo que não está mais planejado dá `CONFLITO`; o de um mês que já passou, `VALIDACAO` no `mes` |
| `cadastrar` | "Coloca a TV de 2 mil como desejo para março", "minha academia é 90 todo dia 8" | `tipo` (`desejo`, `divida`, `conta_fixa`, `conta_futura`, `entrada`), `dados` com os campos da rota de cada um | `POST /{recurso}` | Faz quando a pessoa pede, com Desfazer. Quando é só ideia da IA (conta fixa nova, mudar o dia a dia, mover desejo), vira pergunta (`docs/agente.md`, item 2) |
| `dar_baixa` | "O João me pagou os 200" | `tipo`, `id`, `mes?`, `numero_parcela?`, `valor_centavos?`, `data?`, `forma_pagamento?`, `cartao_id?` | `POST /baixas` | Sozinha, com Desfazer |
| `perguntar` | Pix para "João S.": foi o quê? | `texto`, `opcoes` (2 a 5) | — | Só mostra o evento `pergunta`, sem gravar nada: a opção tocada vira a próxima mensagem da pessoa (22/12/2026, decisão 2 do plano da S03) |

Todas prontas em 22/12/2026. As 12 frases de `apps/server/test/frases-do-chat.md` com a chave real da Groq ainda não foram rodadas.

**Na revisão diária**, a IA não tem ferramentas: só recebe os lançamentos sem categoria e devolve um código da lista fechada, que o servidor confere (`docs/agente.md`, item 7; corrigido em 22/12/2026). Baixas, juntar repetidos, transferência e fatura são do código, não da IA.

## Bloco 8 · Desfazer e operação (aprovado em 12/12/2026)

| Rota | Para quê | Corpo → resposta | Erros | Atende |
| --- | --- | --- | --- | --- |
| `POST /api/v1/operacoes/{id}/desfazer` | Desfazer | → muda dado (a operação do desfazer) | `NAO_ENCONTRADO`, `CONFLITO` (algo mudou depois; ou a operação `trazer_do_banco`, que não se desfaz: "O que veio do banco não some. Para tirar da conta, exclua o lançamento.", 15/12/2026) | RNF05, RN28 |
| `GET /api/v1/operacoes?quem=&dia=&cursor=` | O que foi feito, e por quem | → `{ itens: [...], proximo_cursor }` | — | RF27, RN28 |
| `GET /api/v1/configuracao` | Horário da revisão e tema (Ajustes) | → `{ horario_notificacao, tema }` | — | RF66 |
| `PATCH /api/v1/configuracao` | Mudar horário ou tema | `{ horario_notificacao?, tema? }` → muda dado | `VALIDACAO` | RF66 |
| `GET /api/v1/uso-ia?mes=` | Uso da IA no mês (Ajustes) | → `{ pedidos, tokens_entrada, tokens_saida, por_dia: [...] }` | — | RNF04 |
| `GET /api/v1/saude` | O UptimeRobot saber se o servidor e o banco estão de pé (sem login; incluída em 13/12/2026, etapa 12) | → `200 { ok: true }`; `503 { ok: false }` se o banco não responder | — | RNF11 |
| `GET /api/v1/backups` | Última cópia de segurança e as disponíveis | → `[{ arquivo, criado_em, tamanho }]` | — | RF39 |
| `POST /api/v1/backups/restaurar` | Restaurar uma cópia | `{ arquivo }` → `202 { execucao_id }` | `NAO_ENCONTRADO` | RF39 |

- **Configuração (S02, Tarefa 11, 16/12/2026):** o `PATCH /configuracao` passa pela camada de comandos (`mudar_configuracao`, com `Chave-Comando` e Desfazer) e responde `{ operacao_id, item: { horario_notificacao, tema } }`. O horário é `HH:MM` (00:00 a 23:59); vem pelo menos um dos dois; outro campo dá `VALIDACAO`. A `configuracao` ainda tem as colunas da senha antiga na mesma linha: o registro de operações guarda dela só `horario_notificacao` e `tema`, e o Desfazer volta só eles.

- **Uso da IA (18/12/2026, Tarefa 7 da S03):** `GET /uso-ia?mes=` (padrão: o mês de hoje) devolve `{ pedidos, tokens_entrada, tokens_saida, por_dia: [{ dia, pedidos, tokens_entrada, tokens_saida }] }`, os dias em ordem e só os que tiveram uso, somando os modelos. Mês fora do formato: `400 VALIDACAO` no `mes`.

- **Restaurar pelo app fica para janeiro** (na V01 é pelo guia do `infra/LEIA-ME.md`). O desenho pedia a senha de novo; com ela fora desde 22/12/2026, falta decidir como confirmar que é o dono (proposta: entrar com o Google de novo). Antes de restaurar, o servidor faz uma cópia do estado atual.
  *Por quê:* restaurar troca todos os dados; uma sessão esquecida aberta não pode fazer isso, e uma restauração errada precisa ter volta.
- **Exportar planilha (RF40) e apagar todos os dados (RF61) ficam fora da V01**, como nos requisitos ("Depois da v1").

- **O registro de operações (16/12/2026, Tarefa 10 da S02):** `GET /operacoes?quem=&dia=&cursor=` devolve as operações das mais novas para as mais velhas, 50 por página: `{ itens: [{ id, criado_em, comando, quem, descricao, desfaz_operacao_id }], proximo_cursor }`. `quem` é `pessoa`, `ia` ou `busca`; `dia` é o dia de São Paulo; o `proximo_cursor` vem `null` na última página. Filtro errado dá `400 VALIDACAO` no campo.

## Cobertura: telas e ações

| Tela ou ação | Rota ou ferramenta |
| --- | --- |
| Entrar com Google, sair, sair de todos | `GET /sessao/google` (link); `DELETE /sessao`; `DELETE /sessoes` |
| Seu ano: os 12 meses | `GET /meses` |
| Seu ano: abrir um mês | `GET /meses/{mes}` |
| Seu ano: adicionar desejo, "Mudar de mês", comprar, desistir | `POST`, `PATCH /desejos`; `GET /desejos/{id}/onde-cabe`; `/comprar`; `/desistir` |
| Seu ano: mês negativo com saída | `PATCH /desejos/{id}` ou `POST /reservas` |
| Chat: conversar, lançar, perguntar "cabe?" | `POST /mensagens` + ferramentas `lancar`, `cabe`, `cadastrar` |
| Chat: Desfazer e "Trocar categoria" | `POST /operacoes/{id}/desfazer`; `PATCH /lancamentos/{id}` |
| Chat: a IA não entendeu, oferece o formulário | `POST /lancamentos` (formulário) |
| Revisão do dia: notificação, lista, botões, "Está tudo certo" | `PUT /sessao/push`; `GET /revisao`; `POST /perguntas/{id}/responder`; `POST /revisao/tudo-certo` |
| Lançamentos: lista por mês, filtros, conferir, corrigir, tirar | `GET /lancamentos`; `/conferir`; `PATCH`; `DELETE` |
| Ajustes: banco (status, atualizar agora, renovar, ligar e desligar) | `GET /banco`; `POST /banco/atualizar`; `/renovar`; `POST`, `DELETE /banco/conexoes` |
| Ajustes: cadastros (entradas, fixas com pausar, cartões, parcelados, contas futuras, dívidas, a receber, categorias) | padrão de cadastro + `/pausar`, `/reativar`, `/excecoes`, `/faturas`, `POST /baixas` |
| Ajustes: dia a dia e folga | `GET`, `PUT /ajustes` |
| Ajustes: Guardado | `GET /guardado`; `PUT /guardado-inicial`; `POST`, `DELETE /reservas` |
| Ajustes: tema, horário, uso da IA, backup e restaurar | `/configuracao`; `/uso-ia`; `/backups` |
| Seu começo | `GET /comeco/sugestoes`; `POST /comeco/confirmar` |
| Ao abrir o app: avisos | `GET /estado` |
| IA: lançar, corrigir, apagar com confirmação, consultar, somar, simular, cadastrar, dar baixa, perguntar | as 10 ferramentas do bloco 7 |

Nenhuma tela do protótipo nem ação da IA ficou sem rota ou ferramenta. RNF01 (funcionar no navegador do PC e do celular) e RNF06 (visual) são da tela, não da API.

## Pontos decididos (12/12/2026)

Aprovados com a etapa 10. O item 3 continua como tarefa: conferir o endereço quando houver acesso ao Meu Pluggy.

1. ~~Primeira senha na instalação, por comando no servidor, e não pelo app.~~ Histórico: sem senha desde 22/12/2026 (bloco 2).
2. **Sessão de 90 dias**, renovada a cada uso (bloco 2).
3. **Endereço de renovação da autorização no Meu Pluggy (RF59):** a rota existe, mas o endereço certo ainda precisa ser conferido com a conta do Meu Pluggy (pendência do design, seção 5.6).
4. **Chat em fluxo (SSE)** e "IA pausada" como aviso dentro do chat, sem código de erro novo (bloco 7).
