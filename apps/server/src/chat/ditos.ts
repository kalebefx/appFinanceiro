// O que a pessoa disse na conversa (RNF03): os valores, as quantidades e as palavras. A IA lê a frase, mas quem
// confere é o código: um valor que a pessoa não escreveu não é gravado sem ela confirmar (`acoes.ts`). Aqui só
// entra texto da pessoa, nunca o do banco nem o da própria IA.
import { numerosAVista } from '../texto';

export interface Ditos {
  /** Em centavos. "Trinta e cinco e cinquenta" pode ser um valor (35,50) ou dois (35 e 50): entram os três. */
  valores: ReadonlySet<number>;
  /** Todo número inteiro da frase, também o de "3x", que não é dinheiro. */
  quantidades: ReadonlySet<number>;
  /** Sem acento e em minúsculas. */
  palavras: ReadonlySet<string>;
}

const DEZENAS = palavras(
  'vinte trinta quarenta cinquenta sessenta setenta oitenta noventa',
  (i) => 20 + i * 10,
);
const DE_10_A_19 = {
  ...palavras('dez onze doze treze quatorze quinze dezesseis dezessete dezoito dezenove', (i) => 10 + i),
  catorze: 14,
};
const UNIDADES = {
  ...palavras('um dois tres quatro cinco seis sete oito nove', (i) => i + 1),
  uma: 1,
  duas: 2,
};
const CENTENAS = {
  cem: 100,
  cento: 100,
  ...palavras(
    'duzentos trezentos quatrocentos quinhentos seiscentos setecentos oitocentos novecentos',
    (i) => 200 + i * 100,
  ),
};
const MULTIPLICADORES: Record<string, number> = { mil: 1000, k: 1000, milhao: 1e6, milhoes: 1e6, mi: 1e6 };
const REAIS = /^(?:reais|real|contos?|pilas?|mangos?|pratas?|paus?)$/;
const CENTAVOS = /^centavos?$/;
/** Depois destas, o número conta parcelas, horas ou uma parte: não é dinheiro. */
const NAO_E_DINHEIRO = /^(?:x|vez|vezes|parcelas?|prestacoes|h|hs|horas?|%)$/;

function palavras(lista: string, valor: (i: number) => number): Record<string, number> {
  return Object.fromEntries(lista.split(' ').map((p, i) => [p, valor(i)]));
}

const semAcento = (t: string) => numerosAVista(t).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Datas e nomes com número ("PS5"), que saem antes. O "rs30" é dinheiro. */
const FORA =
  /\d{4}-\d{2}(?:-\d{2})?|\d{1,2}\/\d{1,4}(?:\/\d{2,4})?|\bdias? \d{1,2}\b|\b(?!rs?\d)\p{L}+\d[\p{L}\d]*/gu;
const PEDACO = /\d+(?:[.,]\d+)*|\p{L}+|%/gu;

/** "1.234,56", "1.000", "30,50" e "30.5": o ponto e a vírgula com três casas depois separam o milhar. */
function lerAlgarismos(t: string): number {
  const [, inteiro = '', casas = ''] = /^(\d{1,3}(?:[.,]\d{3})+|\d+)(?:[.,](\d{1,2}))?$/.exec(t) ?? [];
  return inteiro ? Number(`${inteiro.replace(/\D/g, '')}.${casas || '0'}`) : NaN;
}

interface Lido {
  valor: number;
  /** Onde continua a leitura. */
  fim: number;
}

/** Um número a partir da posição `i`: "2 mil e quinhentos", "cento e vinte", "30,50". */
function lerNumero(p: string[], i: number): Lido | null {
  // "Mil" sozinho vale 1 mil.
  const grupo =
    MULTIPLICADORES[p[i] ?? ''] !== undefined && p[i] === 'mil' ? { valor: 1, fim: i } : lerGrupo(p, i);
  if (!grupo) return null;
  const vezes = MULTIPLICADORES[p[grupo.fim] ?? ''];
  if (vezes === undefined) return grupo;
  const valor = grupo.valor * vezes;
  const fim = grupo.fim + 1;
  // O resto tem de ser menor que o multiplicador: "dois mil e quinhentos" é um; "mil e dois mil", dois números.
  const resto = lerNumero(p, p[fim] === 'e' ? fim + 1 : fim);
  const junto = p[fim] === 'e' || (resto !== null && !/^\d/.test(p[fim] ?? ''));
  return resto && junto && resto.valor < vezes && Number.isInteger(resto.valor)
    ? { valor: valor + resto.valor, fim: resto.fim }
    : { valor, fim };
}

