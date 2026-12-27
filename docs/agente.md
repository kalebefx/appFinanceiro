# Comportamento do agente de IA (V01)

Etapa 3 do `docs/engenharia.md`, fechada em 12/12/2026. Cada item foi aprovado por Kalebe na data indicada.

Base já decidida nos requisitos: a IA é integrada de verdade, vê todos os dados da pessoa, conversa livremente, é focada só em finanças e direta, e responde perguntas livres com ferramentas de consulta (na V01 não roda código; revisado em 12/12/2026). Os números oficiais (sobra do mês e "cabe?") vêm sempre da mesma função do código que a tela usa (RNF03).

## 1. O que ela faz sozinha (aprovado em 12/12/2026)
Faz e mostra na revisão do dia, com "Desfazer":
- Lança o gasto contado no chat ("gastei 30 no mercado").
- Classifica o que o banco trouxe quando já sabe o que é.
- Dá baixa numa conta fixa quando o pagamento aparece no banco.
- Marca a entrada como recebida quando o depósito cai.
- Junta um gasto repetido (contado no chat e trazido pelo banco).

## 2. O que ela só sugere (aprovado em 12/12/2026)
A pessoa decide. Exemplos:
- "Vi um Pix de R$ 90 para ACADEMIA FORÇA todo dia 8. É conta fixa?"
- "Você gastou R$ 200 a mais no dia a dia este mês. Quer aumentar o valor reservado?"
- "Março apertou. Quer mover o tênis para abril?"

## 3. O que ela nunca faz (aprovado em 12/12/2026)
- Pagar contas ou mover dinheiro.
- Apagar sem confirmar antes.
- Inventar um número; se não souber, diz que não sabe.
- Indicar investimento específico.
- Dar sermão ou fazer a pessoa se sentir mal por um gasto.
- Gravar um valor que a pessoa não escreveu.

**O código garante o último (22/12/2026, QA da S03).** Ao anotar, corrigir, cadastrar ou dar baixa, o valor tem de estar no que a pessoa escreveu, nesta mensagem ou nas recentes: "30", "30,50", "2 mil", "cento e vinte". "3x de 50" vale a parcela e o total, e o número de parcelas também precisa ter sido dito. Se não bate, nada é gravado e o código pergunta, com o valor escrito por ele: "Anotar Mercado de R$ 30?" [Anotar R$ 30 em Mercado] [Não]. A opção tocada vira a próxima mensagem da pessoa, já com o valor, e aí é anotado. O valor que já está no app (a conta prevista, o lançamento sem mudança) não precisa ser dito. O nome novo de um lançamento também precisa ter uma palavra da pessoa. E são no máximo 5 mudanças por mensagem; o app diz o que ficou de fora.
*Por quê:* "gastei 30" sem confirmação só é seguro se o que entra é mesmo 30.

## 4. Quando ela pergunta e como aprende (aprovado em 12/12/2026)
- Só pergunta quando não dá para saber (ex.: Pix para "João S.").
- A pergunta vem com botões de resposta rápida.
- Lembra a resposta para sempre e aplica nas próximas vezes.
- Correção de categoria feita pela pessoa também vira aprendizado.

## 5. Como ela fala (aprovado em 12/12/2026)
- Direta e curta: a resposta primeiro, o porquê depois, se precisar.
- Tom calmo, sem exclamação, sem excesso de emoji e sem zoar dos gastos.
- Trata a pessoa por "você", em português do dia a dia.
- Exemplo: "Cabe. A sobra de janeiro vai de R$ 420 para R$ 320."
- O número oficial aparece num cartão montado pela tela com o resultado da ferramenta; o texto da IA fica em volta, sem repetir o número (design da V01, seção 5.7; 12/12/2026).
- **O servidor garante isso, não só a instrução (decidido em 22/12/2026, Tarefa 8 da S03):**
  - Texto livre da IA com valor em dinheiro é descartado inteiro. A regra é ao contrário desde 22/12/2026 (QA da S03): todo número é valor até prova em contrário, com ou sem R$ ("restam 85", "trinta e cinco"). Só passam data, parcela, contagem e nome com número ("dia 10", "em 3x", "2 desejos", "PS5").
  - Também não sai o que diz "anotei", "já está na conta" ou "apaguei" sem a ferramenta ter feito, nem "cabe", "não cabe" ou "pode comprar": se cabe, quem responde é o cartão. Perguntar ("Cabe em qual mês?") pode.
  - Para conferir antes de mostrar, o texto sai inteiro, não letra a letra. As respostas têm uma ou duas frases.
  - A pessoa nunca fica sem resposta. Se já há um cartão que responde, ele fica sozinho. Sem cartão, o código pergunta o que ela quer ver ou avisa que nada foi anotado nesta mensagem.
  - Sem nenhuma entrada certa cadastrada, "cabe?" não vira cartão, nem "quanto sobra" quando a conta dá zero: o código pede o cadastro e ensina a frase que cadastra o salário pelo chat, "recebo 3000 de salário todo dia 5" (22/12/2026, QA de uso da S03). Um "não cabe" ali pareceria resposta, e é só falta de cadastro.
  - A conversa reaberta mostra o estado de agora: o desejo que já foi guardado, a mudança que já foi desfeita e o lançamento que já foi apagado (22/12/2026, QA de uso da S03).
  - O exemplo acima ("vai de R$ 420 para R$ 320") hoje é o cartão da tela, não o texto da IA.
  *Por quê:* a pessoa decide dinheiro com o que lê ali, e um número inventado no meio da conversa parece oficial.

