// O texto que vem de fora (a pessoa, a IA, o banco) antes de ser gravado ou mandado para a IA: o que não aparece na
// tela e o número de cartão.

// ---- O que não aparece na tela ----
//
// Num nome, engana quem lê ("\u202e" escreve de trás para a frente); no meio de um CPF, esconde o número da máscara.

/** Controle (com a quebra de linha) e separador de linha: no lugar deles cabe um espaço. */
const CONTROLE = String.raw`[\p{Cc}\p{Zl}\p{Zp}]`;
/** Metade de um par, e o que o Unicode manda não mostrar: largura zero, direção do texto. */
const SEM_DESENHO = String.raw`[\p{Cs}\p{Default_Ignorable_Code_Point}]`;
/**
 * Os invisíveis que fazem parte de um emoji: o que junta (família, bandeira do arco-íris), o que diz "colorido"
 * (o coração vermelho) e as letras escondidas das bandeiras da Inglaterra, da Escócia e do País de Gales.
 */
const DO_EMOJI = String.raw`(?<=[\p{Extended_Pictographic}\p{Emoji_Modifier}\ufe0f])\u200d(?=\p{Extended_Pictographic})|(?<=\p{Emoji})[\ufe0e\ufe0f]|(?<=\u{1f3f4})[\u{e0030}-\u{e0039}\u{e0061}-\u{e007a}]+\u{e007f}`;
const INVISIVEL = new RegExp(`(${DO_EMOJI})|(${CONTROLE})|${SEM_DESENHO}`, 'gu');

/** O texto sem o que não aparece: o emoji composto fica inteiro. */
export function semInvisivel(texto: string): string {
  return texto.replace(
    INVISIVEL,
    (_, doEmoji?: string, controle?: string) => doEmoji ?? (controle ? ' ' : ''),
  );
}

export function temInvisivel(texto: string): boolean {
  return semInvisivel(texto) !== texto;
}

const INVISIVEL_NO_NUMERO = /(?<=[\d\s.,/\-–])\p{Default_Ignorable_Code_Point}+(?=[\d\s.,/\-–])/gu;

/** Os números como a pessoa os lê: "１２３" vira "123", e nada escondido entre um dígito e outro. */
export function numerosAVista(texto: string): string {
  return texto.replace(/\p{Nd}/gu, (d) => d.normalize('NFKC')).replace(INVISIVEL_NO_NUMERO, '');
}

// ---- O número do cartão (RF16) ----

const S = String.raw`(?:[^\S\r\n]|[.\-–])`;
/** Tudo junto, ou nos grupos impressos no cartão: 4-4-4-4 e, no Amex, 4-6-5. */
const NO_FORMATO = new RegExp(
  String.raw`(?<!\d)(?:\d{13,19}|\d{4}(?:${S}{1,3}\d{4}){3}|\d{4}${S}{1,3}\d{6}${S}{1,3}\d{4,5})(?!\d)`,
  'g',
);
/** Em outros grupos ("41111111 11111111"), só quando a sequência inteira é o cartão. */
const EM_GRUPOS = new RegExp(String.raw`(?<!\d)\d{4,}(?:${S}{1,3}\d+)+(?!\d)`, 'g');
const CVV =
  /\b(cvv2?|cvc2?|c[óo]d(?:igo|\.)?\s*(?:de\s*)?seg(?:uran[çc]a|\.)?)([^\d\n]{0,15})\d{3,4}(?!\d)/giu;
/** Sem dizer que é o CVV, mas logo depois do cartão: com a validade no meio, ou no fim da frase. */
const CVV_AO_LADO = new RegExp(
  String.raw`(\*{4}) {1,3}(?:\d{2}/\d{2,4} {1,3}\d{3,4}(?!\d)|\d{3,4}(?=\s*(?:$|\n|[.,;:!?](?!\d))))`,
  'g',
);

/** Tem o tamanho, o começo e a conta (Luhn) de um cartão? Sem isso, um código ou um telefone seria apagado à toa. */
function ehCartao(d: string): boolean {
  const comeco = d.length === 13 ? /^4/ : d.length <= 15 ? /^3/ : /^[2-6]/;
  if (d.length < 13 || d.length > 19 || !comeco.test(d)) return false;
  // 14 dígitos com a filial 000x é um CNPJ.
  if (d.length === 14 && d.startsWith('000', 8)) return false;
  let soma = 0;
  for (let i = 0; i < d.length; i++) {
    const n = Number(d[d.length - 1 - i]) * (i % 2 === 1 ? 2 : 1);
    soma += n > 9 ? n - 9 : n;
  }
  return soma % 10 === 0;
}

/** O texto sem o número do cartão e sem o código de segurança: nenhum dos dois é gravado nem vai para a IA. */
export function mascararCartao(texto: string): string {
  const trocar = (achado: string) => (ehCartao(achado.replace(/\D/g, '')) ? '****' : achado);
  return numerosAVista(texto)
    .replace(NO_FORMATO, trocar)
    .replace(EM_GRUPOS, trocar)
    .replace(CVV, '$1$2***')
    .replace(CVV_AO_LADO, '$1 ***');
}

/** O texto do banco como a pessoa o lê: sem número de cartão e sem o que não aparece na tela. */
export function limparTextoDoBanco(texto: unknown): string {
  return typeof texto === 'string' ? mascararCartao(semInvisivel(texto)).replace(/ {2,}/g, ' ').trim() : '';
}