/** Um grupo de até três casas por extenso, ou um número em algarismos. */
function lerGrupo(p: string[], i: number): Lido | null {
  const primeira = p[i] ?? '';
  if (/^\d/.test(primeira)) {
    const valor = lerAlgarismos(primeira);
    return Number.isNaN(valor) ? null : { valor, fim: i + 1 };
  }
  let valor = 0;
  let fim = i;
  for (const tabela of [CENTENAS, DEZENAS, { ...DE_10_A_19, ...UNIDADES }]) {
    const aqui = fim > i && p[fim] === 'e' ? fim + 1 : fim;
    const achado = (tabela as Record<string, number>)[p[aqui] ?? ''];
    // "Trinta e doze" são dois números.
    if (achado === undefined || (valor % 100 !== 0 && achado >= 10)) continue;
    valor += achado;
    fim = aqui + 1;
  }
  return fim > i ? { valor, fim } : null;
}

function lerTexto(texto: string, valores: Set<number>, quantidades: Set<number>): void {
  const p = semAcento(texto).replace(FORA, ' § ').match(PEDACO) ?? [];
  const guardar = (reais: number) => {
    const centavos = Math.round(reais * 100);
    if (centavos > 0) valores.add(centavos);
  };
  let i = 0;
  /** O número logo antes, se o de agora puder ser os centavos dele: "35 e 50", "35 reais e 50". */
  let antes: { valor: number; fim: number } | null = null;
  while (i < p.length) {
    const lido = lerNumero(p, i);
    if (!lido) {
      i++;
      continue;
    }
    const { valor, fim } = lido;
    const depois = p[fim] ?? '';
    if (Number.isInteger(valor)) quantidades.add(valor);
    // "Um café", "uma pizza": o artigo só é valor com a moeda.
    const artigo =
      fim === i + 1 && /^uma?$/.test(p[i] ?? '') && !REAIS.test(depois) && !CENTAVOS.test(depois);
    if (!NAO_E_DINHEIRO.test(depois) && !artigo) {
      guardar(CENTAVOS.test(depois) ? valor / 100 : valor);
      const saoCentavos = antes !== null && p[antes.fim] === 'e' && antes.fim + 1 === i;
      if (antes && saoCentavos && valor < 100 && Number.isInteger(valor)) guardar(antes.valor + valor / 100);
    }
    antes = Number.isInteger(valor) && !artigo ? { valor, fim: REAIS.test(depois) ? fim + 1 : fim } : null;
    i = fim;
  }
}

/** Cada texto é lido sozinho: o fim de uma mensagem não se junta com o começo da outra. */
export function lerDitos(textos: readonly string[]): Ditos {
  const valores = new Set<number>();
  const quantidades = new Set<number>();
  for (const texto of textos) lerTexto(texto, valores, quantidades);
  return { valores, quantidades, palavras: new Set(textos.flatMap(palavrasDe)) };
}

const palavrasDe = (texto: string) => semAcento(texto).match(/[\p{L}\d]{3,}/gu) ?? [];

/**
 * A pessoa disse este valor? Com parcelas, vale também a conta que o código faz: "3x de 50" dá a parcela (50) e o
 * total (150), e "100 em 3x" dá a parcela de 33,33. O número de parcelas também tem de ter sido dito: 30 em 72
 * vezes que ninguém falou seria uma dívida de 2.160.
 */
export function valorFoiDito(ditos: Ditos, centavos: number, parcelas = 1): boolean {
  if (parcelas > 1 && !ditos.quantidades.has(parcelas)) return false;
  if (ditos.valores.has(centavos)) return true;
  if (parcelas <= 1) return false;
  return [...ditos.valores].some(
    (dito) => dito * parcelas === centavos || Math.abs(centavos * parcelas - dito) < parcelas,
  );
}

/** Ao menos uma palavra do nome saiu da boca da pessoa. */
export function nomeFoiDito(ditos: Ditos, nome: string): boolean {
  return palavrasDe(nome).some((p) => ditos.palavras.has(p));
}
