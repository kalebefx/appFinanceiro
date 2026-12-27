# Regras de negócio da V01

Etapa 8 do `docs/engenharia.md`. Começou em 12/12/2026. As regras saem do design da V01 (`docs/superpowers/specs/2026-12-12-v01-design.md`, seção 5.3) e dos requisitos (`docs/requisitos.md`).

**Como cada regra é escrita:**
- **ID** (RN01, RN02…): o teste do código leva o mesmo ID no nome (ex.: `RN02 livre do mês desconta a conta fixa ativa`). Teste quebrado = regra violada.
- **Regra:** uma frase, sem ambiguidade.
- **Por quê:** o motivo, para ninguém "simplificar" a regra depois.
- **Exemplo:** com números. Se não dá para dar um exemplo, a regra está vaga.
- **Casos difíceis:** onde a regra costuma quebrar.

Os valores dos exemplos são de mentira. Cada regra fecha com o "sim" de Kalebe, com a data.

**Status (12/12/2026):** todas as 28 regras aprovadas. RN01 a RN06 foram aprovadas uma a uma. RN07 a RN28 foram escritas pelo Claude de uma vez, a pedido de Kalebe, e aprovadas por ele em bloco no mesmo dia ("eu aprovo, confio"); a leitura detalhada fica para depois, e o que ele mudar entra aqui com a data.

## Grupo 1 · A sobra do mês

### RN01 · Dinheiro em centavos e mês de caixa (aprovada em 12/12/2026)
- **Regra:** todo valor é guardado em centavos, como número inteiro. Todo lançamento pertence ao mês em que o dinheiro sai ou entra da conta (regime de caixa).
- **Por quê:** o computador erra conta com vírgula (0,10 + 0,20 = 0,30000000000000004); em centavos, 10 + 20 = 30, sempre. E o "cabe?" pergunta se vai ter dinheiro na conta, então vale quando o dinheiro sai.
- **Exemplo:** R$ 19,90 é guardado como `1990`. Cartão que fecha dia 25 e vence dia 5: compra em 20/01 é paga em 05/02 e pesa em fevereiro.
- **Casos difíceis:** compra em 26/01, um dia depois do fechamento, cai na fatura seguinte (paga em 05/03) e pesa em março.

### RN02 · O livre do mês (aprovada em 12/12/2026)
- **Regra:** Livre = entradas certas − contas fixas ativas − parcelas do mês − contas futuras do mês − dia a dia − desejos do mês. É uma função só, usada pela tela, pelo chat e pela IA.
- **Por quê:** se a tela e o chat fizessem a conta cada um do seu jeito, um dia dariam números diferentes, e a pessoa deixaria de confiar nos dois.
- **Exemplo:** entra R$ 3.000; fixas R$ 1.200; parcelas R$ 300; dia a dia R$ 1.000; um desejo de R$ 200 → livre de R$ 300.
- **Casos difíceis:** um freela incerto de R$ 400 aparece no mês mas não soma (o livre continua R$ 300). Conta fixa pausada não entra. A parcela de dívida (RN11) conta em "parcelas do mês", com linha própria e as mesmas regras da parcela de compra (RN09). O desejo planejado conta em "desejos do mês", uma parcela por mês a partir do mês escolhido; comprado à vista, conta o valor real no mês de caixa, e parcelado vira compra parcelada. Desejo planejado num mês que já passou sem compra sai da conta, e a tela pede outro mês (decisão 3 da S03, 18/12/2026).

### RN03 · Mês atual: real no que já aconteceu, previsto no que falta (aprovada em 12/12/2026)
- **Regra:** no mês atual, o que já aconteceu entra pelo valor real; o que ainda não aconteceu, pelo previsto. Um lançamento "a conferir" parecido com uma previsão pendente (valor e data perto) ocupa o lugar dela até a pessoa conferir.
- **Por quê:** o número fica certo todo dia, sem esperar o mês acabar.
- **Exemplo:** luz prevista em R$ 130 e paga por R$ 143 → conta R$ 143. Internet de R$ 120 ainda não paga → conta R$ 120 previstos.
- **Casos difíceis:** o banco trouxe R$ 180 para "CEMIG", mas o pagamento ainda não foi ligado à conta de luz. Sem a regra, contariam R$ 180 + R$ 130 previstos; com ela, os R$ 180 ocupam o lugar dos R$ 130 até a conferência. Se a luz já tem baixa de verdade, os R$ 180 contam como gasto avulso. Conta fixa pausada e entrada marcada "não vai vir" não são previsões pendentes: nada ocupa o lugar delas (decisão de 15/12/2026).
- **Editar ou excluir o que já aconteceu (22/12/2026, QA de uso da S03):** o real fica como está. O valor novo de uma entrada ou conta fixa vale para os meses sem pagamento, e a excluída deixa na conta o que já caiu ou já foi pago, com linha própria no "Linha a linha": o nome dela e o valor real, para a soma das linhas fechar com o total (23/12/2026). Vale também para a parcela já paga de uma compra, de uma dívida ou de um valor a receber excluído: "Geladeira (1/4)" (27/12/2026). A entrada sem cadastro aparece somada na linha "Outras entradas", pelo mesmo motivo (26/12/2026). A entrada de um mês só que já caiu não muda de mês: o bico de R$ 500 recebido em dezembro e passado para janeiro contaria R$ 1.000.

### RN04 · O dia a dia (aprovada em 12/12/2026)
- **Regra:** o dia a dia do mês vale o maior entre o valor reservado e "o já gasto + o ritmo normal dos dias que faltam" (ritmo normal = reservado ÷ dias do mês).
- **Por quê:** quem passa do dia a dia no dia 20 não para de gastar. Considerar zero para os dias que faltam daria um "cabe" falso.
- **Exemplo:** R$ 1.000 reservados num mês de 30 dias (ritmo de R$ 33 por dia). Dia 10, gastou R$ 200: 200 + 33 × 20 = 867, menor que 1.000 → vale R$ 1.000. Dia 20, gastou R$ 1.100: 1.100 + 33 × 10 = 1.433 → vale R$ 1.433.
- **Casos difíceis:** desejo comprado (a TV planejada) não entra no dia a dia, porque já foi contado como desejo. Compra no cartão entra no dia a dia do mês da fatura (RN01). Gasto anotado à mão com data num mês que ainda não chegou conta no dia a dia daquele mês; como faltam todos os dias, vale o gasto + o reservado (decisão de 14/12/2026: antes, ele não contava em mês nenhum). Ex.: R$ 1.000 reservados e R$ 300 anotados para 10/02, vistos em janeiro: fevereiro mostra dia a dia de R$ 1.300.

