// Texto do banco é dado, nunca instrução (docs/seguranca-e-operacao.md, bloco 5): antes de ir para a IA,
// na revisão do dia ou no chat, ele vai embalado. Sem quebra de linha, com o CPF e o CNPJ mascarados, cortado,
// e dentro de um JSON que não consegue fechar o bloco de dados antes da hora.

/** Texto do banco vai cortado em 80 caracteres (seguranca-e-operacao, bloco 5, item 1). */
const TAMANHO_DO_TEXTO = 80;

/** CPF e CNPJ só com o miolo à mostra: `***.456.789-**` e `**.345.678/0001-**`. */
export function mascararDocumento(documento: string): string {
  const d = documento.replace(/\D/g, '');
  if (d.length === 11) return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
  if (d.length === 14) return `**.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-**`;
  return '***';
}

const CNPJ_NO_TEXTO = /\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g;
// Quebras de linha e outros caracteres de controle, que poderiam fingir o fim do bloco de dados.
// eslint-disable-next-line no-control-regex
const CONTROLE = /[\x00-\x1f\x7f\u2028\u2029]+/g;
const CPF_NO_TEXTO = /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g;

/** O texto com todo CPF e CNPJ mascarado, sem mudar o resto (o que a pessoa escreve no chat). */
export function mascararNoTexto(texto: string): string {
  return texto.replace(CNPJ_NO_TEXTO, mascararDocumento).replace(CPF_NO_TEXTO, mascararDocumento);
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
