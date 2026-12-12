# Análise do vídeo do Pierre (referência da etapa 5)

Feita em 12/12/2026 para a etapa 5 do `docs/engenharia.md` (protótipo para celular).

- **O que foi visto:** uma gravação de tela de uns 50 segundos do app Pierre (concorrente): a tela inicial, as abas de contas e cartão, a lista de atividades e uma conversa com a IA.
- **Onde fica o vídeo:** só no computador, em `referencias-prototipo/` (está no `.gitignore` e nunca vai para o Git).
- **Dados pessoais:** o vídeo mostra nomes, saldos e números de conta. Nada disso foi anotado aqui.
- **O que Kalebe pediu:** a essência (navegação gostosa, visual bonito, moderno e jovial, transições e movimento), misturada com a nossa identidade só onde combina. Não copiar onde ficam as informações, os blocos, a marca, as cores nem o layout deles.

---

## O que aproveitar (a essência) e como fica no nosso

| # | No Pierre | No nosso protótipo |
|---|---|---|
| 1 | A IA está sempre a um toque: uma pílula "pergunte" flutua acima da barra de baixo. Ao tocar, ela cresce e vira a caixa de escrever, que sobe junto com o teclado. O botão de enviar só acende quando há texto. | O Chat é a primeira aba e a tela de abertura. A caixa de escrever é uma pílula que cresce ao tocar (a mesma peça, sem trocar de tela), e o enviar só ganha cor quando há texto. |
| 2 | A barra de baixo flutua, com cantos bem redondos e fundo de vidro desfocado. | Barra de baixo flutuante com vidro desfocado e a **pílula que desliza** (já aprovada) marcando a aba. Ícone e nome sempre visíveis. |
| 3 | Atrás da saudação há uma mancha de cor viva e desfocada que dá vida ao topo. | **Saiu em 12/12/2026:** Kalebe não gosta de cores em degradê. O topo fica na cor lisa do fundo. |
| 4 | Ao abrir, a tela mostra formas cinzas no lugar do conteúdo (esqueleto) e depois o conteúdo aparece. Nada de tela em branco nem rodinha. | Esqueleto ao abrir as listas e enquanto a IA lê os 3 meses do banco no Começo. Combina com "nunca falhar calado": a pessoa vê que algo está acontecendo. |
| 5 | A IA mostra o que está fazendo ("lendo…"), depois "pensou por X s", e termina a resposta com uma pergunta para seguir a conversa. | A IA mostra o que está olhando ("Olhando seu ano…") e termina com **botões de resposta rápida**, que são mais rápidos que uma pergunta aberta (RF27, RNF07). |
| 6 | Blocos lado a lado, cantos grandes, um número grande por bloco. | O resumo do mês em Lançamentos vira blocos 2 × 2 com número grande. Cantos maiores no app todo (cards de 20 px). |
| 7 | Avisos e ações secundárias sobem numa folha por baixo (bottom sheet). | Novo desejo, Mudar de mês, + Novo e detalhes abrem em folha por baixo, que fecha arrastando para baixo ou tocando fora. |
| 8 | Abas em pílula dentro da tela para trocar o assunto. | Filtros em pílula em Lançamentos (Tudo, Gastos, Fixas, Entradas, A conferir). |
| 9 | Telas internas entram deslizando da direita e saem pela direita ao voltar. | Os cadastros dentro de "Mais" entram da direita; voltar faz o caminho inverso. |
| 10 | Saudação com o nome, em letra grande. Dá um tom pessoal. | Saudação pequena ("Bom dia, Kalebe"); quem ganha destaque é a linha da sobra ("Janeiro: sobram R$ 320"). O número importa mais que o oi. |
| 11 | Gráfico com preenchimento em degradê que brilha. | **Saiu em 12/12/2026** (sem degradê): as barras do Seu ano são de cor lisa, e o mês escolhido fica na cor de destaque. A fita da sobra continua sendo a assinatura. |

Movimento: tudo acima usa desaceleração suave (entra rápido, assenta devagar), sem mola com quique, como foi aprovado em 11/12/2026.

---

## O que ficou de fora e por quê

| No Pierre | Por que não |
|---|---|
| Cores em degradê (manchas no topo, gráfico que brilha, texto e esqueleto com brilho correndo) | Kalebe não gosta (12/12/2026). Tudo em cor lisa; o "carregando" pisca devagar em vez de brilhar. |
| Fundo preto com verde-limão | É a marca deles. Nossa paleta é própria: Kalebe escolheu a A · Caderno em 12/12/2026. |
| "Saída" e valores negativos em vermelho | Vai contra o princípio "sem vermelho de julgamento" (`docs/principios.md`, RF47). |
| Cards de propaganda (cartão, investir, cashback) com fotos | O nosso app não vende nada. Propaganda na tela quebra o caráter calmo e honesto. |
| Mascote e ilustrações em 3D | É a cara deles e não é do nosso mundo (caderninho e envelope guardado). |
| Botão de IA separado na barra **e** pílula flutuante em todas as telas | No nosso, a IA já é a aba Chat, a primeira. Duas portas para o mesmo lugar confundem numa tela pequena. |
| Abas por produto (contas, cartão, investimentos) | O nosso centro é o mês e o "cabe?", não cada conta do banco. |
| Selo "Pro", avatar, banner pedindo segurança ao abrir | Não fazem parte da V01. |
| A ordem das informações, os blocos e o layout da tela inicial | Pedido de Kalebe: pegar a essência, não a cópia. A nossa tela inicial é o Chat. |

**Ideia anotada para depois da V01:** o botão de olho que esconde os valores (bom para abrir o app em público). Não entra agora porque não está nos requisitos.
