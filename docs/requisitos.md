# Requisitos da V01

Fechados na etapa 2 do `docs/engenharia.md` em 12/12/2026. Mudanças daqui em diante são registradas com data.

Marcas: **[K]** = Kalebe pediu · **[P]** = proposta do Claude, ainda não confirmada.

## Escopo da V01 (etapa 1 do `docs/engenharia.md`, fechada em 12/12/2026)
Decidido por Kalebe:
- **Onde roda:** no ar, num servidor grátis da Oracle (Always Free), um para cada pessoa, com o próprio Meu Pluggy. Precisa de login e HTTPS. Backup fora da Oracle.
- **Como se usa:** principalmente como app no celular (Android). No desenvolvimento, testes pelo navegador. No PC também funciona, mas o desenho é para o celular primeiro.
- **Banco na V01:** o Meu Pluggy traz os lançamentos uma vez por dia, mesmo com o PC desligado.
- **IA:** organiza o que o banco trouxe, dá baixa nas fixas que reconhece, pergunta o que não entendeu e lembra a resposta, lança pelo chat e responde "cabe?".
- **Revisão do dia:** notificação no celular só quando há algo para conferir, abrindo no chat com botões de resposta rápida.
- **Tela:** "Seu ano", com a sobra de cada mês e os desejos.
- **Cuidados:** não contar duas vezes, Desfazer, backup, nunca falhar calado, limite de gasto com a IA.
- **Deu certo quando:** após um mês de uso, responder "posso comprar isso?" sem fazer conta, gastando poucos minutos por dia na revisão.
- **Fora da V01:** a lista "Depois da v1" abaixo.

## Entradas
- RF01 [K] Cadastrar, editar e excluir entradas: salário, freela, extra, outro.
- RF02 [K] Entrada recorrente fica prevista todo mês numa janela de dias (ex.: salário do dia 1 ao 5).
- RF03 [K] A pessoa confirma no sistema que a entrada do mês chegou.
- RF04 [K] Quando o banco mostra o depósito, a IA marca a entrada do mês como recebida e avisa na revisão do dia.
- RF05 [K] Entrada marcada como "incerta" (freela não garantido) aparece no mês, mas não conta no cálculo do que sobra até o dinheiro cair. (Aprovado em 12/12/2026.)
- RF06 [K] Passou a janela e não chegou: aparece como "atrasado", a IA avisa na revisão do dia e a entrada continua contando na sobra do mês. (Aprovado em 12/12/2026.) A pessoa pode marcar "não vai vir" (sai da conta) ou informar uma data nova (deixa de aparecer como atrasada) (RN05, 12/12/2026).

## Despesas fixas
- RF07 [K] Cadastrar, editar e excluir despesas fixas, com tipo (moradia, internet e telefone, assinaturas, educação, transporte, saúde, outro).
- RF08 [K] Cada fixa guarda dia de vencimento, se o valor varia (luz, água; nesse caso, um valor aproximado) e o nome que aparece no extrato, usado pela IA para dar baixa sozinha. (Aprovado em 12/12/2026.)
- RF09 [K] A IA dá baixa sozinha quando um pagamento do banco bate com uma fixa cadastrada.

## Gastos avulsos
- RF10 [K] Cadastrar, editar e excluir gastos avulsos, com categoria e tipo.
- RF11 [K] Cada avulso guarda dia, forma de pagamento (Pix, débito, dinheiro ou um cartão), de onde veio (banco, chat, tela) e se já foi conferido. (Aprovado em 12/12/2026.)
- RF12 [K] Lançar avulso pelo chat, em linguagem natural.

## Parcelas e contas futuras
- RF14 [K] Cadastrar, editar e excluir compras parceladas (valor da parcela, primeira e última parcela, cartão), pela tela ou pelo chat ("comprei um fone de 300 em 3x no Nubank"). Cada parcela aparece no mês dela. (Aprovado em 12/12/2026.)
- RF15 [K] Cadastrar contas únicas no futuro (IPVA, matrícula).

