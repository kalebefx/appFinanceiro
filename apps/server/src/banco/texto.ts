/**
 * O texto do banco do jeito que as regras comparam (modelo de dados, `regra_aprendida`): sem acento, em
 * maiúsculas e com um espaço só entre as palavras. "Pão  de Açúcar" e "PAO DE ACUCAR" são o mesmo.
 */
export function normalizarTexto(texto: string): string {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase().replace(/\s+/g, ' ').trim();
}