## Grupo 2 · Entradas

### RN05 · Entrada certa, incerta e atrasada (aprovada em 12/12/2026)
- **Regra:** entrada certa conta na sobra. Entrada incerta (freela não garantido) aparece no mês, mas só conta quando cair. Entrada atrasada (passou a janela e não caiu) continua contando, e a revisão avisa. Se a pessoa marcar "não vai vir", ela sai da conta, com Desfazer. Se a pessoa informar uma data nova, a entrada passa a esperar essa data e deixa de aparecer como atrasada.
- **Por quê:** freela incerto contando como certo cria um "cabe" falso. Salário que atrasa dois dias quase sempre vem; tirá-lo da conta faria o mês todo virar "não cabe" à toa.
- **Exemplo:** salário de R$ 3.000, previsto do dia 1 ao 5. No dia 7 não caiu: aparece "atrasado" e continua contando R$ 3.000. Freela incerto de R$ 400 só soma quando o banco mostrar o depósito.
- **Casos difíceis:** a empresa avisou que o salário sai no dia 15: a pessoa informa a data nova e ele para de aparecer como atrasado.
- **Como a revisão avisa (25/12/2026, card 1 do plano do fim da V01):** depois de uma busca que deu certo, a entrada certa que passou da janela vira uma pergunta, com três botões. "Já recebi" dá a baixa: liga o depósito solto de valor parecido (até 10%), se o banco trouxe um, ou anota o valor previsto. "Ainda vem" pergunta de novo em 5 dias. "Não vai vir" tira da conta naquele mês. Se o dinheiro aparece ou a pessoa marca na tela, a pergunta fecha sozinha. Não pergunta de entrada cadastrada depois do fim da janela, nem de janela que começou antes da data de início do banco ligado: o dinheiro pode ter caído sem o app ver. A janela que acaba no fim do mês é perguntada nos 7 primeiros dias do mês seguinte.

### RN06 · O lançamento real assume o mês da previsão (aprovada em 12/12/2026)
- **Regra:** quando um lançamento do banco dá baixa numa previsão (entrada ou conta fixa), ele conta no mês da previsão, mesmo que tenha caído até 7 dias antes da janela.
- **Por quê:** sem isso, o mesmo dinheiro conta duas vezes: no mês em que caiu e como "atrasado" no mês certo.
- **Exemplo:** o salário de fevereiro (janela do dia 1 ao 5) caiu em 30/01, adiantado pelo fim de semana. Conta em fevereiro: janeiro não ganha um salário a mais e fevereiro não mostra "atrasado".
- **Casos difíceis:** aluguel que vence dia 1 e foi pago no dia 30 conta no mês do vencimento; o mês anterior não fica com dois aluguéis. Pago adiantado com o mês da previsão ainda no futuro (hoje é 30/01): fevereiro já conta o valor real, mesmo sendo um mês só de previsão (caso acrescentado no QA da S01, 13/12/2026; aprovado por Kalebe em 15/12/2026).

### RN07 · Valor a receber (aprovada em 12/12/2026)
- **Regra:** valor a receber aparece no mês de cada parcela, mas só conta na sobra quando o dinheiro entra. Se a pessoa marcar "conta como certo", ele vale como entrada certa: conta desde já e, se atrasar, segue a RN05 (continua contando, com aviso). A parcela fica recebida de dois jeitos: a IA reconhece um Pix daquela pessoa e avisa na revisão, ou a pessoa marca à mão (RF52 a RF54).
- **Por quê:** dinheiro que alguém deve é o mais incerto de todos, porque depende da outra pessoa. Contar antes de cair cria um "cabe" falso. Quando é garantido (um acerto com a empresa), a pessoa precisa poder dizer isso.
- **Exemplo:** o João deve R$ 600 em 3x de R$ 200, de janeiro a março. Janeiro mostra "a receber R$ 200", e o livre não muda. Caiu o Pix de R$ 200 do João: o livre de janeiro sobe R$ 200.
- **Casos difíceis:** o João pagou R$ 150 de uma parcela de R$ 200. Contam os R$ 150 que entraram; os R$ 50 restantes continuam "a receber" no mesmo mês, sem contar.
- **Como o app faz (25/12/2026, cards 7.1 e 7.2 da S07):** o dinheiro conta no mês em que entrou: a parcela de janeiro paga em fevereiro sobe o livre de fevereiro. O "conta como certo" conta até o mês fechar; se não veio, para de contar e a revisão avisa, uma vez por parcela. O Pix é marcado sozinho quando o documento é o de quem deve e o valor é o que falta da parcela (até 10% de diferença). Pelo nome, ou com outro valor, a revisão pergunta, e o "Sim" guarda o documento para a próxima vez. Com o documento cadastrado, nome parecido não vale.

## Grupo 3 · Cartão, parcelas, dívidas e contas futuras

Regras de cartão marcadas *(a confirmar com dados reais)* seguem a documentação da Pluggy e precisam do teste com um cartão com uso antes da sprint do cartão.