## Cartões
- RF16 [K] Cadastrar, editar e excluir cartões: apelido, dia de fechamento, dia de vencimento e limite opcional. Nunca guardar o número do cartão.
- RF17 [K] Mostrar a fatura prevista de cada mês para cada cartão (compras e parcelas que caem nela, pelo dia de fechamento). (Aprovado em 12/12/2026.)

## Dívidas (o que eu devo) e valores a receber (o que me devem)
- RF18 [K] Cadastrar, editar e excluir dívidas: para quem deve, o que é, por que deve, quanto, em quantas parcelas e quando começa.
- RF19 [K] Juros opcionais. Com juros, a pessoa informa a taxa ao mês e o sistema calcula a parcela e o total de juros.
- RF20 [K] As parcelas das dívidas saem da sobra de cada mês até acabar. (Aprovado em 12/12/2026.)
- RF51 [K] Juros que mudam todo mês, opcional: a pessoa informa a taxa ou o valor da parcela de cada mês quando ele chega; até lá, o sistema usa a última taxa conhecida como previsão.
- RF52 [K] Cadastrar, editar e excluir valores a receber: quem deve para você, o que é, por que deve, quanto, em quantas parcelas e quando começa.
- RF53 [K] Valor a receber aparece nos meses, mas não conta como certo na sobra até entrar, igual à entrada incerta. A pessoa pode marcar que conta como certo. (Aprovado em 12/12/2026.)
- RF54 [K] Parcela a receber marcada como recebida pela IA (quando o banco mostra um Pix daquela pessoa, avisando na revisão) ou à mão. (Aprovado em 12/12/2026.)

## Metas e desejos
- RF21 [K] Blocos dos **próximos 12 meses**, a partir do mês atual e sempre andando, com a previsão do que sobra em cada um. Os meses que já passaram saem do "Seu ano"; o que aconteceu de verdade fica em Lançamentos, escolhendo o mês. (Revisado em 12/12/2026: antes era o ano de janeiro a dezembro, e um desejo para o ano seguinte não teria onde ficar.)
- RF22 [K] Adicionar um desejo num mês; o bloco fica verde quando cabe.
- RF23 [K] Desejo parcelado ocupa todos os meses das parcelas e só "cabe" se couber em todos; quando não cabe, mostra qual mês aperta. (Aprovado em 12/12/2026.)
- RF24 [K] Botão "Mudar de mês" no desejo, mostrando em quais meses ele cabe e o motivo quando não cabe. No PC, também dá para arrastar o desejo até outro mês. (Aprovado em 12/12/2026; o botão substitui o arrastar no celular.)
- RF25 [K] Marcar desejo como comprado (vira gasto ou parcelas no mês certo) ou desistir (sai da lista, sem bronca). (Aprovado em 12/12/2026.)

## Chat e revisão do dia
- RF26 [K] O uso principal é conversar com a IA para lançar e alterar informações.
- RF27 [K] Revisão diária pelo chat: chega notificação no celular, abre o navegador direto no chat, com botões de resposta rápida.
- RF28 [K] A IA pergunta o que não entendeu (ex.: Pix para um nome de pessoa) e aprende com a resposta.
- RF29 [K] Perguntar "cabe?" no chat e receber se cabe neste mês ou, se não, o primeiro mês em que cabe, com a oferta de guardar como desejo. (Aprovado em 12/12/2026.)

## Confiança nos dados (de `docs/principios.md`)
- RF39 [K] Backup automático diário dos dados de cada pessoa, com restauração.
- RF41 [K] Transferência entre contas próprias não conta como gasto nem como entrada.
- RF42 [K] Pagamento da fatura não conta de novo as compras do cartão.
- RF43 [K] Lançamento repetido vindo do banco é reconhecido e juntado.
- RF44 [K] Mostrar quando foi a última atualização com o banco e avisar no mesmo dia se ela falhar.
- RF45 [K] Ao ligar o banco, escolher a partir de que data os lançamentos entram no app (padrão: começo do mês atual). O histórico anterior (o banco entrega até 12 meses) é lido só para aprender: média do dia a dia (RF63) e sugestões do começo (RF64). (Revisado em 12/12/2026.)

