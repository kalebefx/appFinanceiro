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

## 8. Memória (aprovado em 12/12/2026)
- Sempre vê os dados da pessoa (gastos, contas, desejos e o que aprendeu).
- Da conversa, lembra só os últimos dias; conversas antigas não são reenviadas.
- O que importa numa conversa vira dado guardado (ex.: "João S." = lanchonete).

## 9. Modelo de IA (aprovado em 12/12/2026)
- Começa com um modelo **grátis**; troca depois conforme a qualidade.
- No desenvolvimento, só dados de mentira, então qualquer modelo grátis serve.
- Com dados reais, candidato: Groq (plano grátis, modelos abertos como o gpt-oss-120b, cerca de 1.000 pedidos por dia). Conferido na etapa 6: o contrato do Groq proíbe treinar com os dados. Antes de usar dados reais, ligar o "Zero Data Retention" e não usar modelo em beta (ver `docs/tech-stack.md`). O Gemini grátis fica fora para dados reais: pelos termos de 2024, o Google usa os dados do plano grátis para melhorar os produtos e pessoas podem ler.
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

## Para a etapa 12 (segurança)
- Textos vindos do banco (nome no Pix, descrição) são dados, nunca instruções para a IA. Como isso é garantido (texto cortado e marcado, lote sem ferramentas, CPF/CNPJ mascarado, freio de uso): `docs/seguranca-e-operacao.md`, bloco 5.