### RN08 · Em que fatura cai a compra no cartão (aprovada em 12/12/2026) *(a confirmar com dados reais)*
- **Regra:** compra feita **antes do dia de fechamento** entra na fatura aberta; compra **no dia do fechamento ou depois** entra na seguinte. A fatura pesa no mês do vencimento: se o dia do vencimento é depois do dia de fechamento, é no mesmo mês; se é antes, no mês seguinte.
- **Por quê:** o "cabe?" pergunta quando o dinheiro sai da conta (RN01). Errar a fatura joga a compra no mês errado.
- **Exemplo:** cartão que fecha dia 25 e vence dia 5. Compra em 24/01 → fatura de janeiro, paga em 05/02, pesa em fevereiro. Compra em 25/01 → fatura seguinte, paga em 05/03, pesa em março. Cartão que fecha dia 3 e vence dia 10 → a fatura é paga no mesmo mês.
- **Casos difíceis:** vencimento num sábado, 31/01, pago em 02/02: continua pesando em janeiro, o mês do vencimento (mesma lógica da RN06). A compra do dia do fechamento ir para a fatura seguinte varia de banco para banco. Se a Pluggy mandar a fatura de cada compra, vale o que ela mandar.
- **Na busca (16/12/2026, S02):** a compra numa conta de cartão do banco com o `cartao` cadastrado ganha o `cartao_id` e o mês da fatura: o do vencimento que a Pluggy manda (`billForecastDate`), ou a conta acima. Sem cartão cadastrado, a compra fica no mês da data, como `outro`, e a revisão pede o cadastro uma vez por cartão. Cadastrado o cartão, com a escolha de qual ele é no banco, a busca seguinte leva para a fatura certa as compras que tinham chegado antes, menos as que a pessoa já arrumou. *Por quê:* no mês da data, a compra e o pagamento da primeira fatura contariam duas vezes (27/12/2026; até aqui, a compra ficava no mês da data).
- **Estorno no cartão (16/12/2026, QA da S02):** o crédito na conta do cartão que não é o pagamento da fatura (estorno, devolução) segue a mesma regra da compra: ganha o `cartao_id` e o mês da fatura em que o banco o lança, e reduz o que sai naquele mês. Antes, ele virava entrada no mês da data, e a compra continuava inteira no mês da fatura.
- **Na conta (18/12/2026, S03):** estorno é o lançamento interpretado que entra, com `cartao_id` e sem ligação com uma entrada (`ehEstorno`, no `packages/core`). Ele não é entrada certa (não aumenta a folga da RN13): desconta o gasto do dia a dia do mês da fatura e as compras daquela fatura na RN10 (no mínimo zero). Estorno de uma compra de outro mês pode deixar o gasto do mês negativo. A compra parcelada estornada continua com as parcelas; o estorno desconta no mês dele. Exemplo: R$ 800 de compras, R$ 100 de estorno e R$ 950 pagos → R$ 250 sem registro, e sai R$ 950 no mês.

