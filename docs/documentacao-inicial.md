# appFinanceiro — Documentação inicial

Documento de entrada do projeto. Ele descreve o produto, a forma de trabalhar e onde está cada documento. O detalhe de cada decisão fica nos documentos ligados abaixo; o status fica só em [engenharia.md](engenharia.md) (etapas) e em [cronograma.md](cronograma.md) (sprints).

| Campo | Valor |
| --- | --- |
| Projeto | appFinanceiro |
| Documento | Documentação inicial |
| Versão | 1.0 |
| Status | Em uso |
| Atualizado em | 2026-12-13 |

## O produto

**"Organiza o dinheiro de quem tem pouca margem e responde 'isso cabe?' mês a mês."**

Finanças pessoais com um agente de IA, feito em dupla (Kalebe e um amigo), para uso dos dois. Cada pessoa tem o próprio servidor, com o próprio Meu Pluggy: os lançamentos do banco chegam sozinhos uma vez por dia, sem contar duas vezes; a revisão do dia avisa no celular só o que precisa de resposta; e o chat lança gastos em linguagem natural e responde se uma compra cabe neste mês ou em qual cabe. A IA interpreta, o código calcula: todo número que a pessoa vê sai de uma função pura, nunca da IA. Meta da V01: 31/12/2026.

## Documentos do projeto

| Documento | Para quê |
| --- | --- |
| [Roteiro de engenharia](engenharia.md) | As 16 etapas, a tabela de status e "Onde paramos". Comece por aqui |
| [Cronograma](cronograma.md) | Sprints S00–S03, meta da V01 e a regra de corte |
| [Processo](processo.md) | Ritmo da dupla, Trello, DoR, DoD, Git, PR, ambientes, CI, testes e caderno |
| [Requisitos](requisitos.md) | O que a V01 faz (RF) e com que qualidade (RNF), e a "Prioridade da V01" |
| [Regras de negócio](regras-de-negocio.md) | Como cada requisito se comporta (RN01–RN28), com exemplos e casos difíceis |
| [Design doc da V01](superpowers/specs/2026-12-12-v01-design.md) | Como a V01 funciona por inteiro: peças, telas, conta da sobra, IA, arquitetura e riscos |
| [Planos de implementação](superpowers/plans/) | O plano de cada sprint: tarefas, interfaces e os testes de cada RN |
| [Modelo de dados](diagramas/modelo-de-dados.md) | As 27 tabelas, colunas, ligações e o diagrama |
| [Diagramas](diagramas/README.md) | Modelo de dados, revisão diária, chat lançando um gasto e camadas do servidor, em draw.io |
| [Contrato da API](api.md) | Rotas `/api/v1`, formato de erro, chave do comando e as ferramentas da IA |
| [Coleção do Postman](postman/) | Todas as rotas para testar à mão |
| [Segurança, dados e operação](seguranca-e-operacao.md) | Acesso, backup, servidor fora do ar, logs, lista de avisos e IA |
| [Tech stack](tech-stack.md) | Ferramentas escolhidas, o motivo de cada uma e o registro de decisões |
| [Agente](agente.md) | Como a IA do produto se comporta e fala |
| [Princípios](principios.md) | Os princípios do produto |
| [Alinhamento](alinhamento.md) | Decisões da dupla, com data e motivo |
| [Aprendizados](aprendizados/README.md) | Caderno da dupla, um arquivo por assunto |
| [Skills](skills.md) | Skills do Claude Code já usadas no projeto |
| [Referências](referencias/) | Pesquisas, teste do Meu Pluggy e o brief de marca |
| [Marca](marca.md) | Nome, logo, cores e voz: o que é decidido, proposta e aberto |
| [Protótipo](../prototipo/index.html) | As telas da V01, clicáveis (também no GitHub Pages) |

Fora de `docs/`: o [`CLAUDE.md`](../CLAUDE.md) (contexto para qualquer sessão do Claude Code) e a skill [`appfinanceiro-dev`](../.claude/skills/appfinanceiro-dev/SKILL.md) (como o código é feito, do card ao PR). O quadro das sprints fica no Trello: [appFinanceiro](https://trello.com/b/MjpKm2yC/appfinanceiro).

## Regra de engenharia

A documentação manda. O código obedece.

Se o código e a documentação divergirem, a divergência é apontada e a documentação vale. Se a documentação estiver errada, ela é corrigida primeiro, com data e motivo, e só então o código muda. O caminho inverso não vale: achar um comportamento no código e escrever o requisito em cima dele.

Ordem de trabalho:

1. Produto, requisitos e protótipo (etapas 1 a 5).
2. Stack, design doc e regras de negócio (etapas 6 a 8).
3. Modelo de dados, API, diagramas e segurança (etapas 9 a 12).
4. Processo, cronograma, contexto do Claude e plano de implementação (etapas 13 a 16).
5. Só então o código, em sprints semanais, com o mais arriscado primeiro (servidor, cálculo e banco).

## Regras do produto

- **IA interpreta, código calcula.** Número na tela vem do `packages/core`.
- **Nunca falha calado.** Todo erro aparece para a pessoa.
- **Sem culpa.** Nada de julgar gasto; a palavra "controle" não entra.
- **Voz:** resposta primeiro, curta, sem exclamação. *"Cabe. A sobra de janeiro vai de R$ 420 para R$ 320."*
- **Visual:** cores lisas, nunca degradê; âmbar = mês apertado.
- **Dados reais do banco nunca entram no repositório.**

## Como rodar

Entra na S01, quando o repositório de código existir (`pnpm dev`, `pnpm test`).