## 6. Assunto fora de finanças (aprovado em 12/12/2026)
Responde curto que só cuida das finanças e volta ao assunto. Mantém o foco e o custo baixo.

## 7. Revisão do dia (aprovado em 12/12/2026)
A notificação diz quantas coisas há para conferir. Ao tocar, abre o chat com:

```
Resumo de hoje
✔ Internet R$ 120: marquei como paga
✔ Mercado R$ 62: lancei em Alimentação
? Pix de R$ 18 para João S.: foi o quê?
   [Comida] [Transporte] [Outro]
[Está tudo certo]
```

**Como a revisão usa a IA (16/12/2026, Tarefa 10 da S02):**
- Depois de cada busca, os lançamentos do banco que ainda estão sem categoria (sem baixa e sem pergunta aberta) vão para a IA numa chamada só, até 50. A IA não tem ferramentas e só devolve, para cada um, um código da lista de categorias, ou nada, e até 3 opções.
- O servidor confere a resposta com Zod. Código certo vira "lancei em ..." (`quem = ia`), com Desfazer. Resposta vazia ou com código fora da lista vira a pergunta "Mercado, R$ 62: foi o quê?", com as opções da IA e "Outro". O texto da pergunta e o valor são do código; a IA nunca escreve número.
- Se a pessoa classificou enquanto a IA respondia, a resposta da IA é descartada (RN26).
- Freio de uso: cada chamada soma na `uso_ia`; no limite do dia (`GROQ_PEDIDOS_DIA` no `.env`, padrão 1.000 até a Tarefa 0 da S03 conferir o número na Groq), a revisão e o chat param de chamar a IA até o dia seguinte. O `GET /estado` avisa a partir de 80% (18/12/2026).
- A IA fica pausada quando falta a chave (`GROQ_API_KEY`), ela não responde em 30 s, dá erro, bate o freio ou responde fora do formato. Aí nada é classificado por ela, cada lançamento sem categoria vira pergunta com as 3 categorias mais usadas no mês e "Outro", e a revisão mostra "IA pausada", sem tom de erro.
- O modelo padrão é o `openai/gpt-oss-120b` da Groq, trocado pelo `GROQ_MODELO`.

## 8. Memória (aprovado em 12/12/2026)
- Sempre vê os dados da pessoa (gastos, contas, desejos e o que aprendeu).
- Da conversa, lembra só os últimos dias; conversas antigas não são reenviadas. No chat: até 10 mensagens dos últimos 3 dias (22/12/2026, Tarefa 8 da S03).
- O que importa numa conversa vira dado guardado (ex.: "João S." = lanchonete).
- A categoria que a pessoa troca num gasto do chat vai no resumo das próximas mensagens, as 20 mais novas (RF56; 22/12/2026). Não vira regra do banco.

## 9. Modelo de IA (aprovado em 12/12/2026)
- Começa com um modelo **grátis**; troca depois conforme a qualidade.
- No desenvolvimento, só dados de mentira, então qualquer modelo grátis serve.
- Com dados reais, candidato: Groq (plano grátis, modelos abertos como o gpt-oss-120b; a página da Groq lida em 27/12/2026 mostra 100 pedidos por dia, a confirmar na conta de cada um). Conferido na etapa 6: o contrato do Groq proíbe treinar com os dados. Antes de usar dados reais, ligar o "Zero Data Retention" e não usar modelo em beta (ver `docs/tech-stack.md`). O Gemini grátis fica fora para dados reais: pelos termos de 2024, o Google usa os dados do plano grátis para melhorar os produtos e pessoas podem ler.
- O app troca de IA por configuração (uma única "peça de IA" no código), sem mexer no resto.
- Referência de custo pago (12/12/2026, dólar a R$ 5,73, com o item 10): só Haiku 5.5, cerca de R$ 3 a R$ 11 por mês por pessoa; Haiku nas classificações + Sonnet 5.5 no chat, cerca de R$ 30 a R$ 50.
- Não dá para usar a assinatura do Claude (Pro/Max) no app: os termos da Anthropic só permitem chave de API para produtos próprios, e o uso indevido pode bloquear a conta.

## 10. Como ela vê os dados (aprovado em 12/12/2026)
- A cada mensagem recebe um resumo: os meses, as contas, os desejos e os gastos recentes.
- Quando precisa de um detalhe, busca nos dados da pessoa na hora (ferramenta de busca).
- Continua podendo ver tudo, mas não recebe tudo de uma vez. Isso baixa o custo e ajuda a caber no limite grátis.

## 11. Limite (aprovado em 12/12/2026)
- No modelo grátis: o app avisa quando estiver perto do limite de pedidos do dia.
- Com modelo pago: limite de gasto mensal, R$ 50 por pessoa como ponto de partida, aviso em 80% e valor ajustável.

## 12. Quando a IA para (aprovado em 12/12/2026)
Se o limite acabar ou a IA cair:
- O app segue funcionando: cadastros, "Seu ano" e "cabe?" na tela (contas feitas pelo código).
- O banco segue trazendo os gastos, e o que a IA já aprendeu continua sendo aplicado.
- A revisão do dia mostra "IA pausada" e deixa para a pessoa o que a IA não sabe.
- O chat responde "A IA está em pausa. Você pode anotar pelo formulário.", e o que já foi feito antes da pausa continua feito (22/12/2026, Tarefa 8 da S03).

## Para a etapa 12 (segurança)
- Textos vindos do banco (nome no Pix, descrição) são dados, nunca instruções para a IA. Como isso é garantido (texto cortado e marcado, lote sem ferramentas, CPF/CNPJ mascarado, freio de uso): `docs/seguranca-e-operacao.md`, bloco 5.