### RN09 · Parcelas (aprovada em 12/12/2026)
- **Regra:** cada parcela pesa no mês dela. Numa compra parcelada no cartão, a 1ª parcela vai na fatura da compra (RN08) e as outras, uma por fatura, nas seguintes. Parcelas contam em "parcelas do mês", nunca no dia a dia. Quando o total não divide certinho, os centavos que sobram vão na 1ª parcela.
- **Por quê:** quem parcela compromete os meses seguintes. Mostrar só o mês da compra faria março parecer livre sem estar. E a parcela no dia a dia contaria duas vezes.
- **Exemplo:** fone de R$ 100 em 3x, comprado em 10/01, cartão que fecha 25 e vence 5: R$ 33,34 em fevereiro, R$ 33,33 em março e R$ 33,33 em abril (`3334`, `3333`, `3333`).
- **Casos difíceis:** a pessoa cadastra o fone pelo chat e o banco traz a mesma compra depois. Não conta duas vezes: ver RN21. A parcela que já tem lançamento ligado conta pelo valor real no mês de caixa dele, e sai do mês em que estava prevista; em mês fechado, só conta a parcela que tem lançamento (decisão de 15/12/2026).
- **Carnê (25/12/2026, card 7.4 da S07; fecha o ponto aberto na revisão do PR #53):** a parcela da compra sem cartão recebe a baixa, à mão ou ligando o gasto que o banco trouxe, e conta no mês dela (RN06), sem contar de novo no dia a dia. A parcela do cartão não se marca à mão: ela já sai na fatura. O desejo parcelado pode ser comprado no carnê.
- **Editar com parcela paga (22/12/2026, QA de uso da S03; vale também para a dívida, RN11):** os valores e o mês da 1ª parcela não mudam mais. Para mudar, a pessoa exclui e cadastra só o que falta; a parcela paga continua na conta. Nome e pessoa seguem editáveis, e uma parcela a mais do mesmo valor pode. Ex.: dívida de R$ 300 em 3x com R$ 100 pagos, editada para R$ 600, daria R$ 100 pagos + R$ 400 a pagar, e R$ 100 sumiriam. O certo: excluir e cadastrar R$ 500 em 2x.
- **Parcela que vem do banco (16/12/2026, S02):** a compra no cartão com "parcela 3 de 5" liga na compra parcelada do mesmo cartão com o mesmo número de parcelas e o valor da parcela a até R$ 0,05; havendo mais de uma, a que tem aquela parcela no mês da compra. Sem nenhuma, a busca cria a compra, com o 1º mês contado para trás e todas as parcelas no valor que o banco mandou (o total não vem). As duas coisas têm Desfazer. A parcela pendente espera confirmar (com outro id, pela RN20; com o mesmo id, na busca em que confirma) e, até lá, conta como compra do cartão. Uma parcela já ligada não recebe outro lançamento: duas compras iguais no mesmo cartão ficam cada uma com a sua.

### RN10 · Pagamento da fatura (aprovada em 12/12/2026) *(a confirmar com dados reais)*
- **Regra:** o pagamento da fatura não é gasto novo. Conta como gasto só a parte sem compra registrada: valor pago − compras registradas naquela fatura, no mínimo zero. Essa parte entra como "a conferir", com aviso na revisão. Cadastrar uma compra antiga naquele cartão refaz a conta sozinho (RF42).
- **Por quê:** as compras já contaram no mês da fatura (RN08). Contar o pagamento inteiro somaria tudo de novo. Mas ignorar o pagamento inteiro esconderia compras que a pessoa nunca registrou.
- **Exemplo:** fatura paga em 05/02 com R$ 800 de compras registradas. A pessoa pagou R$ 950: R$ 150 contam como gasto em fevereiro, com o aviso "R$ 150 da fatura sem compras registradas". Depois ela cadastra um jantar de R$ 150 naquela fatura: a parte sem registro vira zero.
- **Casos difíceis:** pagou só R$ 700 de uma fatura de R$ 800. As compras continuam contando inteiras no mês da fatura (é a visão mais cuidadosa), a revisão avisa "faltaram R$ 100 da fatura", e o que sobrar com juros chega na fatura seguinte como parte sem registro. Pagamento de fatura sem o cartão ou o mês da fatura identificados não tem compra registrada: o valor inteiro fica "a conferir" (decisão de 15/12/2026). Fatura paga em mais de uma vez: vale o total pago; os pagamentos cobrem as compras na ordem em que saíram, e a parte sem registro fica no que passou delas (R$ 800 de compras, pagos R$ 600 e R$ 500: R$ 300 a conferir no segundo, 16/12/2026).
- **Na busca (16/12/2026, S02):** o pagamento é reconhecido pela categoria de pagamento de cartão da Pluggy, na conta corrente, já confirmado. O mês da fatura é o do vencimento mais perto da data do pagamento, a até 10 dias. Com um cartão nessa janela, é ele; com mais de um, o que tem as compras registradas mais perto do valor pago; empate ou nenhum cartão na janela vira a pergunta "O pagamento de fatura de R$ 950 é de qual cartão?", e até a resposta o valor inteiro fica a conferir. O aviso "R$ 150 da fatura do Nubank sem compras registradas." sai uma vez por fatura. A busca olha a fatura depois de ler todas as contas, para o total já ter as compras que chegaram junto. O pagamento que chegou antes do cartão, ou com uma pergunta que oferece cartões que já mudaram, é olhado de novo na busca seguinte (27/12/2026).

### RN11 · Dívidas e juros (aprovada em 12/12/2026)
- **Regra:** cada parcela de dívida sai da sobra do mês dela, até acabar (RF18, RF20). Sem juros, parcela = total ÷ número de parcelas, com os centavos na 1ª (como na RN09). Com juros (RF19, "se der tempo"), a pessoa informa a taxa ao mês e o sistema calcula parcelas iguais pela **tabela Price**; total de juros = soma das parcelas − valor emprestado. Juros que mudam (RF51): até a pessoa informar a taxa do mês, a previsão usa a última taxa conhecida.
- **Por quê:** dívida é saída certa todo mês, como conta fixa com data para acabar. Se o app calculasse o juros de um jeito diferente do credor, a pessoa veria parcelas erradas; a Price é a que bancos e lojas mais usam.
- **Exemplo:** R$ 1.000 em 4x sem juros → R$ 250 por mês. Com 2% ao mês → parcela de R$ 262,62; total R$ 1.050,48; juros R$ 50,48.
- **Casos difíceis:** a pessoa sabe o valor da parcela, mas não a taxa. Ela pode informar só a parcela; o sistema não precisa calcular nada.
- **Como o servidor aplica (18/12/2026, Tarefa 5 da S03):** a pessoa manda o total (os centavos que sobram vão na 1ª parcela, como na RN09) ou só a parcela (o total é parcela × número). A parcela é paga à mão, com "Paguei esta parcela" (a primeira em aberto, ou a escolhida) ou ligando um gasto que já existe; não há baixa automática pelo banco na V01 (decisão 7 do plano da S03). A parcela paga conta o valor real, no mês daquela parcela (como na RN06), e a prevista some. Ex.: R$ 100 em 3x a partir de janeiro, a 1ª paga com R$ 35 → janeiro conta R$ 35; fevereiro e março, R$ 33,33 previstos.

### RN12 · Contas futuras (aprovada em 12/12/2026)
- **Regra:** conta única no futuro (IPVA, matrícula) pesa no mês do vencimento (RF15). Quando é paga, o valor real ocupa o lugar do previsto (RN03).
- **Por quê:** é o tipo de gasto que pega a pessoa de surpresa. Aparecer com meses de antecedência é o que dá tempo de se planejar.
- **Exemplo:** IPVA de R$ 900 com vencimento em março: março mostra −R$ 900 desde já. Pago em março por R$ 870 → conta R$ 870.
- **Casos difíceis:** IPVA de março pago adiantado em janeiro: conta em janeiro, quando o dinheiro saiu, e sai de março. É diferente da RN06 de propósito: a RN06 existe porque salário e aluguel se repetem todo mês; conta única não se repete, então o mês real é o mais honesto. Paga no cartão, vale o mês da fatura (RN08).
- **Venceu e não foi paga (25/12/2026, decisão 4 do plano de janeiro):** quando o mês vira, ela passa a pesar no mês atual, como atrasada, até a pessoa pagar ou excluir. Presa no mês que fechou, sumiria da conta sem ninguém ver.

## Grupo 4 · "Cabe?"

### RN13 · Folga e as três respostas (aprovada em 12/12/2026)
- **Regra:** folga = 5% das entradas certas do mês, no mínimo R$ 50, e a pessoa pode ajustar. Depois da compra: livre ≥ folga → **Cabe**; 0 ≤ livre < folga → **Cabe, mas fica apertado** (âmbar); livre < 0 → **Não cabe**. A barra âmbar do "Seu ano" usa o mesmo limite.
- **Por quê:** um mês que termina com R$ 3 não é um mês tranquilo. A folga separa "cabe" de "cabe raspando", sem dizer que não pode.
- **Exemplo:** entradas certas de R$ 3.000 → folga R$ 150. Livre de R$ 500 e uma compra de R$ 300 → sobra R$ 200: Cabe. Compra de R$ 400 → sobra R$ 100: Cabe, mas fica apertado. Compra de R$ 550 → −R$ 50: Não cabe.
- **Casos difíceis:** mês com entradas de R$ 800 → 5% dá R$ 40, vale o mínimo de R$ 50. Mês sem nenhuma entrada certa → folga R$ 50. Livre exatamente igual à folga → Cabe.

### RN14 · O buraco passa adiante, a sobra prevista não (aprovada em 12/12/2026)
- **Regra:** entre o mês atual e os meses futuros, um mês previsto negativo que ninguém cobriu leva o negativo para o mês seguinte. Sobra prevista positiva não passa. Meses fechados não passam nada: o resultado real deles vai para o Guardado (RN17).
- **Por quê:** sem isso, março diria "Cabe" com fevereiro em −R$ 500. E a sobra prevista não passa porque previsão ainda não é dinheiro.
- **Exemplo:** fevereiro previsto em −R$ 500; março com livre de R$ 400 → março mostra −R$ 100. Se fevereiro estivesse em +R$ 500, março continuaria com R$ 400.
- **Casos difíceis:** a pessoa cobre fevereiro com R$ 500 do Guardado (RN18): fevereiro fica em zero e nada passa para março.

### RN15 · "Cabe?" no parcelado e o primeiro mês em que cabe (aprovada em 12/12/2026)
- **Regra:** no parcelado, vale a pior resposta entre os meses das parcelas, e a resposta diz qual mês aperta (RF23). Quando não cabe, o "primeiro mês em que cabe" é o primeiro mês de início em que todas as parcelas dão "Cabe" ou "Cabe, mas fica apertado". A resposta oferece guardar como desejo (RF29).
- **Por quê:** uma parcela que estoura um mês só já é um problema, mesmo que os outros meses estejam folgados.
- **Exemplo:** folga de R$ 150 em todos os meses. Livre: jan R$ 500, fev R$ 350, mar R$ 250, abr a jun R$ 600. Monitor de R$ 900 em 3x de R$ 300 a partir de janeiro: jan R$ 200 (Cabe), fev R$ 50 (apertado), mar −R$ 50 (Não cabe) → "Não cabe: março aperta". Começando em fevereiro ou março, março ainda estoura. Começando em abril: R$ 300 nos três meses → "Cabe a partir de abril".
- **Casos difíceis:** no "cabe?" à vista, só o mês da compra muda; mas, pela RN14, um negativo nele também pode passar adiante e apertar o mês seguinte. A resposta considera os meses seguintes também.
- **Na conta (18/12/2026, S03):** `cabe` e `ondeCabe`, no `packages/core`, calculam a mesma sobra com e sem a compra, que entra como um desejo a mais. Vale a pior resposta entre os meses em que o livre mudou: um mês que já estava ruim sem relação com a compra não pesa. Os meses vão do mês de hoje até 11 meses à frente ou até a última parcela, o que vier depois. Compra num mês que já passou é erro.

### RN16 · "Cabe usando o Guardado" (aprovada em 12/12/2026)
- **Regra:** quando não cabe só com o mês, mas o Guardado disponível cobre o que falta, a primeira resposta é **"Cabe usando R$ X do Guardado"** (RF47). X é o que falta para o livre do mês chegar a zero. Nada é reservado sem a pessoa confirmar.
- **Por quê:** "não cabe" para quem tem dinheiro guardado é mentira. Mas usar o guardado precisa ser escolha da pessoa, nunca automático.
- **Exemplo:** livre de R$ 300 e uma TV de R$ 500 → −R$ 200. Guardado de R$ 1.000 → "Cabe usando R$ 200 do Guardado".
- **Casos difíceis:** Guardado zero ou negativo (cheque especial) → a resposta é só "Não cabe", com o primeiro mês em que cabe.
- **Na conta (25/12/2026, S05):** no parcelado, soma o que falta em cada mês das parcelas. Mês coberto não passa buraco para o seguinte (RN14), então a mesma falta não é cobrada duas vezes. Um mês que já estava negativo sem relação com a compra não entra. O que já está reservado não cobre outra compra. Confirmada a reserva, o desejo deixa de dizer "não cabe": um mês seguinte ainda negativo, mas melhor do que sem ele, não conta contra (26/12/2026).
- **Falta que vem de antes (aprovada por Kalebe em 26/12/2026):** a compra só pede do Guardado o que falta no próprio mês. Se o mês dela já recebe a falta de um mês anterior, negativo sem relação com a compra, a resposta é "Não cabe" com o mês a cobrir primeiro. Exemplo: fevereiro em −R$ 500, março com R$ 400 livres sozinho e uma TV de R$ 300 em março → "cubra fevereiro com o Guardado primeiro"; coberto fevereiro, a TV cabe sem usar o Guardado. O app só diz isso quando o Guardado dá para tudo. Por quê: reservada em março, a falta de fevereiro sairia do Guardado duas vezes (RN18).

## Grupo 5 · Guardado

### RN17 · Como o Guardado é calculado (aprovada em 12/12/2026)
- **Regra:** Guardado = valor inicial + sobras reais dos meses fechados − o que está reservado em meses abertos. É calculado na hora pela mesma função da sobra, nunca gravado. O valor inicial vem do "Seu começo": o app sugere pelos saldos das contas (pode ser negativo) e a pessoa confirma.
- **Por quê:** um número gravado fica velho. Um lançamento atrasado, uma correção ou um Desfazer num mês já fechado aparecem sozinhos quando o número é refeito na hora.
- **Exemplo:** inicial R$ 500; dezembro fechou com sobra real de R$ 300; janeiro fechou com −R$ 100; R$ 200 reservados para fevereiro → Guardado de R$ 500 (500 + 300 − 100 − 200).
- **Casos difíceis:** o banco traz em fevereiro um gasto de R$ 40 de dezembro. A sobra real de dezembro vira R$ 260 e o Guardado cai R$ 40 sozinho. Se o Guardado se afasta mais de R$ 100 do saldo real das contas (descontado o resultado do mês atual até hoje), a revisão avisa uma vez.

### RN18 · Usar o Guardado é reservar, não descontar (aprovada em 12/12/2026)
- **Regra:** cobrir um mês apertado ou um desejo com o Guardado reserva o valor para aquele mês. Quando o mês fecha, a reserva é liberada e vale só o resultado real.
- **Por quê:** se a reserva fosse descontada e o mês fechasse negativo também, o mesmo dinheiro sairia duas vezes do Guardado.
- **Exemplo:** fevereiro previsto em −R$ 200; a pessoa reserva R$ 200 do Guardado. Fevereiro fecha com −R$ 150 de verdade: o Guardado cai R$ 150, e não R$ 200 nem R$ 350.
- **Casos difíceis:** fevereiro fecha com +R$ 80, mesmo com a reserva: o Guardado sobe R$ 80, e a reserva some.
- **Falta que vem de antes (26/12/2026):** fevereiro em −R$ 500 e março, sozinho, em −R$ 200: março mostra −R$ 700 (RN14), mas a tela não oferece reservar R$ 700 nele, e sim cobrir fevereiro primeiro. Reservados em março, os R$ 500 sairiam do Guardado de novo quando fevereiro fechasse.

## Grupo 6 · Não contar duas vezes

### RN19 · Transferência entre contas próprias (aprovada em 12/12/2026)
- **Regra:** dinheiro que vai de uma conta da pessoa para outra conta dela não é gasto nem entrada (RF41). Conta própria = toda conta das conexões dela no Meu Pluggy, ou um Pix com o CPF dela (RF65).
- **Por quê:** mudar dinheiro de bolso não muda quanto a pessoa tem. Contar os dois lados faria a sobra subir e descer à toa.
- **Exemplo:** Pix de R$ 500 do Inter para o Nubank, os dois conectados: a saída e a entrada ficam fora da conta.
- **Casos difíceis:** Pix para o próprio CPF numa conta que não está conectada (uma poupança em outro banco): fica fora da conta, porque o dinheiro continua dela. A revisão mostra isso uma vez para a pessoa confirmar. Um Pix para outra pessoa com o mesmo nome não conta como transferência: vale o CPF, não o nome.
- **Na busca (16/12/2026, S02):** fica fora da conta o lançamento confirmado com o CPF ou CNPJ de quem tem as conexões, o que a Pluggy marca como transferência da mesma pessoa e, no cartão, o crédito do pagamento da fatura. A pergunta "A transferência de R$ 300 foi para outra conta sua?" [É minha] [Foi gasto] aparece quando o outro lado não está numa conta conectada (mesmo valor, sentido oposto, data a até 3 dias); se o outro lado chega depois, a pergunta ainda sem resposta sai. Os nomes das categorias da Pluggy ficam a confirmar com dados reais.

### RN20 · Lançamento repetido do banco (aprovada em 12/12/2026)
- **Regra:** lançamento com o mesmo id da Pluggy é o mesmo. Além do id, um lançamento pendente que é confirmado com outro id é juntado pelo conteúdo (conta, valor, data e documento) (RF43). Pendente é provisório.
- **Por quê:** o banco às vezes manda a mesma compra duas vezes, primeiro pendente e depois confirmada. Sem juntar, ela conta em dobro.
- **Exemplo:** compra de R$ 45 aparece pendente na segunda e confirmada na terça, com outro id: fica um gasto só, de R$ 45.
- **Casos difíceis:** dois cafés de R$ 5 no mesmo lugar e no mesmo dia, os dois confirmados. Juntar pelo conteúdo só quando um dos dois é pendente; dois confirmados com ids diferentes são dois gastos.
- **Valor que muda (27/12/2026):** o pendente de R$ 45 confirmado com o mesmo id por R$ 52 passa a valer R$ 52 e volta para a revisão, a não ser que a pessoa já tenha corrigido o valor (RN26). Confirmado por R$ 0, sai da conta, como o que some (RN22).

### RN21 · Lançado à mão e depois vindo do banco (aprovada em 12/12/2026)
- **Regra:** quando o banco traz um gasto parecido com um que a pessoa já lançou à mão (mesmo valor, mesma conta ou cartão, data perto), os dois são ligados e contam uma vez só. Vale o valor e a data do banco; a categoria que a pessoa deu continua (RN26). Vale também para cada parcela de uma compra parcelada cadastrada à mão. "Data perto" = até 3 dias de diferença.
- **Por quê:** quem lança pelo chat na hora da compra não pode ser punido quando o banco chega depois com a mesma compra.
- **Exemplo:** "gastei 40 no lanche" na sexta; no sábado o banco traz R$ 40 na mesma conta, com data de sexta: um gasto só, com a categoria que a pessoa deu.
- **Casos difíceis:** a pessoa disse R$ 40, e o banco trouxe R$ 44 (gorjeta). Valor diferente não liga sozinho: a revisão pergunta "É o lanche de R$ 40?".
- **Como a busca aplica (16/12/2026, Tarefa 8 da S02):** vale para o lançado pela tela ou pelo chat que ainda conta, no mesmo sentido. "Mesma conta ou cartão" = o lançado à mão sem cartão bate com qualquer conta; com cartão, só com aquele cartão. Com mais de um igual, fica o de data mais perto. O lançamento do banco fica com a categoria da pessoa e, se o de mão tinha baixa (a pessoa marcou "paguei"), com a baixa e o mês dela (RN06). A pergunta só aparece para valor até 20% diferente; mais que isso é outro gasto. As parcelas da compra parcelada ficam com a esteira do cartão (Tarefa 7).
- **Desejo comprado e parcela de dívida (18/12/2026, Tarefa 5 da S03):** a ligação que o lançado à mão tinha passa inteira para o do banco: a baixa, a parcela da dívida (com o número) e o desejo comprado. Ex.: a pessoa marca a TV de R$ 2.000 como comprada no dia 15 e o banco traz R$ 2.000 no dia 16: um gasto só, que continua sendo a TV, em "desejos do mês", e nunca no dia a dia (RN04). O mês vai junto só quando está preso à ligação (baixa e parcela, RN06); o desejo comprado fica no mês do lançamento do banco. O mesmo vale para o pendente que volta confirmado (RN20).

### RN22 · O que some do banco (aprovada em 12/12/2026)
- **Regra:** a cada busca, o servidor relê os últimos 7 dias e, no cartão, a fatura aberta inteira. Um lançamento que sumiu nessa janela (compra cancelada antes de confirmar) é marcado "sumiu" e sai da conta, com aviso se já tinha sido classificado.
- **Por quê:** compra cancelada continuaria pesando na sobra para sempre. E sumir em silêncio quebra o "nunca falha calado".
- **Exemplo:** compra pendente de R$ 120 na segunda, cancelada na terça: na busca de quarta ela some, sai da sobra, e a revisão avisa "A compra de R$ 120 foi cancelada pelo banco".
- **Casos difíceis:** lançamento com mais de 7 dias que some não é relido; continua contando. *(a confirmar com dados reais: o formato dos pendentes ainda não foi testado)*
- **Como a janela é contada (15/12/2026, Tarefa 6 da S02):** a busca pede à Pluggy desde `max(data de início, min(hoje − 7, dia da última busca que deu certo − 1))`, e no cartão também desde o início da fatura aberta (o dia do último fechamento). Assim, depois de dias com o servidor fora, a busca pega o que faltou, mas só some o que está na janela de 7 dias (ou na fatura aberta). O primeiro dia pedido nunca faz algo sumir, porque a Pluggy pode contar esse dia em outro fuso: na dúvida, o lançamento continua contando. Sumir só tira da conta o que estava valendo (`interpretado`) e não troca um estado que a pessoa definiu (RN26). Desfeito o "sumiu", a busca seguinte não marca de novo.
- **O que some e volta (27/12/2026):** a compra marcada "sumiu" que o banco manda de novo volta a contar, a conferir, e o aviso de cancelada sai. Por 7 dias a busca ainda procura o que sumiu, mesmo fora da janela. Se outro lançamento já ficou com a baixa dela, ela volta sem a baixa.

## Grupo 7 · Banco e contas fixas

### RN23 · Baixa na conta fixa e na entrada (aprovada em 12/12/2026)
- **Regra:** o código dá baixa sozinho quando um lançamento do banco bate com uma fixa ou entrada prevista: mesmo documento (CPF/CNPJ) ou o nome do extrato cadastrado (RF08, RF09), dentro da janela de até 7 dias antes (RN06) e até 7 dias depois do vencimento. Valor: fixa de valor fixo aceita até 10% de diferença; fixa que varia (luz, água) aceita qualquer valor, porque o real é o que vale. Fora disso, a revisão pergunta.
- **Por quê:** dar baixa sozinho é o que tira trabalho da pessoa. Mas uma baixa errada esconde uma conta que ainda vai sair, então na dúvida o código pergunta.
- **Exemplo:** aluguel de R$ 1.200 no dia 10; Pix de R$ 1.200 para o mesmo CPF no dia 9 → baixa. Luz prevista em R$ 130; CEMIG R$ 143 → baixa, conta R$ 143 (RN03).
- **Casos difíceis:** duas fixas com o mesmo CNPJ (duas linhas da Vivo) e um pagamento só: a revisão pergunta qual é.
- **Como a busca aplica (16/12/2026, Tarefa 8 da S02):**
  - O nome do extrato é comparado sem acento e em maiúsculas, contido na descrição do banco. Entrada vale só para dinheiro que entra; conta fixa, só para o que sai.
  - A janela vale no mês anterior, no mês da data e no seguinte; a previsão tem de valer naquele mês (conta fixa ativa, RN24; entrada de um mês só, no mês dela) e não ter baixa ainda. Se dois meses servem, fica o de janela mais perto da data.
  - Entrada incerta aceita qualquer valor, como a fixa que varia: o freela raramente vem no valor previsto, e ela só conta quando cai (RN05).
  - Primeiro valem as previsões na tolerância: se é uma só, dá baixa, mesmo que outra com o mesmo documento esteja fora (Vivo de R$ 99 e de R$ 50, pagamento de R$ 99). Se são duas ou mais na tolerância, ou nenhuma, a revisão pergunta, com as opções na ordem do valor mais perto. Até a resposta, o lançamento ocupa a primeira (RN03).
  - Previsão que já tem baixa no mês não recebe outra: o segundo pagamento igual conta como gasto avulso.
  - A entrada com data nova (RN05) espera até a data nova: a janela daquele mês vai até ela, mais os 7 dias.
  - A busca só decide no lançamento confirmado: o pendente espera confirmar, como na transferência e na fatura. A baixa que a pessoa deu num pendente passa para o confirmado quando os dois são juntados (RN20), junto com a categoria dela.

### RN24 · Conta fixa ativa ou pausada (aprovada em 12/12/2026)
- **Regra:** pausada sai da sobra a partir do mês em que foi pausada; reativada volta a partir do mês do pagamento (RF68). A revisão pergunta "[Pausei] [Paguei por fora] [Ainda vou pagar]" 5 dias depois do vencimento sem pagamento. "Paguei por fora" dá baixa com o valor previsto, que a pessoa pode corrigir. "Ainda vou pagar" pergunta de novo 5 dias depois. Fixa pausada que volta a aparecer pergunta "[Reativar] [Foi só este mês]"; "Foi só este mês" conta o pagamento como gasto daquele mês e a conta continua pausada.
- **Por quê:** academia que a pessoa trancou não pode continuar comendo a sobra dos próximos meses. E guardar a data de cada mudança mantém o histórico certo.
- **Exemplo:** academia de R$ 90 no dia 8. Dia 13, sem pagamento: a revisão pergunta, a pessoa toca "Pausei" → os R$ 90 saem deste mês e dos seguintes.
- **Casos difíceis:** a pessoa pausa em março e o banco traz em abril um pagamento atrasado de março. Como está fora da janela da RN23, a revisão pergunta "É o pagamento de março?"; com o "sim", dá baixa em março e a conta continua pausada. Antes da pergunta da revisão, a tela do mês já mostra a fixa ativa que passou do vencimento sem pagamento como "Já venceu, ainda não paga", com o selo âmbar "venceu", e ela continua contando (14/12/2026).
- **Como é feito (25/12/2026, cards 4.5 e 4.6 da S04):**
  - Só pergunta "vencia dia 8 e não apareceu" depois de uma busca que deu certo, e uma vez por conta e mês. Não pergunta se a conta foi cadastrada depois do vencimento, se o banco foi ligado depois dele, ou se já há um "é a Academia?" sem resposta (RN23). Do mês passado, só até 7 dias depois do dia de perguntar.
  - O pagamento de uma conta pausada, na janela da RN23 de um mês pausado, pergunta "[Reativar] [Foi só este mês]". Fora da janela, com a pausa neste mês ou no anterior, pergunta se é o do mês da pausa. Até a resposta, conta no dia a dia. As duas respostas ligam o pagamento à conta, no mês dele.
  - Pausar pela folha da conta responde a pergunta aberta daquele mês em diante.

### RN25 · Conta fixa nova (aprovada em 12/12/2026)
- **Regra:** quando o mesmo pagamento aparece 2 meses seguidos perto do mesmo dia, a revisão pergunta uma vez se é conta fixa (RF67). "Mesmo pagamento" = mesmo documento ou nome, valor até 10% diferente e dia até 3 dias de diferença. Um "não" fica guardado e a pergunta não volta.
- **Por quê:** a pessoa não precisa lembrar de cadastrar tudo no começo; o app percebe sozinho. Perguntar de novo depois de um "não" seria chato.
- **Exemplo:** Pix de R$ 90 para ACADEMIA no dia 8 de janeiro e R$ 90 no dia 9 de fevereiro → "Vi um Pix de R$ 90 para ACADEMIA todo dia 8. É conta fixa?"
- **Casos difíceis:** mercado toda semana no mesmo lugar não é conta fixa: aparece várias vezes no mês, não uma. Só pergunta quando o pagamento aparece uma vez em cada mês. A parcela do cartão, a parcela de uma dívida ou de um carnê cadastrado e o pagamento da fatura também se repetem, e não viram pergunta: já estão na conta de outro jeito (25/12/2026). Se a pessoa cadastrou a conta à mão, sem documento, a pergunta vira "É a conta fixa Academia?", para não nascer outra igual.

### RN26 · Quem definiu cada campo (aprovada em 12/12/2026)
- **Regra:** cada campo guarda quem o definiu. A ordem de força é: pessoa > regra aprendida > Pluggy > IA. Reprocessar nunca sobrescreve o que veio de alguém mais forte; a resposta da IA que chega depois de a pessoa já ter classificado é descartada.
- **Por quê:** se a IA desfizesse uma correção da pessoa, ela deixaria de confiar no app e teria de corrigir de novo todo dia.
- **Exemplo:** a pessoa muda "JOAO S." de Transferência para Lanche. Na busca seguinte, a Pluggy diz "Transferência" e a IA diz "Outros": continua Lanche.
- **Casos difíceis:** a pessoa ensina "JOAO S. = Lanche" (regra aprendida), mas num dia muda um lançamento só para Presente. Aquele lançamento fica Presente; os próximos seguem a regra.
- **Como a busca aplica (16/12/2026, Tarefa 8 da S02):** a categoria da Pluggy entra traduzida para as 8 de começo, só no gasto, com `categoria_definida_por = pluggy`; a que não tem tradução fica para a IA. A regra aprendida troca a da Pluggy e só vale se a categoria é do tipo do lançamento (gasto ou entrada). Corrigir a categoria de um lançamento do banco cria a regra se ela ainda não existe; se já existe, a correção vale só para aquele lançamento (o caso do Presente). Os passos da busca só olham os lançamentos novos e confirmados, sem ligação, depois do cartão, da transferência e da parcela; nenhum escreve num campo que a pessoa definiu.
- **No chat (22/12/2026, Tarefa 8 da S03):** no gasto anotado pela conversa, a categoria é da IA (`ia`), a mais fraca. Quando o banco traz o mesmo gasto (RN21), a categoria da Pluggy ou da regra aprendida vence; se a pessoa trocou a categoria, vence a dela. A categoria que a pessoa diz ("categoria Lazer") e a que ela já corrigiu num gasto do chat com a mesma descrição valem mais que a da IA (27/12/2026).

### RN27 · Datas no dia local (aprovada em 12/12/2026)
- **Regra:** data com horário (UTC) é convertida para o horário de São Paulo antes de achar o mês. Data sem horário (meia-noite UTC) fica como veio.
- **Por quê:** o banco manda datas em UTC, 3 horas à frente. Sem converter, uma compra de noite no último dia do mês cairia no mês seguinte.
- **Exemplo:** compra em 31/01 às 22h (São Paulo) chega como 01/02 01h UTC → fica em 31/01, janeiro.
- **Casos difíceis:** um lançamento com data 01/02 00:00 UTC e sem horário de verdade (só a data). Converter jogaria para 31/01; como não tem horário, fica 01/02.

## Grupo 8 · Desfazer e segurança dos comandos

### RN28 · Desfazer e comando repetido (aprovada em 12/12/2026)
- **Regra:** tudo o que a pessoa ou a IA lança, muda ou exclui mostra "Desfazer" (RNF05). Desfazer aplica o inverso só se nada mudou depois naquele registro; se mudou, avisa que não dá. Um comando que muda várias coisas (juntar repetidos) é desfeito inteiro. Cada comando leva uma chave única: o mesmo comando enviado duas vezes vale uma. A mesma chave num pedido diferente (outro comando, outro item ou outro corpo) é recusada, nunca respondida com o resultado do primeiro (14/12/2026). Apagar pelo chat pede confirmação antes.
- **Por quê:** a IA vai errar às vezes; o Desfazer é o que deixa a pessoa confiar nela. E dois toques ou internet ruim não podem lançar o gasto em dobro.
- **Exemplo:** a IA lança "lanche R$ 40"; a pessoa toca Desfazer e o gasto some, com o livre voltando a ser o de antes. O celular manda "gastei 40" duas vezes por causa da rede: um gasto só.
- **Casos difíceis:** a IA lançou R$ 40, a pessoa mudou para R$ 45, e depois tocou Desfazer no lançamento original da IA. Como o registro mudou depois, o app avisa que não dá e oferece desfazer a mudança mais recente primeiro.
