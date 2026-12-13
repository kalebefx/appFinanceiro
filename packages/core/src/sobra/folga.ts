import type { Centavos } from '../dinheiro';
import type { AjusteSobra, Situacao } from './tipos';

// RN13: folga = porcentagem das entradas certas (5% por padrão), nunca abaixo da mínima (R$ 50 por padrão).
// A porcentagem vem em centésimos de ponto: 500 = 5%.
export function calcularFolga(entradasCertas: Centavos, ajuste: AjusteSobra): Centavos {
  const pelaPorcentagem = Math.round((entradasCertas * ajuste.folga_pct_centesimos) / 10000);
  return Math.max(pelaPorcentagem, ajuste.folga_minima_centavos);
}

// RN13: livre ≥ folga → cabe; 0 ≤ livre < folga → apertado; livre < 0 → negativo.
export function situacaoDoMes(livre: Centavos, folga: Centavos): Situacao {
  if (livre < 0) return 'negativo';
  if (livre < folga) return 'apertado';
  return 'cabe';
}
