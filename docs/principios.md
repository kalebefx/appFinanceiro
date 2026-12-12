# Princípios do produto

Criado em 11/12/2026, a partir de duas pesquisas feitas pela Muse e guardadas em `docs/referencias/`:

- `reclamacoes-apps-financeiros.pdf`: reclamações no Reclame Aqui contra Pierre Finance, Mobills, Organizze e Minhas Economias (período de 01/06 a 30/11/2026).
- `Principios para um app de financas - pesquisa global.pdf`: por que as pessoas abandonam apps de finanças, com estudos de retenção, de psicologia do dinheiro e de apps como YNAB, Monarch, Copilot e Cleo.

Este documento diz **o que vale para o nosso sistema**. Cada princípio indica como já aparece no protótipo e o que falta. Os itens marcados com **[P]** são propostas: só viram decisão quando Kalebe aprovar.

---

## 1. Avaliação das duas pesquisas

**O que elas têm de bom**
- A pesquisa do Reclame Aqui usa títulos e trechos reais, separa os números oficiais das contagens da própria pesquisa e mostra o que *não* foi encontrado (por exemplo, nenhuma reclamação sobre metas e desejos).
- A pesquisa global separa dado de estudo, dado de empresa e estimativa editorial, e tem uma seção chamada "o que não foi possível verificar". Dá para confiar no tom.

**Os limites que precisamos lembrar**
- As contagens por assunto do Reclame Aqui são do que foi lido, não o total. Elas mostram o tipo de problema, não o tamanho exato dele.
- Quem reclama no Reclame Aqui reclama de dinheiro e suporte. Quem desiste por cansaço não escreve nada, só some. A pesquisa global lembra isso: o abandono silencioso é o maior e não aparece em reclamação.
- Boa parte da pesquisa global vem de apps e usuários dos EUA. A psicologia vale aqui; os números de retenção são só uma ordem de grandeza.
- Nenhum estudo prova que chat funciona melhor que painel. **A nossa maior aposta não tem prova.** Vamos ter que medir.

**A frase que resume as duas**
> As pessoas não largam esses apps porque o app organiza mal. Largam porque o app quebra (banco, dados, login), porque dá trabalho, porque faz a pessoa se sentir mal ou porque cobra e some.

---

## 2. A frase do produto

A pesquisa global pede uma frase de uma linha antes da primeira tela. A nossa já existe desde o unslop:

> **Organiza o dinheiro de quem tem pouca margem e responde "isso cabe?" mês a mês.**

O que essa frase ganha com a pesquisa: o diferencial é decidir antes de gastar, não mostrar o que já foi gasto. O estudo com 9.035 pessoas mostrou que só ver o orçamento não mudou o gasto de ninguém. O "isso cabe?" e os desejos colocados nos meses atuam no momento da decisão, e é isso que muda alguma coisa.

---

## 3. Os quatro olhares

### Dev sênior: o que quebra sistemas assim

As reclamações técnicas se repetem em todos os apps, e quase todas são erros de dados que aparecem no nosso projeto também:

1. **Perder dados.** Mobills apagou anos de histórico sem backup, e o Minhas Economias perdeu dados numa troca de versão. No nosso caso o risco é maior, porque cada pessoa tem o próprio servidor (antes, uma cópia local), e um servidor apagado leva tudo. Por isso o backup diário fica fora da Oracle.
2. **Contar duas vezes.** Lançamento duplicado quando o banco sincroniza de novo. Transferência entre contas próprias registrada como gasto e entrada. Compra no cartão contada outra vez quando a fatura é paga.
3. **Banco que falha calado.** A sincronização para e ninguém avisa, e a pessoa descobre semanas depois com o mês todo errado.
4. **Conexão que bagunça o passado.** No Organizze, ao ligar o banco entraram transações antigas por cima dos lançamentos feitos à mão.
5. **Atualização que tira o que funcionava.** O Organizze, ao passar para o plano conectado, deixou de permitir lançar o salário antes de cair. O Minhas Economias passou a exigir banco até para anotar um gasto.
6. **Regra que não vale para o futuro.** No Minhas Economias, "aplicar categoria a lançamentos parecidos" não valia para os próximos.

### Estrategista de IA: onde a IA ajuda e onde atrapalha

- **A IA economiza tempo ou vira trabalho.** A meta é lançar em menos de 10 segundos, sem pergunta quando a frase já basta e com correção em um toque. Cada pergunta extra é custo.
- **O Mobills PRO é o nosso aviso.** É um assistente de IA no WhatsApp, a mesma ideia do nosso. As reclamações não falam da IA em si, mas de ela não funcionar: não puxa as últimas transações e não lança. Promessa de IA que falha é pior que não ter IA.
- **A IA nunca faz a conta.** Isso já está no RNF03 e a pesquisa reforça: erro de cálculo é motivo de reclamação.
- **Admitir que não sabe.** Perguntar "é mercado ou restaurante?" é melhor que errar calado, e a resposta precisa ser lembrada para sempre.
- **Coach, não fiscal.** Nunca começar conversa com cobrança ou sermão e nunca repetir pergunta. Só puxar assunto com algo novo e útil.

