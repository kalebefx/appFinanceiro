# Sistema financeiro com agente de IA

Dec 10, 2026 · @kalebe

Este é o alinhamento de um sistema financeiro em que o banco traz os gastos, a IA organiza e a pessoa confere. Nada foi construído. A forma de construir foi decidida na engenharia (`docs/engenharia.md`); as seções antigas que falam em rodar no computador ficaram como histórico, marcadas.

## Estado atual

**Decidido por Kalebe**

- Uso pessoal na primeira versão: ele e o amigo.
- Gastos puxados do banco; a IA é o centro e o manual é apoio.
- Revisão diária por notificação do próprio sistema.
- Com a versão pronta, o amigo aplica o projeto nas contas dele e depois Kalebe nas suas. *(Substituído em 13/12/2026: Kalebe usa primeiro; ver `docs/cronograma.md`.)*
- Cada pessoa tem o próprio servidor no ar (Oracle Always Free) e o próprio Meu Pluggy, sem vínculo entre os dois (12/12/2026; antes era "cada cópia roda local").
- App no celular (Android) como uso principal; banco já na V01 (12/12/2026).

**Em andamento**

- Engenharia em 16 etapas, uma por vez: ver `docs/engenharia.md`. Etapas 1 a 6 fechadas em 12/12/2026. *(Histórico: as 16 etapas fecharam em 13/12/2026; o estado atual fica em `docs/engenharia.md`.)*

## Como ler este documento

Cada item tem um peso. Confundir proposta com decisão muda o projeto.

| Marca | Significado |
| --- | --- |
| Decidido | Kalebe escolheu |
| **Pedido** | Kalebe disse que quer |
| **Proposta** | O Claude sugeriu na conversa; Kalebe ainda não confirmou |
| **Aberto** | Ninguém decidiu |

Para a IA que for continuar:

- Conversar em português, em linguagem simples, com uma pergunta por vez.
- Não tratar proposta como decisão, nem silenciar sobre um risco que perceber.
- Não escrever código nem criar projeto antes destes passos: escolher a forma de construir, escrever o documento de design, ter esse documento aprovado e fazer o plano. O documento de design pode ficar na pasta docs do projeto.
- Registrar o que mudar neste documento ou, sem acesso a ele, na cópia salva no projeto.
- Os valores em reais dos exemplos são fictícios, e cada esboço usa números próprios.

## Origem e problema

Kalebe quer fazer um projeto extra com um amigo. Depois de uma lista de 100 ideias, escolheu um **sistema financeiro com chatbot de IA**, voltado para **organização**.

A dor, nas palavras do caso dele:

- Na hora de uma compra na internet, no cartão, ele não sabe se vai caber no orçamento do mês que vem.
- Para descobrir, precisa somar de novo todas as dívidas e contas do próximo mês.
- Ao adiar, muitas vezes esquece o que queria comprar.
- Quer saber se dá para comprar no próximo mês ou deixar guardado para o futuro.

## O que Kalebe pediu

**Produto**

- Não só um chatbot: chatbot **e** tela com dashboard.
- Poucas funcionalidades e abas. Dashboard e uma aba de despesas, separadas em **fixas** e **avulsas** (compras, por exemplo).

**Papel da IA (o coração do sistema)**

- Um agente que funciona como alguém trabalhando para a pessoa dentro do sistema.
- Puxar automaticamente do banco tudo o que a pessoa gasta e já lançar. Essa ideia surgiu de uma conversa com um amigo.
- Adicionar informações pela IA, só falando, é o uso mais normal. O cadastro manual existe, mas é **secundário**.
- Perguntar sobre o que não entendeu. Exemplo: uma comida que aparece no extrato com o nome de uma pessoa, e não de um mercado.
- Fazer a revisão em um horário que a pessoa escolhe, por notificação ou pelo próprio chatbot.
- Reconhecer contas repetidas e dar o check sozinho. Exemplo: R$ 250 de transporte da faculdade, sempre para a mesma conta.
- Entregar um texto bem curto por dia com o que fez, para a pessoa conferir.

**Experiência**

- Dinâmica, prática, intuitiva e "viciante" de mexer.
- Fácil de alimentar à mão e de corrigir quando a IA errar.
- Dashboard com informações detalhadas, sem informação desnecessária. É onde ele quer investir.

## Como o agente funciona

O fluxo central é: o banco traz os gastos, a IA organiza e a pessoa só confere.

```
Resumo de hoje
✔ Transporte R$ 250: marquei como pago
✔ Mercado R$ 62: lancei em Alimentação
? Pix de R$ 18 para João S.: foi o quê?
   [Comida] [Transporte] [Outro]

[Está certo]   [Corrigir]
```

**O que o agente faz por conversa (Proposta)**

- **Registrar:** "gastei 40 no lanche", "comprei um fone em 3x no cartão".
- **Alterar:** "a internet subiu para 120", "apaga o último gasto".
- **Consultar:** "quanto sobra em janeiro?"
- **Simular:** "e se eu parcelar o monitor em 6x?"
- **Planejar:** "guarda esse tênis e me diz quando cabe".

```
Você:   quero um fone de R$ 300 em 3x
Agente: Cabe. São R$ 100 por mês. A sobra vai de R$ 420 para R$ 320.

Você:   e um monitor de R$ 900 à vista?
Agente: Mês que vem não cabe (faltam R$ 480). Pela previsão, cabe em março.
        Guardo na sua lista de desejos?
```

