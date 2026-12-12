# Teste dos dados do banco (Meu Pluggy)

Etapa 4 do `docs/engenharia.md`. Teste feito em 12/12/2026 com uma conta real do Inter, ligada ao Meu Pluggy e lida pela API da Pluggy com uma aplicação de desenvolvimento do Dashboard. O script (`teste-pluggy/`, fora do Git) mostrou só a estrutura dos dados: quais campos chegam e com que frequência. **Nenhum dado real foi registrado aqui.**

## Como se chega aos dados (o caminho certo)

1. Conectar o banco em https://meu.pluggy.ai (grátis, uso pessoal). A autorização é feita no app do banco.
2. No Dashboard da Pluggy (https://dashboard.pluggy.ai), que abre um trial de 15 dias: em Customização → Conectores, deixar o conector **MeuPluggy** ligado; em Aplicações, usar uma aplicação de desenvolvimento para ter o Client ID e o Client Secret (o Secret só aparece ao ser gerado).
3. Pela demo da aplicação, conectar pelo **MeuPluggy** e autorizar a conexão do banco. Isso vale uma vez por banco.
4. Segundo o guia oficial (https://github.com/pluggyai/meu-pluggy), os dados continuam acessíveis depois que o trial vence. **Conferir quando o trial acabar.**
5. A conta do Meu Pluggy pede verificação em duas etapas por app autenticador.

## O que chegou

**Conexão**
- Atualiza sozinha uma vez por dia (`nextAutoSyncAt` = última atualização + 24 h). Mostra a data da última atualização (`lastUpdatedAt`) e o estado (`status`, `executionStatus`). Serve para o RF44 (mostrar a última atualização e avisar quando falhar).
- A data em que a autorização vence vem pronta (`consentExpiresAt`). No teste, a autorização valia 12 meses. Serve para o RF59 (avisar antes de vencer).
- Para o nosso código, o conector é o "MeuPluggy" (não aparece como Open Finance direto; o Meu Pluggy faz a ponte com o banco).

**Conta corrente**
- **12 meses de histórico** já na primeira leitura. Dá para sugerir o valor do dia a dia pela média dos últimos 3 meses (RF63) desde o primeiro dia.
- Todos os lançamentos vieram como confirmados (`POSTED`). Nenhum pendente na conta corrente.
- Cada lançamento traz: data, valor, se é entrada ou saída (`type`), descrição tratada e a original (`description`, `descriptionRaw`) e a forma (`operationType`/`paymentMethod`, que separa **Pix** do resto).
- **Categoria da Pluggy em todos** os lançamentos: cerca de 30 categorias, em inglês. Inclui uma categoria própria para **transferência entre contas da mesma pessoa**, o que ajuda no RF41.
- **Nome de quem recebeu: em cerca de 37%** dos lançamentos. **CPF/CNPJ de quem recebeu: em cerca de 93%.** Nas entradas, o nome de quem pagou quase nunca vem, mas o documento vem em cerca de 76%.
- Dados da loja (nome e CNPJ da empresa) em cerca de 35%.

**Cartão de crédito**
- A conta do cartão aparece, ativa, com limite e saldo, e a permissão de cartão foi concedida.
- **Não veio nenhum lançamento do cartão nem fatura, porque esse cartão nunca foi usado** (confirmado por Kalebe em 12/12/2026). Então o teste **não diz nada** sobre como chegam as compras no cartão, as parcelas e as faturas.

## O que isso muda no projeto

- **Reconhecer pagamentos e Pix pelo documento (CPF/CNPJ), não só pelo nome.** O nome falta na maioria dos lançamentos; o documento quase sempre vem. Vale para dar baixa em conta fixa (RF09), para "João S." (RF28) e para valor a receber (RF54). Entra nas regras da etapa 8.
- **As categorias da Pluggy são um bom ponto de partida** para a IA, mas precisam ser traduzidas e agrupadas nas nossas até 8 categorias (RNF12).
- **Transferência entre contas próprias:** usar a categoria da Pluggy e o documento da própria pessoa (RF41).
- **API:** o endereço antigo de lançamentos (`GET /transactions`) foi desativado. O certo é `GET /v2/transactions`, com paginação por cursor (a resposta traz `results` e `next`). Anotar na etapa 10.
- **Decidido por Kalebe (12/12/2026): o cartão de crédito continua na V01**, mesmo sem ele ter cartão hoje (o amigo pode ter, e Kalebe pode vir a ter). Enquanto não houver um cartão com uso para testar, as regras de cartão seguem a documentação da Pluggy e ficam marcadas "a confirmar com dados reais".
- **Em aberto:** parcelas (RF14), fatura prevista (RF17) e pagamento de fatura sem contar duas vezes (RF42) dependem dos dados do cartão, que não vieram. Isso não trava a etapa 8 (revisão de 12/12/2026).

## Próximos passos do teste

1. **Testar com um cartão de crédito que tenha uso** (de outro banco de Kalebe ou do amigo), conectado pelo Meu Pluggy, e rodar o mesmo script. Ver se chegam compras da fatura aberta, parcelas (número da parcela e total), faturas com vencimento e o pagamento da fatura na conta corrente. **Precisa estar feito antes da sprint que programa o cartão** (não trava a etapa 8).
2. Em **27/12/2026**, conferir que o acesso continua depois que o trial do Dashboard vencer. Se parar, a V01 segue no manual (RNF08) até haver outra saída.
