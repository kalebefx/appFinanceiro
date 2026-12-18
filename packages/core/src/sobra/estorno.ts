import type { LancamentoSobra } from './tipos';

/**
 * RN08: crédito no cartão, sem ligação com uma entrada. Lançamento interpretado, `entra`, com `cartao_id`.
 * O estorno (ou a devolução) não é entrada: desconta o gasto do mês da fatura em que o banco o lança.
 * O crédito que ocupa uma entrada prevista enquanto a pergunta da RN03 não tem resposta conta como ela.
 */
export function ehEstorno(l: LancamentoSobra): boolean {
  return (
    l.estado === 'interpretado' &&
    l.sentido === 'entra' &&
    l.cartao_id !== null &&
    l.entrada_id === null &&
    l.ocupa?.tipo !== 'entrada'
  );
}
