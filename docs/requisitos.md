# Requisitos — rascunho (versão 1)

Rascunho vivo: cresce enquanto o protótipo (`prototipo/index.html`) é ajustado. Só vira definitivo quando Kalebe aprovar.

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
- RF05 [P] Entrada marcada como "incerta" (freela não garantido) não conta no cálculo do que sobra.
- RF06 [P] Passou a janela e não chegou: aparece como "atrasado".

## Despesas fixas
- RF07 [K] Cadastrar, editar e excluir despesas fixas, com tipo (moradia, internet e telefone, assinaturas, educação, transporte, saúde, outro).
- RF08 [P] Cada fixa guarda dia de vencimento, se o valor varia (luz, água) e como aparece no extrato.
- RF09 [K] A IA dá baixa sozinha quando um pagamento do banco bate com uma fixa cadastrada.

## Gastos avulsos
- RF10 [K] Cadastrar, editar e excluir gastos avulsos, com categoria e tipo.
- RF11 [P] Cada avulso guarda dia, forma de pagamento (Pix, débito, dinheiro ou um cartão) e de onde veio (banco, chat, tela).
- RF12 [K] Lançar avulso pelo chat, em linguagem natural.
- RF13 [P] Além da categoria, cada gasto tem um "para quê": Necessidade, Evolução ou Prazer.

## Parcelas e contas futuras
- RF14 [P] Cadastrar, editar e excluir compras parceladas (valor da parcela, primeira e última parcela, cartão).
- RF15 [K] Cadastrar contas únicas no futuro (IPVA, matrícula).

## Cartões
- RF16 [K] Cadastrar, editar e excluir cartões: apelido, dia de fechamento, dia de vencimento e limite opcional. Nunca guardar o número do cartão.
- RF17 [P] Mostrar a fatura prevista do mês de cada cartão.

## Dívidas (o que eu devo) e valores a receber (o que me devem)
- RF18 [K] Cadastrar, editar e excluir dívidas: para quem deve, o que é, por que deve, quanto, em quantas parcelas e quando começa.
- RF19 [K] Juros opcionais. Com juros, a pessoa informa a taxa ao mês e o sistema calcula a parcela e o total de juros.
- RF20 [P] As parcelas das dívidas entram no cálculo de cada mês.
- RF51 [K] Juros que mudam todo mês, opcional: a pessoa informa a taxa ou o valor da parcela de cada mês quando ele chega; até lá, o sistema usa a última taxa conhecida como previsão.
- RF52 [K] Cadastrar, editar e excluir valores a receber: quem deve para você, o que é, por que deve, quanto, em quantas parcelas e quando começa.
- RF53 [P] Valor a receber não conta como certo no cálculo dos meses até entrar, igual à entrada incerta. A pessoa pode marcar que conta como certo.
- RF54 [P] Confirmar que recebeu uma parcela, à mão ou pela IA quando o banco mostrar o Pix daquela pessoa.

## Metas e desejos
- RF21 [K] Blocos de meses do ano com a previsão do que sobra em cada um.
- RF22 [K] Adicionar um desejo num mês; o bloco fica verde quando cabe.
- RF23 [P] Desejo parcelado ocupa todos os meses das parcelas e só "cabe" se couber em todos.
- RF24 [P] Arrastar desejo entre meses, mostrando na hora se cabe e o motivo quando não cabe.
- RF25 [P] Marcar desejo como comprado (vira gasto ou parcela) ou desistir.

## Chat e revisão do dia
- RF26 [K] O uso principal é conversar com a IA para lançar e alterar informações.
- RF27 [K] Revisão diária pelo chat: chega notificação no celular, abre o navegador direto no chat, com botões de resposta rápida.
- RF28 [K] A IA pergunta o que não entendeu (ex.: Pix para um nome de pessoa) e aprende com a resposta.
- RF29 [P] Perguntar "cabe?" no chat e receber a resposta com o mês em que cabe.

## Confiança nos dados (de `docs/principios.md`)
- RF39 [K] Backup automático diário dos dados de cada pessoa, com restauração.
- RF41 [K] Transferência entre contas próprias não conta como gasto nem como entrada.
- RF42 [K] Pagamento da fatura não conta de novo as compras do cartão.
- RF43 [K] Lançamento repetido vindo do banco é reconhecido e juntado.
- RF44 [K] Mostrar quando foi a última atualização com o banco e avisar no mesmo dia se ela falhar.
- RF45 [K] Ao ligar o banco, escolher a partir de que data trazer os lançamentos.