**Regras de comportamento (Proposta)**

- O agente registra, mostra no resumo do dia e permite desfazer, sem pedir confirmação para tudo.
- Ele aprende com as respostas: se João S. é a lanchonete, sugere isso na próxima vez.
- Quando falta um dado, como o cartão usado, pergunta em vez de chutar.
- O código faz as contas; a IA interpreta, classifica e conversa.
- Chat e telas usam as mesmas regras no backend.
- O agente organiza e simula. Não paga contas nem movimenta dinheiro.
- Conversa por texto primeiro; áudio depois.

## Telas e dashboard

O dashboard mostra primeiro quanto dá para gastar, o que está pendente e o que vai vencer. O desenho abaixo é **Proposta**; Kalebe ainda não comentou.

```
┌ PODE GASTAR ESTE MÊS: R$ 70 ────────────────┐
│ Entrou 2.000 | Saiu 1.240 | Falta pagar 440 │
│ (reservado: dia a dia e folga)              │
├ PENDÊNCIAS ─────────────────────────────────┤
│ 2 gastos que a IA não entendeu   [Revisar]  │
├ PRÓXIMOS DIAS ──────────┬ PARA ONDE FOI ────┤
│ Internet, vence dia 15  │ Comida       38%  │
│ Cartão, vence dia 20    │ Transporte   25%  │
├ PRÓXIMOS 6 MESES ───────┴───────────────────┤
│ gráfico: sobra prevista e parcelas          │
├ DESEJOS ────────────────────────────────────┤
│ Fone: cabe em janeiro | Monitor: em março   │
└─────────────────────────────────────────────┘
              Botão: Falar com o agente
```

- **Abas:** Dashboard e Despesas (**Pedido**); Desejos (**Proposta**).
- **Sempre à vista:** quanto pode gastar, pendências e vencimentos.
- **Com um clique:** gastos de cada categoria, parcelas e histórico.
- **Aviso de dado velho:** mostrar "atualizado em tal dia".

## Dados que o sistema pode guardar

A lista é **Proposta**, feita a pedido de Kalebe, que quis muitas ideias.

- **Entradas:** salário, freelas, extras e dia de cada recebimento.
- **Despesas fixas:** aluguel, internet, assinaturas, faculdade, transporte e vencimentos.
- **Avulsas:** valor, categoria, loja, data e forma de pagamento.
- **Cartões:** limite, fechamento, vencimento e parcelas futuras.
- **Dívidas:** credor, valor, parcelas restantes e juros.
- **Desejos:** item, preço, link, prioridade e mês em que cabe.
- **Metas:** valor mínimo para sobrar e reserva.

## Formas de alimentar

| Forma | Situação |
| --- | --- |
| Puxar do banco por Open Finance (Meu Pluggy) | Decidido: cada um usa o próprio Meu Pluggy |
| Frase no chat | Pedido |
| Formulário e correção na tela | Pedido, como apoio |
| Check automático de contas recorrentes | Pedido |
| Áudio no chat | Proposta: depois |
| Importar OFX ou CSV | Proposta: alternativa se o sistema for aberto ao público |
| Foto de cupom lida pela IA | Proposta: depois |
| Botões de gasto rápido | Ideia |
| Fatura em PDF | Ideia |
| Print de compra ou carrinho | Ideia |
| QR Code da nota fiscal | Ideia |
| Código do boleto (valor e vencimento) | Ideia |
| E-mails de cobrança e compra | Ideia |
| Notificações do banco (exigiria app Android) | Ideia |
| Link do produto para preencher nome e preço | Ideia |
| Bot no Telegram | Não será o canal da revisão |
| WhatsApp | Proposto deixar fora da primeira versão |

## Regras de cálculo e cuidados

O sistema só deve dizer "cabe" depois de descontar também os gastos do dia a dia e uma folga. Tudo nesta seção é **Proposta**.

```
Entradas                  2.000
Fixas e parcelas        - 1.580
Dia a dia (reservado)   -   250
Folga mínima            -   100
Pode gastar                  70
```

- **Dia a dia:** no começo a pessoa informa o valor, porque não há histórico para tirar média.
- **Cartão:** guardar dia de fechamento e de vencimento, para saber em que mês a compra pesa.
- **Pagamento da fatura:** não contar de novo, pois as compras já contaram.
- **Transferência entre contas próprias:** não é gasto nem renda.
- **Estorno ou devolução de um amigo:** reduz o gasto real.
- **Duplicados:** se o mesmo gasto veio do chat e do banco, perguntar "juntar?". *(Substituído: a IA junta sozinha e mostra Desfazer; RF43 e `docs/agente.md`.)*
- **Privacidade:** cada cópia guarda só os dados do dono; credenciais ficam fora do código e do GitHub; enviar à IA apenas o necessário; não guardar número de cartão.
- **Custo:** definir um limite de gasto com a API da IA.

## Restrições pesquisadas

A conexão automática é grátis apenas para uso pessoal. Pesquisa de 10/12/2026: só a página do Meu Pluggy foi aberta; o resto veio de resultados de busca e deve ser conferido.

