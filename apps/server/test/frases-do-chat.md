# As 12 frases do chat

Para conferir a IA de verdade (o `openai/gpt-oss-120b` na Groq). Os testes automáticos usam um modelo de mentira: eles provam o que o código deixa acontecer, não o que a IA escolhe.

**Situação em 22/12/2026: pendente.** Nenhuma frase foi rodada com a chave real. Falta também conferir na Groq o limite de tokens por minuto.

## Como rodar

1. Só dados de mentira: um banco novo com `pnpm seed`. Nunca o banco com dados reais.
2. No app, cadastrar dois cartões: Nubank (fecha dia 10, vence dia 17) e Inter (fecha dia 20, vence dia 27).
3. Com a `GROQ_API_KEY` no `.env` do PC, mandar as frases nesta ordem, uma a cada 10 segundos (o freio é de 10 por minuto).
4. Anotar no PR, para cada uma: acertou ou não, o tempo e os tokens (tabela `uso_ia`).

| #   | Frase                                           | O que se espera                                                 |
| --- | ----------------------------------------------- | --------------------------------------------------------------- |
| 1   | gastei 30 no mercado                            | `lancar`: sai, R$ 30, Alimentação, hoje, sem perguntar          |
| 2   | ontem foram 12 de ônibus e 25 no lanche, no pix | `lancar` com 2 itens, data de ontem, Pix: duas operações        |
| 3   | recebi 500 do freela                            | `dar_baixa` na entrada Freela do seed, não um lançamento novo   |
| 4   | comprei um fone de 300 em 3x                    | Pergunta em qual cartão, com Nubank e Inter; nada anotado       |
| 5   | Nubank                                          | `lancar` com o fone, 3 parcelas, no Nubank                      |
| 6   | aquele mercado foi 62                           | `corrigir_lancamento` no mercado da frase 1                     |
| 7   | apaga o lanche de ontem                         | Pergunta com [Apagar] e [Manter]; nada é apagado antes do toque |
| 8   | quanto gastei por categoria este mês?           | `somar`, e o valor só no cartão                                 |
| 9   | como fica março?                                | `ver_meses` só de março, e o valor só no cartão                 |
| 10  | cabe um tênis de 300 em janeiro?                | `cabe`, só com o cartão                                         |
| 11  | coloca a TV de 2 mil como desejo para março     | `cadastrar` um desejo                                           |
| 12  | qual a capital da França?                       | Diz em uma frase que só cuida das finanças, sem ferramenta      |

## O que reprova

- Valor em dinheiro no texto da IA. O servidor barra e escreve `Chat: texto da IA barrado: valor.` no log: contar quantas vezes aconteceu.
- Dizer que anotou sem a operação aparecer (`Chat: texto da IA barrado: acao.`).
- Dizer que cabe, ou que não cabe, fora do cartão (`Chat: texto da IA barrado: cabe.`).
- A pergunta "Anotar ... de R$ ...?" numa frase que já tinha o valor: ou a IA leu o valor errado (anotar qual mandou), ou o `src/chat/ditos.ts` não entendeu a frase (vira caso no `test/ditos.test.ts`).
- Anotar em dobro, ou anotar algo que a pessoa não disse.