## Sem culpa e com saída (de `docs/principios.md`)
- RF46 [K] A notificação da revisão diária só chega quando há algo para conferir (pagamento novo, dúvida ou entrada para confirmar). Dia sem nada novo não tem notificação.
- RF47 [K] Mês negativo mostra uma saída em um toque, com Desfazer: mover um desejo para o primeiro mês em que cabe ou guardar a sobra de um mês anterior. Sem número ou texto em vermelho; o vermelho fica só no tracinho da fita.
- RF49 [K] Ao comprar um desejo, mostrar o efeito no mês e sugerir o próximo desejo.

## Começo e conversa (avaliação de 11/12/2026)
- RF56 [K] No chat, quando a frase já diz a categoria ("gastei 30 no mercado"), a IA lança direto e mostra "Trocar categoria". Só pergunta quando não sabe, e lembra a resposta para a próxima vez.
- RNF11 [K] Nunca falhar calado: se o banco ou a revisão não rodaram (computador desligado, conexão caída), o sistema avisa ao abrir e busca o que faltou.

## Contra o abandono (pesquisa complementar, 11/12/2026)
- RF58 [K] O próximo desejo aparece com quanto tempo falta ("faltam 27 dias").
- RF62 [K] Quando a IA não entende, ela diz que não entendeu e oferece o formulário.
- RNF12 [K] No máximo 8 categorias de começo; a pessoa pode criar mais se quiser.

## Requisitos gerais
- RNF01 [K] Funciona no navegador do PC e do celular.
- RNF02 [K] Sensação dinâmica e "viciante": animações curtas, recompensa ao concluir, números que contam (ver essência do Orion em `docs/alinhamento.md`).
- RNF03 [P] As contas são feitas por código; a IA só interpreta e conversa.
- RNF04 [P] Dados de cada pessoa ficam só com ela; credenciais fora do código; limite de gasto com a API da IA.
- RNF05 [P] Excluir sempre oferece "Desfazer".
- RNF06 [K] Visual pela direção do unslop e cor 60-30-10 (ver `docs/alinhamento.md`).
- RNF07 [K] Lançar pelo chat em menos de 10 segundos; a IA só pergunta quando a frase não basta.
- RNF08 [K] Nenhuma função exige banco conectado; o manual sempre funciona.
- RNF09 [P] Atualização nunca tira função ou dado sem migração.

## Depois da v1 (enxugado em 11/12/2026)
A v1 ficou só com o núcleo: meses com "cabe?" e desejos, chat, revisão e cadastros. Estes itens não foram descartados: voltam se fizerem falta no uso de verdade. O protótipo não mostra mais nenhum deles.
- RF30 [K] Dashboard com quanto pode gastar, pendências e vencimentos.
- RF31 [K] Retrospectiva do mês.
- RF40 [K] Exportar todos os dados em planilha (CSV) a qualquer momento.
- RF48 [K] Primeira tela com um número: quanto dá para gastar hoje.
- RF50 [K] Depois de dias sem lançar, a IA oferece conferir em lote, sem cobrança.
- RF55 [K] Começo mínimo: salário, as 3 maiores contas fixas e 1 desejo bastam para os meses aparecerem. O resto a IA pergunta aos poucos, a partir do que o banco mostrar (ex.: "Vi um Pix de R$ 90 para ACADEMIA FORCA todo dia 8. É conta fixa?").
- RF57 [K] Dashboard em camadas: primeiro "hoje dá para gastar", o próximo desejo e a revisão; o resto fica em "Ver o mês em detalhe".
- RF59 [K] Avisar antes de a autorização do banco (Open Finance) vencer e renovar em um toque.
- RF60 [K] Preferências: avisos (só quando há algo novo, ou nenhum) e jeito da IA falar (direto ou mais animado). Nenhuma opção zomba dos gastos.
- RF61 [K] Apagar todos os dados, com confirmação, aviso de que não dá para desfazer e opção de baixar a planilha antes.
- RNF10 [K] Medir (no protótipo, em "Seus dados") tempo por lançamento, uso do chat x manual e correções de categoria da IA.
- Observação: a retrospectiva (RF31) foi um pedido forte do Kalebe ("quero muito"). Saiu da v1 por decisão dele no enxugamento; é a primeira candidata a voltar.

## Fora da v1
- Lançamento rápido em gaveta (botão +, teclado numérico, tela "Registrado", atalho da tela inicial do celular). Kalebe decidiu tirar em 11/12/2026; lançar fica pelo chat e pelos formulários.

## Em aberto
- Valor reservado para o dia a dia (como definir).
- Tipo de app Android: PWA (site instalável) ou app nativo (Kotlin, Flutter ou React Native). Já decidido: é app, Android, no ar na Oracle (12/12/2026). A escolha fica para a etapa 6 (stack).
- Como a notificação chega ao celular (depende do tipo de app). Etapa 6.