**Meu Pluggy** ([página oficial](https://www.pluggy.ai/meu-pluggy))

- Grátis para uso pessoal, com saldos, extratos, cartões e investimentos pela API.
- Até 5 conexões ativas, todas de contas do mesmo titular.
- Atualiza as conexões a cada 24 horas; uma compra pode não aparecer na hora.
- Atender terceiros ou uso comercial exige plano pago.
- **Decidido:** com a primeira versão pronta, o amigo aplica o projeto nas contas dele e depois Kalebe nas suas. Cada cópia roda local, com Meu Pluggy, credenciais e dados próprios, sem vínculo entre os dois. *(Substituído em 12/12/2026: cada pessoa tem o próprio servidor na Oracle. A ordem foi trocada em 13/12/2026: Kalebe usa primeiro, ver `docs/cronograma.md`.)*

**Outras fontes**

- O Nubank envia o extrato da conta por e-mail em PDF, OFX ou CSV ([Tecnoblog](https://tecnoblog.net/responde/como-tirar-o-extrato-da-conta-nubank-no-aplicativo/)).
- A exportação da fatura do cartão aparece ligada à fatura fechada, e o caminho varia entre site e app ([resposta do Nubank no Reclame Aqui](https://www.reclameaqui.com.br/nubank/extrato-cartao-de-credito_O4XU7vF8cQfq1PNF/)).
- Goiás tem consulta pública da nota por QR Code ([SEFAZ-GO](https://goias.gov.br/economia/sefaz-disponibiliza-consulta-da-nota-fiscal-eletronica-do-consumidor-por-qr-code/)); não foi encontrada API oficial para puxar os itens.
- A API de bots do Telegram não cobra por mensagem ([blog Tessera](https://tesseraai.cloud/blog/ia-en-whatsapp/)).
- O WhatsApp restringe assistentes de IA genéricos ([blog Omago](https://www.omago.ai/blog/best-whatsapp-ai-chatbots-small-business)) e cobra respostas acima de 1.000 por mês ([blog eesel](https://www.eesel.ai/blog/whatsapp-business-api-pricing)).

**Para programar a conexão:** o [guia de acesso via API do Meu Pluggy](https://meu.pluggy.ai/api-guide) usa Client ID e Client Secret para gerar uma chave e consultar contas e transações.

## Custos estimados

*(Histórico de 10/12/2026, quando o sistema rodaria no computador. Custos atuais: servidor grátis na Oracle e IA grátis no começo; ver `docs/tech-stack.md` e `docs/agente.md`.)*

Rodando local, o custo previsto é só o da IA, cerca de R$ 2 por mês para cada um.

| Item | Por mês |
| --- | --- |
| Meu Pluggy, uso pessoal | R$ 0 |
| Servidor, rodando local | R$ 0 |
| IA, estimada com Claude Haiku 5.5 (modelo não decidido) | cerca de R$ 2 por pessoa |
| Servidor em São Paulo, só se for para a internet | R$ 29,99 ([KORE](https://korevps.com.br/)) a R$ 55 ([Nice Hosting](https://nicehosting.com.br/vps)) |
| Domínio .com.br, opcional | [R$ 40 por ano](https://www.homehost.com.br/blog/registro-de-dominios/quanto-custa-um-dominio) |

A estimativa da IA supõe 20 chamadas por pessoa ao dia, com cerca de 3 mil tokens de entrada e 500 de saída. Usa o [preço do Haiku 5.5](https://www.anthropic.com/claude/haiku) de US$ 0,10 e US$ 0,50 por milhão de tokens e dólar a R$ 5,73, sem impostos. Abrir para outras pessoas exigiria plano pago da Pluggy, [anunciado a partir de R$ 2.500 por mês](https://www.pluggy.ai/en/erp).

## Formas de construir

*(Histórico: substituído pela stack da etapa 6, em `docs/tech-stack.md`.)*

Kalebe ainda não confirmou a forma de construir. A recomendação é a **A**, organizada para poder ir à AWS depois. Como cada cópia roda local, a B, que é na nuvem, deixa de encaixar. Contexto: Kalebe busca carreira em backend Java e estuda AWS.

| Opção | Como é | A favor | Contra |
| --- | --- | --- | --- |
| **A. Um sistema em Java** | Spring Boot, PostgreSQL e React; tarefa diária busca os gastos; regras resolvem o conhecido e a IA cuida das dúvidas e do chat | Mais simples para dois; treina backend Java | Rodando local, só funciona com o computador ligado |
| **B. AWS sem servidor** | Funções sob demanda, agendamento e banco gerenciados | Pratica AWS | Mais peças para aprender; vigiar custo |
| **C. Automação com IA (ex.: n8n)** | A ferramenta liga banco, IA e mensagens; a dupla faz o dashboard | Protótipo mais rápido | Menos código próprio, controle e portfólio |

Em todas, as contas são feitas por código.

**Rodando local (Proposta):** ao ligar o computador, o sistema busca o que chegou e mostra a revisão. Com ele desligado não há aviso; o aviso no celular fica para depois.

**Ordem proposta**

1. Puxar os gastos do banco.
2. IA classificar e perguntar as dúvidas.
3. Dashboard.
4. Chat e desejos.

## Escopo (Proposta)

*(Histórico: o escopo da V01 está em `docs/requisitos.md`.)*

- **Primeira versão:** uso pessoal de Kalebe e do amigo (decidido). Conteúdo proposto: gastos automáticos, revisão diária, check de recorrentes, dashboard, chat, desejos e correção manual.
- **Depois:** alerta de gasto fora do normal, assinaturas esquecidas ou mais caras, fechamento do mês em linguagem simples, metas, áudio, foto de cupom e aviso no celular.
- **Fora por enquanto:** investimentos, pagamentos, WhatsApp e gráficos que não ajudam a decidir.
- **Sucesso:** após um mês, responder "posso comprar isso?" sem fazer conta, gastando poucos minutos por dia na revisão.
- **Dupla:** cada um pega um pouco de backend e de tela.
- **Separado do Sistema de Autoevolução** de Kalebe, que também prevê finanças, porque este é em dupla e a IA é central.

## Decisões em aberto

*(Histórico: todas resolvidas na engenharia em 12/12/2026.)*

A principal é confirmar a forma de construir.

| Pergunta | Sugestão do Claude |
| --- | --- |
| Construir da forma A, B ou C? | A, rodando local |
| Aviso só no computador serve na primeira versão? | Sim; celular depois |
| Como definir o valor do dia a dia? | A pessoa informa; média depois |
| O desenho do dashboard está bom? O que falta ou sobra? | Usar o desenho deste documento como ponto de partida |

## Próximo passo

*(Histórico: o próximo passo está em `docs/engenharia.md`.)*

1. Responder às perguntas acima, uma por vez, começando pela forma de construir.
2. Escrever o documento de design: intenção, objetivos, o que não fazer, restrições, opções consideradas e decisões.
3. Aprovar o documento.
4. Fazer o plano de implementação e só então programar.

## Ideias substituídas

Estas propostas apareceram no meio da conversa e **não valem mais**.

| Antes | Vale agora |
| --- | --- |
| Primeira versão com formulário e importação de arquivo, sem Open Finance | O automático do banco é o centro; manual é apoio |
| Agente só responde quando chamado | Ele procura a pessoa na revisão do dia |
| Pedir confirmação antes de gravar, alterar ou apagar | Registrar, mostrar no resumo e permitir desfazer |
| Revisão pelo Telegram | Notificação do próprio sistema |
| Um servidor para os dois, com login de cada um; depois, cópias locais separadas | Um servidor na Oracle para cada pessoa (12/12/2026) |

## Pontos novos, ainda não discutidos

*(Resolvidos em 12/12/2026: o teste do Meu Pluggy foi a etapa 4; o parcelado virou RF23; apagar pelo chat com confirmação virou RNF05; o mês em destaque ficou na linha do topo do Chat e no "Seu ano".)*

Estes surgiram ao consolidar o documento. São sugestões do Claude ainda sem resposta de Kalebe.

- **Testar os dados antes de construir:** conectar uma conta no Meu Pluggy e ver se compras de fatura aberta, parcelas e nomes no Pix chegam como o projeto precisa.
- **Parcelado:** conferir se a parcela cabe em todos os meses, não só no próximo.
- **Mês em destaque:** o desenho mostra "este mês", mas a dor é o mês que vem. Talvez mostrar os dois.
- **Apagar pelo chat:** vale pedir confirmação só nesse caso, mesmo com a opção de desfazer.

## Atualizações de 10/12/2026 (sessão no projeto)

**Decidido por Kalebe**

- O sistema roda no navegador e serve tanto para PC quanto para celular.
- A pessoa cadastra o que já sabe (parcelas de tal mês até tal mês, contas fixas, contas do mês que vem). A IA não tenta adivinhar esses compromissos.
- A IA monitora o que chega do banco. Quando um pagamento bate com algo que a pessoa já cadastrou (ex.: uma despesa fixa), ela dá baixa sozinha.

**Conflito a resolver:** "cada cópia roda local" e "usar no celular" não combinam sozinhos. Ver decisão de acesso pelo celular.
- No dia a dia, o uso principal é conversar com a IA: a pessoa conta o que gastou ou o que tem para pagar, e a IA lança no sistema. O cadastro pela tela continua como opção.
- Próximo assunto: definir funcionalidades e requisitos da primeira versão.

**Dados da primeira versão (aprovado por Kalebe)**

- Entradas, marcadas como fixas ou incertas (freela não entra como garantido no "cabe?").
- Despesas fixas, com o nome que aparece no extrato e valor estimado quando varia (luz, água).
- Avulsas, com origem (chat, banco, tela) e se já foi conferida.
- Cartões: apelido, fechamento, vencimento; limite opcional. Parcelas ligadas à compra.
- Contas a pagar únicas no futuro (IPVA, matrícula).
- Contas bancárias próprias (transferência entre elas não é gasto).
- Categorias editáveis.
- O que a IA aprendeu (ex.: "João S." = lanchonete).
- Desejos. Metas não serão uma área separada: o desejo já cumpre esse papel.
- Fora: orçamento por categoria.
- **Aberto:** valor reservado para o dia a dia (ainda vamos trabalhar nele). Dívidas com juros (pergunta não respondida).

**Novo objetivo (Kalebe):** além do controle, o sistema deve lidar com o lado emocional do gasto. Ex.: Kalebe tem dificuldade de comprar coisas para si; quer ter noção do que comprou e do que aquilo agrega (evolução x distração).

**Protótipo (10/12/2026):** Kalebe aprovou o fluxo do protótipo descartável em `prototipo/index.html`: blocos de meses com desejos (verde/amarelo/vermelho), dashboard, despesas e chat. Os requisitos serão escritos a partir dele.
- **Retrospectiva do mês entra na primeira versão** (Kalebe: "quero muito").
- **Revisão diária pelo chat:** chega uma notificação no celular; ao tocar, abre o navegador direto no chat, com a revisão já ali e botões de resposta rápida (como os botões de escolha do Claude). Substitui a ideia de revisão numa tela separada.
- **Consequência técnica (a decidir na escolha da stack):** notificação no celular pelo navegador exige o sistema acessível do celular por HTTPS (ex.: PC com acesso privado tipo Tailscale, ou servidor). No iPhone, o site precisa ser adicionado à tela inicial para receber notificações.
- **Fora da versão 1 (por enquanto):** aviso antecipado de mês vermelho, juntar ou parcelar, permissão para comprar, galeria de conquistas, sequência de revisões, "e se...", aviso de queda de preço.
- **Sequência combinada:** protótipos primeiro, Kalebe edita e ajusta, depois os requisitos saem do protótipo aprovado.
- **Sensação dos protótipos (pedido de Kalebe, 11/12/2026):** mesma essência do Orion: resposta imediata, toasts, partículas ao concluir, números que contam, movimento com mola, dock com pílula deslizante que amplia no hover, arrastar e soltar, atalhos de teclado, estado salvo no navegador, estados vazios e de erro, tema escuro, celular. A identidade visual é própria deste projeto (azul de confiança + verde de sobra, sugestão da skill ui-ux-pro-max).

**Visual e lançamento rápido (11/12/2026)**

- Kalebe aprovou a direção do unslop: produto "organiza o dinheiro de quem tem pouca margem e responde 'isso cabe?' mês a mês"; caráter calmo, honesto, um pouco gentil; mundo do caderninho de contas e do envelope guardado; assinatura "fita da sobra" (reservado · desejos · livre).
- Cor 60-30-10: 60% fundo neutro (#F5F7FA), 30% cards brancos e tinta escura (#111827), 10% azul cobalto (#2B4FB8). Verde, âmbar e vermelho só como sinal (cabe, apertado, não cabe).
- Movimento: meio-termo aprovado. Fica: números que contam, partículas ao concluir, avisos com Desfazer, arrastar e soltar, pílula que desliza. Sai: mola com quique e ícones do dock que crescem.
- Referência analisada: vídeo do app Trilha.ia (`Nova pasta/`). Aproveitado: lançar em poucos segundos, tela "Registrado", pendência que explica o porquê, fatura estimada com barra. Não copiado: a estátua, a pizza, as dez cores de categoria.
- **Proposta:** abrir direto no lançamento a partir da tela inicial do celular (Android: toque longo no ícone do site instalado; iPhone: toque duplo nas costas via app Atalhos abrindo `/lancar`).

**Pesquisas da Muse (11/12/2026)**

- Duas pesquisas guardadas em `docs/referencias/`: reclamações no Reclame Aqui (Pierre, Mobills, Organizze, Minhas Economias) e por que as pessoas abandonam apps de finanças.
- Análise e princípios em `docs/principios.md`. As mudanças propostas viraram RF39–RF50 e RNF07–RNF10 em `docs/requisitos.md`, todas como **[P]**, esperando aprovação.
- Kalebe aprovou e o protótipo já mostra: revisão diária só quando há algo para conferir (RF46) e mês negativo com saída e sem vermelho (RF47). A saída nova "guardar a sobra de um mês anterior" segue a ideia do envelope guardado.
- Kalebe decidiu tirar o lançamento rápido inteiro (inspirado no Trilha.ia): sem botão +, sem botão Lançar, sem teclado numérico, sem tela "Registrado" e sem atalho da tela inicial. Lançar fica pelo chat e pelos formulários. Os requisitos RF32–RF38 saíram.
- Kalebe pediu para aplicar o restante de `docs/principios.md`. O protótipo agora tem: "Hoje dá para gastar" no topo do dashboard; aviso de banco que não atualizou, com Reconectar; revisão que junta repetidos e não conta transferência entre contas próprias nem pagamento de fatura; painel "Seus dados" (no K do topo) com cópia de segurança, planilha CSV, bancos conectados e medidas; tela depois de comprar um desejo com o próximo da lista; volta sem bronca no chat; retrospectiva terminando com uma decisão. RNF09 (atualização sem tirar função) segue como regra para o desenvolvimento.

**Respostas de Kalebe (11/12/2026)**

- **O computador não fica sempre ligado.** Consequência: se o sistema rodar só no computador, a revisão e a notificação só acontecem quando ele estiver ligado. Para a revisão chegar no celular a qualquer hora, alguma parte precisa ficar num servidor sempre ligado (nuvem). Isso entra na escolha da stack.
- **Dívidas com juros que mudam todo mês: sim, opcional** (RF51).
- **Valores a receber: sim**, junto com o que a pessoa deve (RF52–RF54).
- Avaliação do sistema contra os princípios registrada em `docs/principios.md` (seção 7). Kalebe aprovou e o protótipo já mostra: começo mínimo em 3 passos ("Começar do zero", na faixa do topo) e chat que lança sem perguntar quando a frase basta (RF55, RF56). Regra nova para a stack: nunca falhar calado (RNF11).
- Kalebe pediu para aplicar no sistema os motivos de abandono das pesquisas da Muse e de uma busca complementar do Claude. Aplicado no protótipo e registrado em `docs/principios.md` (seção 8) e RF57–RF62, RNF12.
- **Enxugamento (11/12/2026):** Kalebe não estava gostando do excesso de funções e pediu uma crítica sincera. Decisão dele: a v1 fica só com meses, chat, revisão e cadastros (agora com "A receber"). Dashboard, retrospectiva, "Seus dados", preferências, medidas, começo mínimo e volta sem bronca foram para "Depois da v1". Detalhes em `docs/principios.md` (seção 9).
- **Novo formato das telas (11/12/2026):** Kalebe não gostou do formato de Metas e Lançamentos e pediu algo mais intuitivo e moderno. Ele resumiu o produto assim: o centro é a IA no chat, que vai lançando, e as estatísticas aparecem nas telas. Metas virou "Seu ano": um gráfico de barras com o livre de cada mês (barra para baixo quando falta), o mês escolhido em destaque com desejos e saída, e o "Novo desejo" ao lado. Dá para arrastar um desejo até uma barra. Lançamentos virou um resumo de janeiro (entra, contas, dia a dia e te devem) mais uma lista única com filtros, busca e um botão "+ Novo".
- **App ou site (12/12/2026):** Kalebe perguntou se um app de celular daria menos erro. Resposta: o que evita erro é ter um servidor na nuvem; app ou PWA muda só a tela. Opções e custos explicados; ele ainda está em dúvida. Ficou em "Em aberto" nos requisitos. *(Decidido na etapa 6: PWA.)*

**Etapa 1 da engenharia: escopo da V01 (12/12/2026)**

- Novo jeito de trabalhar: roteiro de 16 etapas em `docs/engenharia.md` (método da skill superpowers + documentação no formato do Orion). Uma etapa por vez, cada uma fechada pelo "ok" de Kalebe. O código, quando chegar a hora, será feito com o Opus.
- **Decidido:** o banco (Meu Pluggy) entra na V01.
- **Decidido, substitui "cada cópia roda local":** o sistema fica no ar num servidor grátis da Oracle (Always Free), um para cada pessoa, com o próprio Meu Pluggy, login e HTTPS. Motivo: o computador não fica sempre ligado. Pesquisa de 12/12/2026: a Oracle cortou o plano grátis para 2 núcleos e 12 GB e há relatos de máquinas desligadas, então o backup fora da Oracle é obrigatório. O Railway (usado no Orion) não tem mais plano grátis sempre ligado (US$ 5 por mês); o Render dorme depois de 15 minutos parado.
- **Decidido:** uso principal como app no celular, Android. No desenvolvimento, pelo navegador. O PC também funciona.
- Com o servidor no ar, a revisão com notificação no celular (RF27) fica na V01.
- **Proposta de Kalebe para a etapa 6 (stack):** usar Go no backend desta vez. Será comparado com outras opções, levando em conta o que o amigo sabe. *(Decidido na etapa 6: TypeScript; Go ficou em segundo.)*
- A Opção A (Java, rodando local) deixa de valer como recomendação; a stack será escolhida do zero na etapa 6.

**Etapa 5 da engenharia: protótipo (12/12/2026)**

- Referência analisada: vídeo do app Pierre (pasta local fora do Git). O que foi aproveitado e o que ficou de fora está em `docs/referencias/analise-pierre.md`.
- **Decidido:** barra de baixo com 4 abas: Chat · Seu ano · Lançamentos · Mais. No PC, a mesma barra fica na lateral esquerda.
- **Decidido:** o app abre no Chat, com uma linha no topo: "Janeiro: sobram R$ 320 · ver o ano".
- **Decidido:** telas novas antes do app: Entrar, Ligar o banco (escolhendo desde quando trazer) e Começo (a IA sugere salário, dia a dia e contas fixas para a pessoa conferir).
- **Decidido:** um protótipo só para celular e PC (`prototipo/index.html`), com só o que a V01 precisa. Conferido contra `docs/requisitos.md`; o que só existe fora da tela (notificação, aviso mensal do dia a dia, servidor) fica para o app de verdade.
- **Decidido:** cor em 60/30/10, com claro e escuro. Paleta escolhida, para começar: **A · Caderno**. Substitui a cor de 11/12/2026 acima.
  - Claro: 60% fundo #F5F7FB · 30% cards, menus e barras #E3E9F4 · 10% botões, links e seleção #2B4FB8.
  - Escuro: 60% #0D1119 · 30% #19212F · 10% #8AA4F5.
  - Texto e sinais (cabe, apertado, falta) ficam fora da conta. As outras opções eram B · Envelope (papel, verde-água, petróleo) e C · Argila (creme, bege, terracota).
- **Decidido:** sem cores em degradê, nem no celular nem no PC. Tudo em cor lisa; o "carregando" pisca devagar.
- **Decidido:** Chat minimalista: sem saudação, sem card no topo, revisão como lista simples, mensagens da pessoa na cor das superfícies; a cor de destaque fica só no botão de enviar e na resposta principal.

**Etapa 6 da engenharia: stack (12/12/2026)**

- Triagem contra a documentação do Orion (GitHub): o roteiro ganhou o documento de entrada (etapa 15), a coleção do Postman (etapa 10) e o caderno de aprendizados (etapa 13). O `tech-stack.md` passou a seguir o formato do Orion.
- Decidido: TypeScript na tela e no servidor; ferramentas da squad (Trello, draw.io + Mermaid, Discord, Bitwarden); React + Vite como PWA; Node + Hono, SQLite + Drizzle, AI SDK + Groq, Web Push; Oracle ARM com Caddy, GitHub Actions, backup no Google Drive e UptimeRobot. Detalhes e alternativas em `docs/tech-stack.md`. Fechada com o "ok" de Kalebe e do amigo.

**Revisão antes do design doc (12/12/2026)**

- Revisão das etapas 1 a 6 com um leitor de fora (skill superpowers): 9 pontos em aberto e 11 textos desatualizados.
- Kalebe pediu que o Claude decidisse e só resumisse. Decisões em `docs/requisitos.md`, seção "Revisão antes do design doc": "Seu ano" com os próximos 12 meses; a IA não roda código na V01; tela "Seu começo" (RF64); várias conexões de banco (RF65); horário da revisão (RF66); cartão tratado pela documentação da Pluggy; conferir a Pluggy em 27/12/2026.

**Etapas 9, 10 e 11 aprovadas (12/12/2026)**

- Kalebe aprovou de uma vez o modelo de dados (27 tabelas), a API (57 rotas, 10 ferramentas da IA e a coleção do Postman) e os três diagramas de fluxo. Os pontos que estavam em aberto ficam como escritos nos documentos.
- Primeira senha criada por comando no servidor, na instalação; sessão de 90 dias, renovada a cada uso; chat em fluxo (SSE), com "IA pausada" como aviso dentro do chat.
- Continua como tarefa: conferir o endereço de renovação da autorização no Meu Pluggy (RF59).

**Cronograma (13/12/2026)**

- **Decidido:** meta da V01 em **31/12/2026**, pedido de Kalebe. Três sprints (S01 14–20/12, S02 21–27/12, S03 28–31/12), só com o Essencial; o Importante e o "Se der tempo" ficam para janeiro. Detalhe em `docs/cronograma.md`. Falta o "ok" do amigo.
- **Decidido, substitui a ordem "o amigo aplica primeiro, depois Kalebe":** Kalebe usa desde que o banco funcionar e recebe cada versão primeiro; o amigo recebe pela tag da Review. Em 31/12, os dois estão usando.

**Decisões do QA da S01 (14/12/2026, pedido do amigo)**

O QA da S01 (PR #21) deixou 10 pontos para a dupla. O amigo decidiu: "Sem teto de valor. O resto pode consertar." O conserto entrou pelo PR #24; Kalebe aprovou tudo em 15/12/2026, na revisão do PR #24.

- **Decidido:** sem teto de produto no valor. Fica só o limite técnico de R$ 90 bilhões, onde a conta do mês continua exata; se ainda assim a soma passar do inteiro exato, o `core` dá erro em vez de número errado. Folga até 100% e corpo até 100 KB continuam como proposta.
- **Decidido:** gasto ou entrada anotados com data futura contam no mês deles. O dia a dia de um mês que ainda não chegou vale o gasto anotado + o reservado (RN04, faltam todos os dias).
- **Decidido:** data de lançamento ou de baixa até 10 anos antes ou depois de hoje; texto sem caractere de controle; `Chave-Comando` até 128 caracteres; a mesma chave com outro corpo ou noutro item dá `CONFLITO`.
- **Decidido:** o bloqueio do login conta por aparelho. Quem erra senha de fora fecha só o login de aparelho novo; o celular onde o dono já entrou continua entrando.
- **Decidido:** o "voltar" do Android fecha a folha Novo; a conta fixa vencida e não paga ganha o selo âmbar "venceu"; o "Tentar de novo" da tela de erro não apaga mais o que está guardado; o `PATCH` com `sentido` diz que o sentido não muda.

## Decisões do QA da S02 (16/12/2026)

O QA da S02 tentou quebrar a busca no banco, a revisão e as telas. Decisões tomadas para seguir, com o motivo:

- **Decidido (líder técnico):** "Está tudo certo" aparece sempre que houver lançamento do banco ainda não conferido, mesmo num dia sem nada novo. Sem isso, o que sobrou de ontem não tinha como ser conferido.
- **Decidido (líder técnico):** o erro da última busca aparece uma vez só na tela Banco, junto do "Atualizar agora". A busca é uma para todos os bancos; repetir o erro em cada conexão confundia.
- **Decidido (o mais simples):** o estorno no cartão volta na fatura em que o banco o lança, como a compra (RN08), e reduz o que sai naquele mês, como pede "estorno reduz o gasto real".

## Decisões do plano da S03 (16/12/2026)

O amigo aprovou as 8 decisões do plano da S03 (`docs/superpowers/plans/2026-12-16-s03-chat-e-seu-ano.md`, com o motivo de cada uma). Kalebe aprovou em 18/12/2026, ao mandar começar o backend. As que mudam o produto:

- **O Guardado fica para janeiro.** O "cabe?" da V01 responde só com a sobra do mês.
- **Apagar pelo chat é sempre o toque da pessoa,** pela rota de excluir que já existe. A IA não tem ferramenta que apaga.
- **Desejo num mês que passou sem compra sai da conta,** e a tela pede outro mês.
- **A parcela de dívida é marcada como paga à mão.** O banco não dá baixa nela sozinho na V01.
- **Restaurar a cópia pelo app fica para janeiro.** Na V01, é pelo guia do `infra/LEIA-ME.md`.

## Decisões de Kalebe na S03 (22/12/2026)

- **O login é com Google (Gmail), sem senha.** O servidor aceita só o e-mail do dono. Muda o login dos dois: **falta avisar o amigo.** Detalhes em `docs/api.md`, bloco 2. A senha saiu do código no mesmo dia; as decisões de 12/12 e 14/12 sobre senha e bloqueio, acima, ficam só como histórico.
- **O front fica o mais para o fim possível.** O backend da S03 vem primeiro; as telas (tarefas 6, 9 e a troca da Entrar) vêm depois.
- **O visual do app é a versão 4.2** do protótipo (`prototipo/marca/versoes/v42-painel.html`). A paleta, o logo e o nome continuam abertos.

Decisões tomadas para seguir com as telas (22/12/2026), fáceis de trocar. **Falta o "sim" da dupla:**

- **O desejo tem três selos:** "cabe", "apertado" e "não cabe". O "apertado" avisa sem proibir, igual ao cartão do "cabe?".
- **Um desejo que não cabe pode ser guardado.** O app diz que não cabe; quem decide é a pessoa.
- **Carnê e boleto parcelados** entram como dívida na V01. A compra parcelada sem cartão fica para janeiro.
- **O selo "venceu"** deixou de ser âmbar (era assim desde 14/12): âmbar é só o mês apertado.
- **"De onde vem" e "Outro mês", no Chat,** abrem a conta do mês numa folha, sem tirar a pessoa da conversa.

Decisões tomadas ao consertar o QA (22/12/2026), também fáceis de trocar. **Falta o "sim" da dupla:**

- **O chat só grava um valor que a pessoa escreveu.** Se a IA trouxer outro, ele vira pergunta com o valor à vista. No máximo 5 mudanças por mensagem.
- **O chat abre na última mensagem.** Se há algo para conferir ou um aviso, ao abrir o app isso vem antes.
- **Dívida ou compra com parcela paga não muda de valor nem de mês.** O caminho é excluir e cadastrar o que falta; o que foi pago continua anotado. Mudar o nome ou acrescentar parcela pode.
- **"Cabe?" sem salário cadastrado** pede o cadastro, em vez de responder "não cabe".
- **Salário e contas fixas se corrigem em dois lugares:** tocando na linha do Seu ano e em Ajustes. Dia a dia e folga, só em Ajustes.

Decisão tomada ao fechar as pendências das telas (23/12/2026), também fácil de trocar. **Falta o "sim" da dupla:**

- **O formulário guarda um rascunho no aparelho.** Fechar o app no meio não perde o que foi digitado: ele volta ao reabrir a mesma folha, por até 24 horas. Some ao salvar, ao fechar a folha (também pelo "voltar" ou tocando fora) e quando a sessão acaba, por "Sair" ou por vencer. Ao corrigir um cadastro, só vale se os dados dele não mudaram. Vale para gasto, entrada, conta fixa, desejo, dívida, cartão, parcelado e a correção de um lançamento. Ficam de fora as confirmações ("Recebi", "Paguei", "Comprei"), o dia a dia e a folga, e ligar um banco.

## Decisões de Kalebe em 26/12/2026

- **O plano do fim da V01 e de janeiro está aprovado,** com as 6 decisões dele (`docs/superpowers/plans/2026-12-25-fim-da-v01-e-janeiro.md`). O amigo já tinha aprovado em 25/12.
- **O código da S04 à S07 entra na `main` antes da `v1.0.0`.** Motivo: ainda não há servidor nem dado real, e o trabalho segue numa base só. Em troca, há mais para testar no celular antes da entrega.
- **As contas externas ficam para o final:** servidor, chaves e banco de verdade. Até lá, segue o desenvolvimento.
- **O "Cabe usando o Guardado" não cobra a falta de um mês anterior (RN16):** o app manda cobrir aquele mês primeiro. Motivo: reservada no mês da compra, a mesma falta sairia do Guardado duas vezes.

## Mudanças em 27/12/2026

- **A compra que chega antes do cadastro do cartão vai para a fatura depois (RN08).** Antes ela ficava no mês da data. Motivo: ligar o banco e só depois cadastrar o cartão é a ordem natural, e assim a primeira fatura contava duas vezes.
- **O cadastro do cartão pergunta qual ele é no banco.** Sem isso, o cartão cadastrado pelo app nunca se ligava às compras do banco.
- **O chat confere o dia, como já conferia o valor.** Um gasto no dia errado cai no mês errado sem ninguém ver.
- **O limite diário da IA, sem configuração, passa de 1.000 para 100 pedidos.** É o número da página da Groq; o da conta de cada um ainda vai ser conferido.