### Marqueteiro: o que vira diferencial

- **Planejar o futuro é a lacuna do mercado.** Os próprios usuários do Pierre dizem que ele não planeja receitas e despesas previstas. O Organizze perdeu isso. Os nossos blocos de meses com desejos fazem exatamente isso.
- **Ninguém reclamou de metas ou desejos** em nenhum dos quatro apps. O terreno está livre.
- **Confiança é o que se vende.** Os apps com nota 10 em atendimento foram os que alguém humano respondeu. Se um dia o sistema for aberto para outras pessoas, a promessa simples é: "seus dados são seus, você exporta quando quiser e cancela em dois toques".
- **Não prometer o que não está pronto.** Isso vale principalmente para o Open Finance: o Guiabolso morreu quando a sincronização deixou de funcionar.

### Gente do povo: o que faz a pessoa largar

- **"Virou um segundo emprego."** Se manter o app dá trabalho, a pessoa larga. É o caso dos 40 lançamentos por mês e da faxina de duplicados.
- **Abrir o app dói.** Vermelho, "você estourou" e barra no limite fazem a pessoa parar de olhar, e quanto mais tempo sem olhar, mais medo dá. Isso conversa direto com o que o Kalebe disse: o problema dele é culpa ao comprar para si.
- **Errar um dia não pode zerar nada.** Quem fica uma semana sem lançar precisa voltar fácil, sem bronca e sem precisar arrumar tudo.
- **Notificação demais vira silêncio.** Notificação boa ajuda a decidir algo agora. "Resumo da semana" é ruído.

---

## 4. Princípios que adotamos

Estes conversam com o que já foi decidido e não mudam nada do que o Kalebe aprovou. Eles explicam o porquê.

| # | Princípio | Como já aparece | O que falta |
|---|---|---|---|
| 1 | **Mudar decisões, não só mostrar dados.** Toda função responde "que decisão isso muda?" | "Isso cabe?", desejos nos meses e efeito antes de lançar | Retrospectiva terminar com uma decisão para o próximo mês |
| 2 | **Lançar em menos de 10 segundos** pelo chat, sem pergunta quando a frase basta | Chat, IA que aprende na revisão | Lembrar a forma de pagamento mais usada para perguntar menos |
| 3 | **Planejar o futuro** com entradas previstas, contas futuras e desejos | Blocos de meses, entradas previstas de 1 a 5 | — |
| 4 | **O manual sempre funciona**, com ou sem banco | Formulários de todos os cadastros | Nunca exigir banco para nada |
| 5 | **A IA interpreta, o código calcula** | RNF03 | — |
| 6 | **Desfazer sempre** | RNF05, Desfazer no lançamento | — |
| 7 | **Tom calmo, sem sermão e sem exclamação** | Direção do unslop | Revisar todos os textos de erro e de mês negativo |
| 8 | **Prazer é permitido.** Desejo de Prazer é legítimo e não é falha | Categorias Necessidade, Evolução e Prazer (RF13, fora da V01; nomes novos: Essencial · Crescimento · Bem-estar · Para alguém) | Nunca usar Prazer como alerta |

---

## 5. Propostas [P] para aprovar

*(Nota de 12/12/2026: a exportação do item 1 e os itens 6, 8 e 9 foram aprovados aqui, mas saíram da V01 no enxugamento (seção 9); estão em "Depois da v1" no `docs/requisitos.md`.)*

Estas mexem em coisas já decididas ou acrescentam funções. Ordenadas da mais importante para a menos.