## Sem culpa e com saída (de `docs/principios.md`)
- RF46 [K] A notificação da revisão diária só chega quando há algo para conferir (pagamento novo, dúvida ou entrada para confirmar). Dia sem nada novo não tem notificação.
- RF47 [K] Mês negativo mostra uma saída em um toque, com Desfazer: mover um desejo para o primeiro mês em que cabe ou guardar a sobra de um mês anterior. Sem número ou texto em vermelho; o vermelho fica só no tracinho da fita.
- RF49 [K] Ao comprar um desejo, mostrar o efeito no mês e sugerir o próximo desejo.

## Começo e conversa (avaliação de 11/12/2026)
- RF56 [K] No chat, quando a frase já diz a categoria ("gastei 30 no mercado"), a IA lança direto e mostra "Trocar categoria". Só pergunta quando não sabe, e lembra a resposta para a próxima vez.
- RNF11 [K] Nunca falhar calado: se a busca no banco ou a revisão do dia não rodaram (servidor fora do ar, falha na Pluggy), o app avisa ao abrir e busca o que faltou. Se o servidor cair, o UptimeRobot avisa o dono por e-mail. (Revisado em 12/12/2026: antes falava em computador desligado.)

## Contra o abandono (pesquisa complementar, 11/12/2026)
- RF58 [K] O próximo desejo aparece com quanto tempo falta ("faltam 27 dias").
- RF62 [K] Quando a IA não entende, ela diz que não entendeu e oferece o formulário.
- RNF12 [K] No máximo 8 categorias de começo; a pessoa pode criar mais se quiser.

## Fechados na etapa 2 (12/12/2026)
- RF63 [K] Valor do dia a dia: o app sugere o valor pela média dos gastos do dia a dia dos últimos 3 meses lidos do banco (sem virarem lançamentos, ver RF45), a pessoa ajusta, e todo mês ele avisa se o valor ficou muito longe do gasto real. (Revisado em 12/12/2026.)
- RNF13 [K] Login: um usuário por servidor, que entra **com a conta Google (Gmail), sem senha**; o servidor aceita só o e-mail do dono. A sessão fica aberta no celular, só por HTTPS. (Revisado em 22/12/2026, pedido de Kalebe: antes era senha forte com bloqueio, que saiu do código no mesmo dia, com a tela Entrar nova; `docs/api.md`, bloco 2.)
- RF59 [K] Avisar alguns dias antes de a autorização do banco (Open Finance) vencer e renovar em um toque. (Voltou para a V01 em 12/12/2026, porque o banco entrou na V01.)

## Prioridade da V01 (12/12/2026)
Se a V01 atrasar, sai primeiro o "Se der tempo", depois o "Importante". Com a meta de 31/12/2026 (13/12/2026, `docs/cronograma.md`), o planejado até essa data é o Essencial; o Importante entra se sobrar tempo, senão em janeiro.
- **Essencial:** RNF13 (login) e servidor no ar; RF04, RF09, RF27, RF28, RF44, RF45, RF46, RF59 (banco e revisão); RF65, RF66 (várias conexões e horário da revisão); RF12, RF26, RF29, RF56, RF62 (chat); RF01–RF03, RF05–RF08, RF10, RF11, RF14, RF16 (cadastros); RF18, RF20 (dívidas); RF21–RF23, RF24 (botão "Mudar de mês"), RF25 (Seu ano e desejos); RF63 (valor do dia a dia, informado à mão); RF39, RF41–RF43, RNF05, RNF11 (confiança nos dados); RNF01, RNF03, RNF04, RNF06–RNF09, RNF12.
- **Importante:** RF15 (contas futuras), RF17 (fatura prevista), RF47 (mês negativo com saída), RF52–RF54 (valores a receber), RF63 (sugestão automática do valor pela média), RF64 (Seu começo), RF67 (conta fixa nova), RF68 (conta fixa ativa ou pausada).
- **Se der tempo:** RF19 e RF51 (juros), RF24 (arrastar no PC), RF49 (sugerir o próximo desejo), RF58 ("faltam 27 dias"), RNF02 (animações caprichadas).

