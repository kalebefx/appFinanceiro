# Continuar a S03 — passagem (atualizada em 27/12/2026)

Leia antes de abrir o Claude Code em outro computador. Mostra onde a V01 está e o que falta até a `v1.0.0` (meta: 31/12/2026).

## 1. No computador novo

1. Node **24.22.1 ou mais novo** e pnpm 10 (`npm i -g pnpm@10`).
2. `git switch main && git pull && pnpm install`.
3. `pnpm typecheck && pnpm lint && pnpm test && pnpm build && pnpm e2e`.
4. Para abrir e juntar PR pela linha de comando: GitHub CLI (`gh auth login`). A `main` só aceita PR com o CI verde.
5. O `.env` e a pasta `pessoal/` não vão para o Git: copiar à mão do notebook, ou pegar as chaves no Bitwarden.

## 2. O que está pronto

- **S01 e S02:** código pronto (login, cadastros, sobra do mês, backup, busca no banco, cartão, revisão do dia, notificação).
- **S03, servidor:** estorno, dívidas, desejos, "cabe?", busca e somas, uso da IA, teste de restauração, **chat inteiro** (conversar, "cabe?", lançar, corrigir, apagar com confirmação, buscar, somar, cadastrar e dar baixa; limite de uso e IA pausada; o código barra valor em dinheiro escrito pela IA), **login com Google** e os dados que as telas precisam.
- **Revisão independente** do backend da S03 em 22/12/2026: nada grave; os 5 pontos do chat foram consertados, cada um com teste.
- **S03, tela:** a ligação com o servidor (`fluxo.ts`, `cabe.ts`, `desejos-e-dividas.ts`); a tela **Entrar com Google**, com a senha já fora do código; a seção Conta em Ajustes, com "Sair" e "Sair de todos os aparelhos"; o **Chat** (Tarefa 9), com o topo do mês, a revisão do dia, a conversa e os cartões; o **Seu ano**, com os 12 meses, os desejos e a edição de cada linha (Tarefa 6); e as **Dívidas**. Falta conferir num celular de verdade, com o teclado aberto, e com a chave real da Groq.
- **Ponta a ponta** (Tarefa 11): o Playwright entra, lança pelo formulário e pelo chat, responde "cabe?", guarda e compra um desejo, cadastra dívida, corrige um cadastro e responde a revisão.
- **QA final** em 22/12/2026, em duas partes: segurança e uso. Nenhuma falha que deixe entrar sem login nem chave no repositório. A conta da sobra bateu em 60 cenários sorteados. As falhas graves e médias foram consertadas com teste; o que ficou está na seção 3.

## 3. O que falta no código

As telas, o ponta a ponta e os consertos do QA entraram pelo [PR 56](https://github.com/kalebefx/appFinanceiro/pull/56). **Do Essencial faltava um pedaço, achado em 25/12/2026:** a revisão do dia não avisava a entrada atrasada (RF06, RN05). O código ficou pronto no mesmo dia, e entrou em 26/12 pelo [PR 60](https://github.com/kalebefx/appFinanceiro/pull/60). É o card 1 do plano `docs/superpowers/plans/2026-12-25-fim-da-v01-e-janeiro.md` (aprovado), que traz também a ordem da entrega, dia a dia.

Ficou anotado, sem travar a entrega:

- **A forma de pagamento** que a IA escolhe não é conferida com a frase. O valor, o dia e a categoria dita já são (27/12/2026, [PR 65](https://github.com/kalebefx/appFinanceiro/pull/65)). O "Desfazer" e o "Trocar categoria" estão no próprio cartão.
- **Pausar e reativar uma conta fixa** (RF68) é do Importante: fica para janeiro. O código já está pronto na `main` (26/12/2026, [PR 61](https://github.com/kalebefx/appFinanceiro/pull/61)).

## 4. O que só a dupla pode fazer

| O quê | Quem | Onde está o passo a passo |
| --- | --- | --- |
| Criar o acesso no Google Cloud para o login | Cada um | `infra/LEIA-ME.md`, passo 9 |
| Chave da Groq, com "Zero Data Retention", e anotar os limites (Tarefa 0 da S03) | Cada um | plano da S03, Tarefa 0 |
| Máquina na Oracle, DuckDNS e backup no Drive | Cada um | `infra/LEIA-ME.md` |
| Os quatro *Secrets* da publicação no GitHub, inclusive o `SSH_IDENTIDADE` (novo em 22/12/2026) | Cada um | `infra/LEIA-ME.md`, passo 5 |
| Ligar o banco de verdade e conferir os pontos "a confirmar" | Kalebe | `docs/continuar-s02.md` |
| Conferir se a Pluggy continua depois do trial, **em 27/12** | Kalebe | `docs/continuar-s02.md` |
| Testar com um cartão de crédito com uso | Quem tiver | `docs/continuar-s02.md` |
| Rodar as frases do chat com a chave real da Groq | Kalebe | plano da S03, Tarefa 8, passo 4 |
| Usar no celular, ensaio de restauração e a tag `v1.0.0` | Os dois | plano da S03, Tarefa 12 |

## 5. Decisões em aberto

- A paleta (a do app hoje é a A · Caderno), o logo final e o nome.
- Dar o "sim" às decisões tomadas para seguir com as telas (`docs/alinhamento.md`, "Decisões de Kalebe na S03"): os três selos do desejo, carnê como dívida e as outras.
- O "ok" do amigo no login com Google e nas etapas 13 e 14.

## 6. Avisos

- **Ainda não testado de verdade:** o login com a conta Google e o chat com a Groq. Nos testes, os dois são falsos.
- O tamanho do pedido do chat não foi medido em tokens; conferir com o limite por minuto da Groq ao rodar `apps/server/test/frases-do-chat.md`.
- **Não há mais senha:** antes de publicar esta versão, as chaves do Google precisam estar no `.env` do servidor (`infra/LEIA-ME.md`, passo 9). Sem elas, quem não tem sessão aberta não entra.
- Pouca memória no notebook: rodar um pacote de testes por vez, ou com `--maxWorkers=4`.
- Commits sem `Co-Authored-By`; nenhuma chave nem dado real no repositório.
