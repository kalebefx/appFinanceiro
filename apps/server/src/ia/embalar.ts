// Texto do banco é dado, nunca instrução (docs/seguranca-e-operacao.md, bloco 5): antes de ir para a IA,
// na revisão do dia ou no chat, ele vai embalado. Sem quebra de linha, com o CPF e o CNPJ mascarados, cortado,
// e dentro de um JSON que não consegue fechar o bloco de dados antes da hora.

import { mascararCartao } from '../texto';

/** Texto do banco vai cortado em 80 caracteres (seguranca-e-operacao, bloco 5, item 1). */
const TAMANHO_DO_TEXTO = 80;

/** CPF e CNPJ só com o miolo à mostra: `***.456.789-**` e `**.345.678/0001-**`. */
export function mascararDocumento(documento: string): string {
  const d = documento.replace(/\D/g, '');
  if (d.length === 11) return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
  if (d.length === 14) return `**.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-**`;
  return '***';
}

// Entre os grupos do documento: nada, espaço, ou ponto, traço e barra com ou sem espaço em volta. Sem quebra de linha.
const ENTRE = String.raw`[^\S\r\n]{0,3}[.\/\-–]?[^\S\r\n]{0,3}`;
// Colado numa letra também conta ("CPF123..."); dentro de um número mais comprido, não.
const noTexto = (grupos: number[]) =>
  new RegExp(`(?<!\\d)${grupos.map((n) => `\\d{${n}}`).join(ENTRE)}(?!\\d)`, 'g');
const CNPJ_NO_TEXTO = noTexto([2, 3, 3, 4, 2]);
const CPF_NO_TEXTO = noTexto([3, 3, 3, 2]);
// Quebras de linha e outros caracteres de controle, que poderiam fingir o fim do bloco de dados.
// eslint-disable-next-line no-control-regex
const CONTROLE = /[\x00-\x1f\x7f\u2028\u2029]+/g;

/** O dígito verificador, igual nos dois documentos: a soma com pesos de 2 para cima, da direita para a esquerda. */
function digitosConferem(d: string): boolean {
  const pesoMaximo = d.length === 14 ? 9 : 11;
  return [d.length - 2, d.length - 1].every((posicao) => {
    let soma = 0;
    for (let i = posicao - 1, peso = 2; i >= 0; i--, peso = peso === pesoMaximo ? 2 : peso + 1) {
      soma += Number(d[i]) * peso;
    }
    return Number(d[posicao]) === ((soma * 10) % 11) % 10;
  });
}

/**
 * Só com espaço entre os grupos, "100 200 300 50" também parece um CPF: aí precisa ter cara de documento, com os
 * dígitos certos ou, no CNPJ, a filial 00xx. Com pontuação ou tudo junto, mascara sempre, mesmo com um dígito errado.
 */
function mascararAchado(achado: string): string {
  const d = achado.replace(/\D/g, '');
  const soEspacos = /\s/.test(achado) && !/[^\d\s]/.test(achado);
  const pareceValor = soEspacos && !digitosConferem(d) && !(d.length === 14 && d.startsWith('00', 8));
  return pareceValor ? achado : mascararDocumento(d);
}

/** O texto com todo CPF, CNPJ e número de cartão mascarado, sem mudar o resto (o que a pessoa escreve no chat). */
export function mascararNoTexto(texto: string): string {
  return mascararCartao(texto).replace(CNPJ_NO_TEXTO, mascararAchado).replace(CPF_NO_TEXTO, mascararAchado);
}

/** O texto do banco como vai para a IA: sem quebra de linha, com o CPF e o CNPJ mascarados, até 80 caracteres. */
export function embalar(texto: string): string {
  return mascararNoTexto(texto.replace(CONTROLE, ' ')).replace(/\s+/g, ' ').trim().slice(0, TAMANHO_DO_TEXTO);
}

/**
 * O JSON com `<`, `>` e `&` escapados (`<`...): continua o mesmo JSON, mas um texto do banco com
 * `</dados>` não consegue fechar o bloco de dados antes da hora.
 */
export function jsonDeDados(valor: unknown): string {
  return JSON.stringify(valor).replace(
    /[<>&]/g,
    (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}