## Requisitos gerais
- RNF01 [K] Funciona no navegador do PC e do celular.
- RNF02 [K] Sensação dinâmica e "viciante": animações curtas, recompensa ao concluir, números que contam (ver essência do Orion em `docs/alinhamento.md`).
- RNF03 [K] A IA é integrada de verdade (tipo Claude): vê todos os dados da pessoa, conversa livremente, é focada só em finanças e direta, e responde perguntas livres com ferramentas de consulta (buscar lançamentos, somar por categoria e por período). Na V01 ela não roda código (revisado em 12/12/2026: mais seguro, e as consultas cobrem quase tudo). Os números oficiais (sobra do mês e "cabe?") vêm sempre da mesma função do código que a tela usa, para chat e tela nunca divergirem. (Aprovado em 12/12/2026; substitui "a IA só interpreta e conversa".)
- RNF04 [K] Dados de cada pessoa ficam no servidor dela; a IA recebe um resumo a cada mensagem e busca os detalhes quando precisa; senhas e chaves fora do código e do GitHub; começa com um modelo grátis, trocável por configuração, e com dados reais só um fornecedor que não use os dados para treinar; limite de uso, e ao chegar nele o app segue funcionando à mão e avisa. Detalhes em `docs/agente.md`. (Aprovado em 12/12/2026; revisado na etapa 3.)
- RNF05 [K] Tudo o que a pessoa ou a IA lança, muda ou exclui mostra "Desfazer" na hora. Exceção: para apagar algo pelo chat, a IA confirma antes. (Aprovado em 12/12/2026.)
- RNF06 [K] Visual pela direção do unslop e cor 60-30-10 (ver `docs/alinhamento.md`).
- RNF07 [K] Lançar pelo chat em menos de 10 segundos; a IA só pergunta quando a frase não basta.
- RNF08 [K] Nenhuma função exige banco conectado; o manual sempre funciona.
- RNF09 [K] Atualização nunca tira função ou dado; mudança de formato converte os dados antigos (migração). (Aprovado em 12/12/2026.)

## Depois da v1 (enxugado em 11/12/2026)
A v1 ficou só com o núcleo: meses com "cabe?" e desejos, chat, revisão e cadastros. Estes itens não foram descartados: voltam se fizerem falta no uso de verdade. O protótipo não mostra mais nenhum deles.
- RF30 [K] Dashboard com quanto pode gastar, pendências e vencimentos.
- RF31 [K] Retrospectiva do mês.
- RF40 [K] Exportar todos os dados em planilha (CSV) a qualquer momento.
- RF48 [K] Primeira tela com um número: quanto dá para gastar hoje.
- RF50 [K] Depois de dias sem lançar, a IA oferece conferir em lote, sem cobrança.
- RF55 [K] Começo mínimo: salário, as 3 maiores contas fixas e 1 desejo bastam para os meses aparecerem. O resto a IA pergunta aos poucos, a partir do que o banco mostrar (ex.: "Vi um Pix de R$ 90 para ACADEMIA FORCA todo dia 8. É conta fixa?").
- RF57 [K] Dashboard em camadas: primeiro "hoje dá para gastar", o próximo desejo e a revisão; o resto fica em "Ver o mês em detalhe".
- RF60 [K] Preferências: avisos (só quando há algo novo, ou nenhum) e jeito da IA falar (direto ou mais animado). Nenhuma opção zomba dos gastos.
- RF61 [K] Apagar todos os dados, com confirmação, aviso de que não dá para desfazer e opção de baixar a planilha antes.
- RNF10 [K] Medir (no protótipo, em "Seus dados") tempo por lançamento, uso do chat x manual e correções de categoria da IA.
- RF13 [K] Além da categoria, cada gasto tem um "para quê". Saiu da V01 em 12/12/2026 porque não ajuda a responder "cabe?". Kalebe achou estranho o nome "Prazer"; nomes escolhidos em 12/12/2026: **Essencial · Crescimento · Bem-estar · Para alguém** (pesquisa de 12/12/2026: o que mais pesa no bem-estar é a compra combinar com os objetivos da pessoa, mais do que ser coisa ou experiência).
- Observação: a retrospectiva (RF31) foi um pedido forte do Kalebe ("quero muito"). Saiu da v1 por decisão dele no enxugamento; é a primeira candidata a voltar.