1. **Backup automático e exportação.** *Aprovado e aplicado no protótipo em 11/12/2026.* Backup diário automático dos dados de cada pessoa, com restauração. Exportar tudo em planilha (CSV) a qualquer momento. *Por quê:* perder dados é o erro mais grave de todos os apps, e com cópia local o risco é nosso.
2. **Não contar duas vezes.** *Aprovado e aplicado no protótipo em 11/12/2026.* Transferência entre contas próprias não é gasto nem entrada. Pagamento da fatura não conta de novo as compras do cartão. Lançamento repetido do banco é reconhecido e juntado. *Por quê:* saldo irreal e duplicados aparecem nos quatro apps.
3. **Saúde da conexão com o banco à vista.** *Aprovado e aplicado no protótipo em 11/12/2026.* Mostrar "atualizado com o banco hoje às 07:12" (o protótipo já mostra) e avisar no mesmo dia quando a atualização falhar. Ao ligar o banco, a pessoa escolhe a partir de que data trazer, para não bagunçar o passado.
4. **Revisão diária só quando tem o que conferir.** *Aprovado e aplicado no protótipo em 11/12/2026.* A notificação da revisão chega apenas se houver pagamento novo, pendência ou entrada para confirmar. Em dia sem nada, não chega. *Por quê:* notificação por horário fixo vira ruído e a pessoa silencia. Isso mantém a revisão que o Kalebe pediu e só tira o dia vazio.
5. **Mês negativo sem culpa e com saída.** *Aprovado e aplicado no protótipo em 11/12/2026.* Em vez de só "não cabe" em vermelho, o mês mostra o tamanho do aperto e um caminho em um toque, por exemplo: "Mover a Cadeira para abril?" ou "Adiar 1 parcela?". O vermelho fica só no tracinho da fita, nunca no texto. *Muda o visual aprovado:* hoje Março mostra "− R$ 135" em vermelho.
6. **Um número ao abrir: "hoje dá para gastar R$ X".** *Aprovado e aplicado no protótipo em 11/12/2026.* O dia a dia que sobra dividido pelos dias que faltam no mês. A primeira tela responde só isso, e o resto fica a um toque. *Ajuda a fechar o ponto em aberto do valor do dia a dia.*
7. **O depois do desejo.** *Aprovado e aplicado no protótipo em 11/12/2026.* Quando um desejo é comprado, comemorar e mostrar o efeito: "Saco de pancada comprado. Fevereiro ainda tem R$ 105 livres." Em seguida sugerir o próximo desejo da lista.
8. **Voltar sem bronca.** *Aprovado e aplicado no protótipo em 11/12/2026.* Depois de dias sem lançar, a IA não cobra. Ela oferece: "Quer conferir o que o banco trouxe desde sexta?" e resolve em lote.
9. **Medir se está funcionando.** *Aprovado e aplicado no protótipo em 11/12/2026.* Mesmo com duas pessoas usando: tempo por lançamento, quanto é lançado pelo chat e quanto à mão, quantas vezes a categoria da IA foi corrigida e se os desejos estão sendo comprados no mês planejado.

**Para depois, só se o sistema for aberto a outras pessoas:** cancelar em dois toques dentro do app, avisar antes do fim do teste e de qualquer renovação, mostrar o preço antes de pedir banco, deixar um humano alcançável no suporte (o robô não pode ser um beco sem saída), login e recuperação de senha que funcionam, excluir a conta e os dados (LGPD) com facilidade e mostrar quais bancos conectam antes de cobrar.

---

## 6. O que não vamos fazer

1. Não exigir banco conectado para nada.
2. Não usar vermelho, "você estourou" ou "você falhou" como julgamento.
3. Não fazer a pessoa trabalhar para o sistema (configuração longa, dezenas de categorias, faxina de duplicados).
4. Não notificar por horário fixo sem motivo nem notificar culpa.
5. Não gamificar o saldo nem punir dia sem lançar.
6. Não deixar a IA interrogar, dar sermão ou vender.
7. Não tirar uma função que funciona numa atualização sem migrar os dados e o costume.
8. Não prometer sincronização que não podemos garantir.
9. Não usar truque para prender a atenção. O sistema deve ser bom de abrir e fácil de fechar.

---

## 7. Avaliação do nosso sistema contra os princípios (11/12/2026)

**Onde estamos bem:** "isso cabe?" e desejos nos meses (decidir antes de gastar, a lacuna do Pierre e do Organizze); sem culpa (sem vermelho de julgamento, mês negativo com saída, Prazer permitido, volta sem bronca); confiança nos dados (cópia de segurança, planilha, manual sempre, não contar duas vezes); o depois do desejo; notificação só quando há algo novo.

**Onde ainda caímos nos erros:**

1. **Começar dá trabalho demais.** Para os meses mostrarem algo verdadeiro, era preciso cadastrar quase tudo. A pesquisa pede valor em menos de 5 minutos (P1, N4). *Resolvido no protótipo com o começo mínimo (RF55).*
2. **Computador desligado pode virar falha calada.** Banco ou revisão que param sem aviso é a reclamação número 1. Regra para a escolha da stack: **nunca falhar calado**. Ou uma parte fica na nuvem, ou o sistema mostra ao abrir: "fiquei 3 dias desligado, buscando o que chegou". *(Resolvido em 12/12/2026: servidor na Oracle sempre ligado, aviso ao abrir e UptimeRobot; RNF11.)*
3. **O chat perguntava demais.** "Gastei 30 no mercado" pedia a categoria (P2). *Resolvido no protótipo (RF56).*
4. **Muita coisa na tela.** Cinco telas, seis abas de lançamentos e sete blocos no dashboard. Manter "uma pergunta por tela" como regra ao desenhar as telas de verdade (P3).
5. **"Hoje dá para gastar R$ 3" pode doer.** O número depende do valor do dia a dia, que segue em aberto.
6. **A aposta no chat não tem prova.** Usar as medidas de "Seus dados" para ver se o chat é mesmo o caminho mais usado.

