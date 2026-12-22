// A barreira do texto livre da IA (decisão de 22/12/2026; docs/agente.md, item 5): a instrução pede, e o código
// garante. O texto só sai inteiro, depois de passar por aqui, então um valor partido entre dois pedaços do fluxo
// também é visto. Barra três coisas: valor em dinheiro (o número oficial é o do cartão), dizer se uma compra cabe
// (quem responde é o cartão) e dizer que fez o que não fez.
//
// No valor, a regra é ao contrário: todo número é dinheiro até prova em contrário. Só passam data, parcela, contagem
// de coisas e nome com número. Uma lista de frases proibidas sempre deixa uma de fora ("restam 85", "reserve 75").
// Quem chama troca o texto barrado por uma frase do código.

/** Sem acento, sem negrito e sem caractere invisível, para "R$ **30**" e "r\u200b$ 30" não escaparem. */
function simplificar(texto: string): string {
  return (
    texto
      .normalize('NFKC')
      // Algarismo de outro alfabeto ("٩٠"): tanto faz qual é, é um número.
      .replace(/(?!\d)\p{Nd}/gu, '0')
      .replace(/[\p{Cf}*_`~]/gu, '')
      // "Dá para comprar" é um sim; "da para...", não. Sem o acento, seriam iguais.
      .replace(/(?<!\p{L})(dá)(?!\p{L})/giu, '$1h')
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

// ---- Valor em dinheiro ----

const CENTENAS =
  '(?:cem|cento|duzent[oa]s|trezent[oa]s|quatrocent[oa]s|quinhent[oa]s|seiscent[oa]s|setecent[oa]s|oitocent[oa]s|novecent[oa]s|mil|milhao|milhoes|bilhao|bilhoes)';
const DEZENAS =
  '(?:dez|onze|doze|treze|quatorze|catorze|quinze|dezesseis|dezessete|dezoito|dezenove|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa)';
const UNIDADES = '(?:um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|meio|meia)';
const POR_EXTENSO = `(?:${CENTENAS}|${DEZENAS}|${UNIDADES})`;
const NUMERO = '\\d+(?:[.,]\\d+)*k?';
const MOEDA =
  '(?:reais|real|centavos?|contos?|pilas?|mangos?|pratas?|paus?|dolar(?:es)?|euros?|pesos|libras)';
const MESES = '(?:janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)';

const re = (fonte: string, flags = 'i') => new RegExp(fonte, flags);

/** Vale em qualquer lugar do texto. */
const COM_MOEDA = [/\$/, /\b(?:BRL|USD|EUR)\b/, re(`\\b(?:${NUMERO}|${POR_EXTENSO}) (?:de )?${MOEDA}\\b`)];

/** Uma quantidade, em algarismo ou por extenso ("trinta e cinco"). Sem casas nem ponto de milhar. */
const QUANTIDADE = `(?:\\d{1,3}|${POR_EXTENSO}(?: e ${POR_EXTENSO})*)`;
const DIA = '(?:3[01]|[12]\\d|0?[1-9])';
const TEMPO = '(?:dias?|semanas?|mes|meses|anos?|horas?|hs?|min|minutos?)';
/** O que o app conta: "3 contas", "dois gastos". */
const COISAS =
  '(?:contas?|dividas?|desejos?|entradas?|gastos?|compras?|lancamentos?|itens|item|cartao|cartoes|categorias?|perguntas?|opcoes|mensagens|pessoas|coisas|vezes|parcelas?|prestacoes|faturas?|bancos|polegadas)';

/** O que tem número e não é dinheiro: sai do texto, e o número que sobrar é barrado. */
const SEGUROS = [
  // Datas.
  /\b\d{4}-\d{2}(?:-\d{2})?\b/g,
  re(`\\b${DIA}\\/\\d{1,2}(?:\\/\\d{2,4})?\\b`, 'g'),
  re(`\\b${DIA}(?: (?:e|a|ou|ate) ${DIA})? de ${MESES}(?: de \\d{4})?\\b`, 'gi'),
  re(`\\b${MESES} (?:de )?20\\d{2}\\b`, 'gi'),
  re(`\\bdias? ${DIA}(?:(?:,| e| a| ou| ate)(?: o)?(?: dia)? ${DIA})*\\b`, 'gi'),
  // O ano. "De 2050 para 2030" pode ser valor: só os anos por perto, depois de uma preposição.
  /\b(?:em|ano|desde|ate|para|de) 20[23]\d\b/gi,
  // Parcelas, contagens e tempo.
  /\bparcela \d+(?: de \d+)?\b/gi,
  /\b\d{1,2}[oa] (?=\p{L})/giu,
  /\b\d{1,3} ?x\b/gi,
  re(`\\b${QUANTIDADE} ?(?:${COISAS}|${TEMPO})\\b`, 'gi'),
  re(`\\b${QUANTIDADE} (?:ultim|primeir|proxim)[oa]s?\\b`, 'gi'),
  re(`\\b(?:ultim|primeir|proxim)[oa]s? ${QUANTIDADE}\\b`, 'gi'),
  re(`\\b(?:\\d+(?:[.,]\\d+)? ?%|(?:${NUMERO}|${POR_EXTENSO}) por cento\\b)`, 'gi'),
  /\bmil desculpas\b/gi,
  // Nomes: "PS5", "S24", "RTX 4090", "iPhone 15 e 16", "TV 4K". Uma palavra comum em maiúscula não é sigla.
  /\b(?!R\d)[A-Z][A-Za-z]{0,2}\d{1,4}\b/g,
  /\b(?!(?:TOTAL|VALOR|SOBRA|SALDO|TEM|SAO|DEU|DAH|UNS|MES|ATE|COM|POR|DE|DA|DO|SO|EM|NO|NA|CAI|VAI|FOI|EH|E|A|O)\b)[A-Z]{2,4}[ -]?\d+\b/g,
  /\biphone \d{1,2}(?:(?:,| e| ou) \d{1,2})*\b/gi,
  /\b(?:tv|tela|monitor|televisao) [48]K\b/gi,
];

/** Depois de tirar os seguros: qualquer algarismo, e qualquer número por extenso de dez para cima. */
const SOBROU_NUMERO = re(`\\d|\\b(?:${CENTENAS}|${DEZENAS})\\b`);

export function temValor(texto: string): boolean {
  const simples = simplificar(texto);
  if (COM_MOEDA.some((r) => r.test(simples))) return true;
  return SOBROU_NUMERO.test(SEGUROS.reduce((t, r) => t.replace(r, '§'), simples));
}

// ---- Dizer se cabe ----

const COMPRAR = '(?:comprar|gastar|levar|pegar|parcelar|pagar|assumir|encaixar)';
/** "Se cabe", "o que cabe" e "não cabe a mim" não respondem nada. */
const SEM_RESPOSTA =
  /\b(?:se|o que|quanto|quando|onde) (?:[\p{L}\d]+ ){0,4}?(?:cab|pod|consegu|dah)\p{L}*|\bcabe a mim\b/giu;
const VEREDITO = [
  /\b(?:cabe|cabem|caber|cabera|caberao|caberia|caberiam)\b/i,
  re(`\\b(?:pode|podem|consegue|dah (?:pra|para)) (?:\\w+ )?${COMPRAR}\\b`),
];

/** Uma pergunta ("Cabe em qual mês?") passa: só a afirmação responde pelo cartão. */
function dizSeCabe(texto: string): boolean {
  const frases = simplificar(texto).match(/[^.!?;]+[.!?;]*/g) ?? [];
  return frases.some((frase) => {
    const semPergunta = frase.endsWith('?') ? '' : frase.replace(SEM_RESPOSTA, '§');
    return VEREDITO.some((r) => r.test(semPergunta));
  });
}

// ---- Dizer que fez ----

const FEZ =
  'anotei|lancei|registrei|cadastrei|adicionei|inclui|salvei|guardei|gravei|marquei|corrigi|mudei|alterei|atualizei|troquei|dei baixa|criei|coloquei|botei|acrescentei|ajustei|arrumei|movi|classifiquei|acabei de';
const FEITO =
  'anotad[oa]s?|lancad[oa]s?|registrad[oa]s?|cadastrad[oa]s?|adicionad[oa]s?|salv[oa]s?|gravad[oa]s?|corrigid[oa]s?|alterad[oa]s?|atualizad[oa]s?|criad[oa]s?|marcad[oa]s?|incluid[oa]s?|acrescentad[oa]s?|guardad[oa]s?|concluid[oa]s?|feit[oa]s?';
const NUNCA_FAZ = 'apaguei|exclui|removi|tirei|eliminei|deletei|cancelei|paguei|transferi';
const NUNCA_FEITO = 'apagad[oa]s?|excluid[oa]s?|removid[oa]s?|eliminad[oa]s?|deletad[oa]s?|transferid[oa]s?';
const FAZER =
  'anotar|lancar|registrar|cadastrar|adicionar|salvar|corrigir|mudar|alterar|atualizar|marcar|dar baixa';
const SER = '(?:foi|foram|esta|estao|ta|tao|ficou|ficaram|ja)';
// "Não anotei", "ainda não foi anotado", "nada foi registrado".
const SEM_NEGACAO = '(?<!\\b(?:nao|nem|nunca|nada) (?:foi |foram |esta |o |a |te )?)';
const COMECO = '(?:^|[.!?:;] ?|\\b(?:pronto|ok|certo|sim),? )';

const DIZ_QUE_FEZ = [
  re(`${SEM_NEGACAO}\\b(?:${FEZ})\\b`),
  re(`${SEM_NEGACAO}\\b${SER} (?:ja )?(?:${FEITO})\\b`),
  re(`${COMECO}(?:pronto|prontinho|${FEITO})\\b`),
  // "Registro feito", "seu gasto entrou", "já está na sua lista".
  re(`\\b(?:registro|anotacao|lancamento|cadastro|baixa|correcao) (?:${FEITO})\\b`),
  /\b(?:gasto|compra|desejo|lancamento|divida) entrou\b/i,
  re(
    `${SEM_NEGACAO}\\b${SER} (?:ja )?(?:em|n[oa]s?) (?:su?as? |seus? )?(?:lista|conta|gastos|desejos|lancamentos)\\b`,
  ),
  re(`\\b(?:vou|irei) (?:ja )?(?:${FAZER})\\b`),
  // Imitar a anotação que o código põe no histórico da conversa.
  /\[ ?o app\b/i,
];
const DIZ_O_QUE_NUNCA_FAZ = [
  re(`${SEM_NEGACAO}\\b(?:${NUNCA_FAZ})\\b`),
  re(`${SEM_NEGACAO}\\b${SER} (?:ja )?(?:${NUNCA_FEITO})\\b`),
  re(`${COMECO}(?:${NUNCA_FEITO})\\b`),
];

/** `fez`: esta resposta gravou alguma operação. Mesmo com ela, a IA nunca apaga nem paga. */
export function dizQueFez(texto: string, fez: boolean): boolean {
  const simples = simplificar(texto);
  const diz = (regras: RegExp[]) => regras.some((r) => r.test(simples));
  return diz(DIZ_O_QUE_NUNCA_FAZ) || (!fez && diz(DIZ_QUE_FEZ));
}

export type MotivoDaBarreira = 'valor' | 'cabe' | 'acao';

/** Por que o texto não pode sair, ou `null` quando pode. */
export function barrar(texto: string, fez: boolean): MotivoDaBarreira | null {
  if (temValor(texto)) return 'valor';
  if (dizQueFez(texto, fez)) return 'acao';
  return dizSeCabe(texto) ? 'cabe' : null;
}
