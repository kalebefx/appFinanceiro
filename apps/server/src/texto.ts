// Os caracteres que não aparecem na tela: num nome, enganam quem lê ("\u202e" escreve de trás para a frente); no
// meio de um CPF, escondem o número da máscara. Vale para o que a pessoa escreve, a IA manda e o banco traz.

/** Controle (com a quebra de linha), metade de um par, e o que o Unicode manda não mostrar: largura zero, direção. */
const INVISIVEL = /[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}]/gu;

/**
 * Os invisíveis que fazem parte de um emoji: o que junta (família, bandeira do arco-íris), o que diz "colorido"
 * (o coração vermelho) e as letras escondidas das bandeiras da Inglaterra, da Escócia e do País de Gales.
 */
const DO_EMOJI =
  /(?<=[\p{Extended_Pictographic}\p{Emoji_Modifier}\ufe0f])\u200d(?=\p{Extended_Pictographic})|(?<=\p{Emoji})[\ufe0e\ufe0f]|(?<=\u{1f3f4})[\u{e0030}-\u{e0039}\u{e0061}-\u{e007a}]+\u{e007f}/gu;

export function temInvisivel(texto: string): boolean {
  return texto.replace(DO_EMOJI, '').search(INVISIVEL) >= 0;
}

const INVISIVEL_NO_NUMERO = /(?<=[\d.,/\-–])[\p{Default_Ignorable_Code_Point}]+(?=[\d.,/\-–])/gu;

/** Os números como a pessoa os lê: "１２３" vira "123", e nada escondido entre um dígito e outro. */
export function numerosAVista(texto: string): string {
  return texto.replace(/\p{Nd}/gu, (d) => d.normalize('NFKC')).replace(INVISIVEL_NO_NUMERO, '');
}
