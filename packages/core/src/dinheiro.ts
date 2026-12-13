// Dinheiro sempre em centavos inteiros (RN01): 0,10 + 0,20 em reais dá erro de vírgula; 10 + 20 dá 30.
export type Centavos = number;

// Reais com milhar opcional ("1.433") ou sem ("1433"), e até 2 casas depois da vírgula.
const FORMATO_REAIS = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/;

// RN01: "19,90" → 1990. A conta é feita no texto, sem passar por número com vírgula.
export function paraCentavos(texto: string): Centavos {
  const limpo = texto.trim().replace(/^R\$/, '').trim();
  const partes = FORMATO_REAIS.exec(limpo);
  if (!partes) {
    throw new Error(`Valor inválido: "${texto}". Use o formato 19,90.`);
  }
  const reais = Number((partes[1] ?? '0').replaceAll('.', ''));
  const centavos = Number((partes[2] ?? '').padEnd(2, '0'));
  const total = reais * 100 + centavos;
  if (!Number.isSafeInteger(total)) {
    throw new Error(`Valor inválido: "${texto}". Número grande demais.`);
  }
  return total;
}

// 143333 → "R$ 1.433,33"; 42000 → "R$ 420"; -5000 → "−R$ 50" (sinal de menos tipográfico).
export function formatarReais(c: Centavos): string {
  if (!Number.isSafeInteger(c)) {
    throw new Error(`Valor em centavos precisa ser inteiro: ${c}.`);
  }
  const absoluto = Math.abs(c);
  const reais = Math.floor(absoluto / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const centavos = absoluto % 100;
  const texto = centavos === 0 ? `R$ ${reais}` : `R$ ${reais},${String(centavos).padStart(2, '0')}`;
  return c < 0 ? `−${texto}` : texto;
}