Ponto a favor: quem usa são os dois que constroem, então o risco de abandono é menor. Mesmo assim, os riscos que mais pesam para nós são os itens 1 e 2: virar um segundo emprego e falhar sem avisar.

---

## 8. Pesquisa complementar e o que mais foi aplicado (11/12/2026)

Busca feita pelo Claude para completar as pesquisas da Muse:

- **Autorização do Open Finance que vence calada.** O Banco Central flexibilizou em 2023 o limite de 12 meses e simplificou a renovação, mas ela ainda depende de o cliente confirmar. Um executivo do Bradesco citou **taxa de renovação de só 4%**. Ou seja, a conexão com o banco pode parar sozinha sem ninguém perceber, que é a reclamação número 1. Fontes: [Agência Gov](https://agenciagov.ebc.com.br/noticias/202310/bc-simplifica-renovacao-de-consentimentos-no-open-finance-e-amplia-prazo-de-validade-do-compartilhamento), [Mattos Filho](https://www.mattosfilho.com.br/unico/bcb-renovacao-open-finance/), [Finsiders](https://finsidersbrasil.com.br/opinioes-e-artigos-fintechs/desafio-ou-oportunidadepor-que-a-baixa-taxa-de-renovacao-do-open-finance-nao-e-um-problema-danillo-branco-finansystech/).
- **Categorias demais deixam o lançamento lento.** A recomendação é de no máximo 8. Fonte: [Techload](https://techload.com.br/app-controle-financeiro/). Já temos 7 (hoje 8 no protótipo, dentro do limite do RNF12).
- **Cadastro complexo e excesso de passos** aparecem de novo como causa de abandono, e onboarding bom sozinho não segura ninguém se o valor não aparece. Fontes: [UserGuiding](https://userguiding.com/blog/fintech-onboarding), [Tink](https://tink.com:443/blog/open-banking/keeping-user-retention/), [Amplitude](https://www.amplitude.com/blog/financial-services-product-benchmarks).
- **Medir comportamento financeiro, não aberturas.** Fonte: [AppsFlyer 2026](https://www.appsflyer.com/wp-content/uploads/2026/04/EXT-AppsFlyer-BFSI-Experience-2026-Impulse-Bites.pdf). Já está no "Seus dados".

Estes vêm de blogs e relatórios de empresas, não de estudos independentes. Servem como direção, não como número exato.

**Aplicado no protótipo:**

| Motivo de abandono | De onde vem | O que o protótipo faz agora |
|---|---|---|
| Tela cheia, sem saber para onde olhar | P3 da pesquisa global | Dashboard em camadas: "hoje dá para gastar", próximo desejo e revisão; o resto em "Ver o mês em detalhe" |
| Futuro abstrato perde para o agora | Viés do presente, P4 | Próximo desejo com "faltam 27 dias", também no detalhe de cada desejo |
| Banco para de atualizar sem aviso | Reclame Aqui + busca do Open Finance | Aviso quando a autorização do banco vai vencer, com "Renovar" em um toque |
| Notificação demais | P7 | Preferência de avisos: só quando há algo novo, ou nenhum |
| Tom que humilha (o "roast" da Cleo) | P8, 6.6 | Jeito da IA falar: direto ou mais animado; nenhum zomba |
| IA que erra calada | 6.6, regra 7 | Quando não entende, diz e oferece o formulário |
| Não conseguir sair e apagar os dados | Reclame Aqui (LGPD) | "Apagar todos os meus dados", com confirmação e opção de baixar a planilha antes |

---

## 9. Enxugamento (11/12/2026)

Crítica honesta depois das seções 7 e 8: ao aplicar tudo o que as pesquisas sugeriam, o sistema virou o "app que tenta ser tudo" que a própria pesquisa condena (seção 4.5 do PDF global). A ideia original, ajudar quem tem dificuldade de gastar consigo mesmo a ver o que cabe em cada mês, ficou diluída. Várias funções serviam a um app vendido para milhares de pessoas, não a dois amigos rodando local, e algumas eram promessas que o protótipo só simulava.

Decisão de Kalebe: **a v1 fica só com o núcleo** (meses, chat, revisão e cadastros). O resto foi para "Depois da v1" em `docs/requisitos.md`. As regras técnicas continuam valendo mesmo sem tela: cópia de segurança, não contar duas vezes e nunca falhar calado.

Lição para as próximas rodadas: **cada função nova precisa responder "isso ajuda a saber se cabe?"**. Se não ajuda, vai para depois.
