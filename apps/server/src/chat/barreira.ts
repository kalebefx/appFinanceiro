// A barreira do texto livre da IA (decisão de 22/12/2026; docs/agente.md, item 5): a instrução pede, e o código
// garante. O texto só sai inteiro, depois de passar por aqui, então um valor partido entre dois pedaços do fluxo
// também é visto. Barra duas coisas: valor em dinheiro (o número oficial é o do cartão) e dizer que fez o que não fez.
//
// Na dúvida entre barrar e deixar passar, um número que pode ser dinheiro é barrado; data, parcelas, contagem e
// nome com número passam. Quem chama troca o texto barrado por uma frase do código.

/** Sem acento, sem negrito e sem caractere invisível, para "R$ **30**" e "r\u200b$ 30" não escaparem. */
function simplificar(texto: string): string {
  return (
    texto
      .normalize('NFKC')
      .replace(/[\p{Cf}*_`~]/gu, '')
      // "é 90" e "dá 90" falam de valor; "15 e 16" e "da 10", não. Sem o acento, seriam iguais.
      .replace(/(?<!\p{L})(é|dá)(?!\p{L})/giu, '$1h')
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
const COM_MOEDA = [
  /\$/,
  /\b(?:BRL|USD|EUR)\b/,
  re(`\\b(?:${NUMERO}|${POR_EXTENSO}) (?:de )?${MOEDA}\\b`),
  // "3x de 90"
  re(`\\b\\d+ ?(?:x|vezes|parcelas|prestacoes) de (?:${NUMERO}|${DEZENAS}|${CENTENAS})\\b`),
];

/** O que tem número e não é dinheiro: sai do texto antes das regras de baixo. */
const SEGUROS = [
  /\b\d{4}-\d{2}(?:-\d{2})?\b/g,
  /\b\d{1,2}\/\d{1,4}(?:\/\d{2,4})?\b/g,
  re(`\\b\\d{1,2} de ${MESES}(?: de \\d{4})?\\b`, 'gi'),
  re(`\\b${MESES} (?:de )?20\\d{2}\\b`, 'gi'),
  /\bdias? \d{1,2}(?:(?:,| e| a| ou| ate) \d{1,2})*\b/gi,
  /\b\d+(?:[.,]\d+)? ?(?:%|por cento\b)/gi,
  /\bcem por cento\b/gi,
  /\b\d+ ?(?:x|vezes|parcelas?|prestacoes|dias?|semanas?|mes|meses|anos?|horas?|h|min|minutos?)\b/gi,
  /\bparcela \d+(?: de \d+)?\b/gi,
  // Sigla de modelo: "RTX 4090", "PS 5". Uma palavra comum em maiúscula não conta.
  /\b(?!TOTAL\b|VALOR\b|SOBRA\b)[A-Z]{2,4}[ -]?\d+\b/g,
];

// Depois destas palavras, até um número pequeno é dinheiro ("gastou 90"), a não ser que conte coisas ("pagou 3 contas").
const FALA_DE_DINHEIRO =
  '(?:gast\\w+|sobr\\w+|cust\\w+|total|valor|livres?|pag\\w+|receb\\w+|dev[eo]\\w*|falt\\w+|econom\\w+|som\\w+|fic\\w+|deu|dah|foi|foram|eh|sao|era|eram)';
const RECHEIO = '(?: (?:de|e|em|uns|umas|cerca|quase|so|mais|menos|torno|foi|foram|deu|ate|com|por|vai|a))*';
const FIM_DO_VALOR =
  '(?=$| ?[.,;:!?)]| (?:n[oa]s?|em|com|d[eoa]s?|a|por|pra|para|e|este|esta|neste|nesta|nesse|nessa|livres?|ate)\\b)';

const SEM_MOEDA = [
  // Com casas de centavo ou ponto de milhar: 19,90 e 1.200.
  /\b\d+[.,]\d{2}\b/,
  /\b\d{1,3}(?:\.\d{3})+\b/,
  // De 100 para cima, menos um ano.
  /\b(?!20[2-9]\d\b)\d{3,}\b/,
  re(`\\b${CENTENAS}\\b(?! (?:desculpas|coisas|vezes)\\b)`),
  re(`\\b${FALA_DE_DINHEIRO}${RECHEIO} (?:${NUMERO}|${DEZENAS})${FIM_DO_VALOR}`),
  re(`\\bde (?:${NUMERO}|${DEZENAS}) (?:para|pra|a|ate) (?:${NUMERO}|${DEZENAS})\\b`),
  // Só o número.
  re(`^\\W*(?:${NUMERO}|${DEZENAS})\\W*$`),
];

export function temValor(texto: string): boolean {
  const simples = simplificar(texto);
  if (COM_MOEDA.some((r) => r.test(simples))) return true;
  const semSeguros = SEGUROS.reduce((t, r) => t.replace(r, '§'), simples);
  return SEM_MOEDA.some((r) => r.test(semSeguros));
}

// ---- Dizer que fez ----

const FEZ =
  'anotei|lancei|registrei|cadastrei|adicionei|inclui|salvei|guardei|gravei|marquei|corrigi|mudei|alterei|atualizei|troquei|dei baixa|criei|coloquei';
const FEITO =
  'anotad[oa]s?|lancad[oa]s?|registrad[oa]s?|cadastrad[oa]s?|adicionad[oa]s?|salv[oa]s?|gravad[oa]s?|corrigid[oa]s?|alterad[oa]s?|atualizad[oa]s?|criad[oa]s?|marcad[oa]s?';
const NUNCA_FAZ = 'apaguei|exclui|removi|tirei|paguei|transferi';
const NUNCA_FEITO = 'apagad[oa]s?|excluid[oa]s?|removid[oa]s?|transferid[oa]s?';
const FAZER =
  'anotar|lancar|registrar|cadastrar|adicionar|salvar|corrigir|mudar|alterar|atualizar|marcar|dar baixa';
const SER = '(?:foi|foram|esta|estao|ficou|ficaram|ja)';
// "Não anotei", "ainda não foi anotado", "nada foi registrado".
const SEM_NEGACAO = '(?<!\\b(?:nao|nem|nunca|nada) (?:foi |foram |esta |o |a |te )?)';
const COMECO = '(?:^|[.!?:;] ?|\\b(?:pronto|ok|certo|sim),? )';

const DIZ_QUE_FEZ = [
  re(`${SEM_NEGACAO}\\b(?:${FEZ})\\b`),
  re(`${SEM_NEGACAO}\\b${SER} (?:ja )?(?:${FEITO})\\b`),
  re(`${COMECO}(?:pronto|prontinho|feito|${FEITO})\\b`),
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

/** Por que o texto não pode sair, ou `null` quando pode. */
export function barrar(texto: string, fez: boolean): 'valor' | 'acao' | null {
  if (temValor(texto)) return 'valor';
  return dizQueFez(texto, fez) ? 'acao' : null;
}