## Fora da v1
- Lançamento rápido em gaveta (botão +, teclado numérico, tela "Registrado", atalho da tela inicial do celular). Kalebe decidiu tirar em 11/12/2026; lançar fica pelo chat e pelos formulários.

## Revisão antes do design doc (12/12/2026)
Revisão das etapas 1 a 6 com um leitor de fora (skill superpowers). Kalebe pediu que o Claude decidisse os pontos em aberto e só resumisse ("vc mesmo faz o ajuste"). Decidido pelo Claude, com essa autorização:
- RF21, RF45, RF63, RNF03 e RNF11 revisados (ver acima).
- RF64 [K] **Seu começo:** ao ligar o banco, a IA lê o histórico e sugere salário, valor do dia a dia, contas fixas e o Guardado inicial (pelos saldos das contas); a pessoa confirma cada item com um toque ou ajusta. O que não for confirmado fica de fora. É a tela "Começo" do protótipo. O "começo mínimo" com perguntas aos poucos (RF55) continua depois da v1.
- RF65 [K] **Várias conexões:** cada pessoa pode ligar mais de um banco (o Meu Pluggy aceita até 5). As contas próprias são reconhecidas sozinhas, sem cadastro à mão: toda conta das conexões da pessoa e o CPF dela. Isso alimenta o RF41.
- RF66 [K] **Horário:** o servidor busca no banco depois da atualização diária da Pluggy. A notificação da revisão chega num horário que a pessoa escolhe (padrão 8h). No app, "Atualizar agora" busca de novo o que a Pluggy já tem.

**Etapa 7, design doc (12/12/2026), decidido por Kalebe:**
- **Quem classifica na revisão:** primeiro o código (o que a pessoa já ensinou e a categoria da Pluggy, traduzida para as nossas); a IA entra só no que sobrar e pergunta se ainda tiver dúvida.
- RF67 [K] **Conta fixa nova:** quando o mesmo pagamento aparece 2 meses seguidos perto do mesmo dia, a revisão pergunta uma vez se é conta fixa (ex.: "Vi um Pix de R$ 90 para ACADEMIA todo dia 8. É conta fixa?").
- RF68 [K] **Conta fixa ativa ou pausada:** cada conta fixa tem um status, **Ativa** ou **Pausada**, e guarda quando mudou. Pausada sai da sobra dos meses seguintes; o histórico continua na mesma conta, então dá para pausar e reativar quantas vezes quiser (ex.: academia que paga num mês e no outro não). Muda de três jeitos, sempre com Desfazer:
  - **Na revisão:** se a conta não aparece no banco alguns dias depois do vencimento, a IA pergunta "[Pausei] [Paguei por fora] [Ainda vou pagar]". "Ainda vou pagar" volta a perguntar alguns dias depois.
  - **Volta sozinha:** se aparece um pagamento de uma conta pausada, a revisão pergunta "[Reativar] [Foi só este mês]".
  - **À mão:** botão "Pausar" ou "Reativar" no cadastro, além de editar e excluir.
- **Cartão:** as compras e faturas de cartão que vierem do banco são tratadas na V01. As regras da etapa 8 seguem a documentação da Pluggy, marcadas "a confirmar com dados reais". O teste com um cartão de verdade não trava a etapa 8; precisa estar feito antes da sprint que programa o cartão. Até lá, cartões e parcelas cadastrados à mão (RF14, RF16) funcionam sem o banco.
- **Pluggy depois do trial:** em 27/12/2026, conferir se o acesso continua depois do trial de 15 dias do Dashboard. Se parar, a V01 segue no manual (RNF08) até haver outra saída. Cada pessoa tem a própria conta no Dashboard.

## Em aberto
Nada. Tipo de app (PWA) e notificação (Web Push) foram decididos na etapa 6 (`docs/tech-stack.md`).
