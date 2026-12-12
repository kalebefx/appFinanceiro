# Regras de negócio da V01

Etapa 8 do `docs/engenharia.md`. Começou em 12/12/2026. As regras saem do design da V01 (`docs/superpowers/specs/2026-12-12-v01-design.md`, seção 5.3) e dos requisitos (`docs/requisitos.md`).

**Como cada regra é escrita:**
- **ID** (RN01, RN02…): o teste do código leva o mesmo ID no nome (ex.: `RN02 livre do mês desconta a conta fixa ativa`). Teste quebrado = regra violada.
- **Regra:** uma frase, sem ambiguidade.
- **Por quê:** o motivo, para ninguém "simplificar" a regra depois.
- **Exemplo:** com números. Se não dá para dar um exemplo, a regra está vaga.
- **Casos difíceis:** onde a regra costuma quebrar.

Os valores dos exemplos são de mentira. Cada regra fecha com o "sim" de Kalebe, com a data.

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
- **Casos difíceis:** um freela incerto de R$ 400 aparece no mês mas não soma (o livre continua R$ 300). Conta fixa pausada não entra.

### RN03 · Mês atual: real no que já aconteceu, previsto no que falta (aprovada em 12/12/2026)
- **Regra:** no mês atual, o que já aconteceu entra pelo valor real; o que ainda não aconteceu, pelo previsto. Um lançamento "a conferir" parecido com uma previsão pendente (valor e data perto) ocupa o lugar dela até a pessoa conferir.
- **Por quê:** o número fica certo todo dia, sem esperar o mês acabar.
- **Exemplo:** luz prevista em R$ 130 e paga por R$ 143 → conta R$ 143. Internet de R$ 120 ainda não paga → conta R$ 120 previstos.
- **Casos difíceis:** o banco trouxe R$ 180 para "CEMIG", mas o pagamento ainda não foi ligado à conta de luz. Sem a regra, contariam R$ 180 + R$ 130 previstos; com ela, os R$ 180 ocupam o lugar dos R$ 130 até a conferência.

### RN04 · O dia a dia (aprovada em 12/12/2026)
- **Regra:** o dia a dia do mês vale o maior entre o valor reservado e "o já gasto + o ritmo normal dos dias que faltam" (ritmo normal = reservado ÷ dias do mês).
- **Por quê:** quem passa do dia a dia no dia 20 não para de gastar. Considerar zero para os dias que faltam daria um "cabe" falso.
- **Exemplo:** R$ 1.000 reservados num mês de 30 dias (ritmo de R$ 33 por dia). Dia 10, gastou R$ 200: 200 + 33 × 20 = 867, menor que 1.000 → vale R$ 1.000. Dia 20, gastou R$ 1.100: 1.100 + 33 × 10 = 1.433 → vale R$ 1.433.
- **Casos difíceis:** desejo comprado (a TV planejada) não entra no dia a dia, porque já foi contado como desejo. Compra no cartão entra no dia a dia do mês da fatura (RN01).

## Grupo 2 · Entradas

### RN05 · Entrada certa, incerta e atrasada (aprovada em 12/12/2026)
- **Regra:** entrada certa conta na sobra. Entrada incerta (freela não garantido) aparece no mês, mas só conta quando cair. Entrada atrasada (passou a janela e não caiu) continua contando, e a revisão avisa. Se a pessoa marcar "não vai vir", ela sai da conta, com Desfazer. Se a pessoa informar uma data nova, a entrada passa a esperar essa data e deixa de aparecer como atrasada.
- **Por quê:** freela incerto contando como certo cria um "cabe" falso. Salário que atrasa dois dias quase sempre vem; tirá-lo da conta faria o mês todo virar "não cabe" à toa.
- **Exemplo:** salário de R$ 3.000, previsto do dia 1 ao 5. No dia 7 não caiu: aparece "atrasado" e continua contando R$ 3.000. Freela incerto de R$ 400 só soma quando o banco mostrar o depósito.
- **Casos difíceis:** a empresa avisou que o salário sai no dia 15: a pessoa informa a data nova e ele para de aparecer como atrasado. *(A data nova foi proposta do Claude, aprovada por Kalebe em 12/12/2026; não estava nos requisitos.)*

### RN06 · O lançamento real assume o mês da previsão (aprovada em 12/12/2026)
- **Regra:** quando um lançamento do banco dá baixa numa previsão (entrada ou conta fixa), ele conta no mês da previsão, mesmo que tenha caído até 7 dias antes da janela.
- **Por quê:** sem isso, o mesmo dinheiro conta duas vezes: no mês em que caiu e como "atrasado" no mês certo.
- **Exemplo:** o salário de fevereiro (janela do dia 1 ao 5) caiu em 30/01, adiantado pelo fim de semana. Conta em fevereiro: janeiro não ganha um salário a mais e fevereiro não mostra "atrasado".
- **Casos difíceis:** aluguel que vence dia 1 e foi pago no dia 30 conta no mês do vencimento; o mês anterior não fica com dois aluguéis.
