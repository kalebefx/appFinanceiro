// Editar o que já tem parcela paga (RN09, RN11). A parcela paga conta pelo valor real, no mês dela, e a edição só
// alcança as previstas: mudar o total de R$ 300 para R$ 600 com R$ 100 pagos deixaria R$ 500 na conta, e mudar o mês
// da 1ª levaria a paga para outro mês. Por isso, com parcela paga, os valores e o mês não mudam.
import type { Banco } from '../db/abrir';
import { ErroApi } from '../erros';
import type { Linha } from './executar';

/** Os valores como a pessoa manda na edição. */
interface ValoresDaEdicao {
  numero_parcelas?: number | undefined;
  total_centavos?: number | undefined;
  valor_parcela_centavos?: number | undefined;
}

function totalDe(linha: Linha): number {
  const n = linha['numero_parcelas'] as number;
  return (
    (linha['primeira_parcela_centavos'] as number) + (linha['valor_parcela_centavos'] as number) * (n - 1)
  );
}

const mudou = (novo: unknown, atual: unknown) => novo !== undefined && novo !== atual;

/**
 * Algum valor veio diferente do gravado? O formulário manda todos os campos, e o mesmo valor não é mudança: refazer a
 * conta pela parcela de R$ 33,33 tiraria o centavo que sobra na 1ª.
 */
export function mudaValores(atual: Linha, v: ValoresDaEdicao): boolean {
  return (
    mudou(v.numero_parcelas, atual['numero_parcelas']) ||
    mudou(v.total_centavos, totalDe(atual)) ||
    mudou(v.valor_parcela_centavos, atual['valor_parcela_centavos'])
  );
}

/**
 * Com parcela paga, `colunas` não pode mudar o valor das parcelas nem o mês da 1ª: `VALIDACAO` no campo que veio
 * diferente. Uma parcela a mais ou a menos, com o mesmo valor, pode.
 */
export function conferirParcelaPaga(
  oQue: 'dívida' | 'compra' | 'valor a receber',
  atual: Linha,
  colunas: Linha,
  v: ValoresDaEdicao,
  campoDoMes: 'primeiro_mes' | 'data_compra',
): void {
  const campos: string[] = [];
  if (
    mudou(colunas['valor_parcela_centavos'], atual['valor_parcela_centavos']) ||
    mudou(colunas['primeira_parcela_centavos'], atual['primeira_parcela_centavos'])
  ) {
    if (mudou(v.total_centavos, totalDe(atual))) campos.push('total_centavos');
    else if (mudou(v.valor_parcela_centavos, atual['valor_parcela_centavos']))
      campos.push('valor_parcela_centavos');
    else campos.push('numero_parcelas');
  }
  if (mudou(colunas['primeiro_mes'], atual['primeiro_mes'])) campos.push(campoDoMes);
  if (campos.length === 0) return;
  const frase =
    oQue === 'valor a receber'
      ? 'Já tem parcela recebida. Para mudar isso, exclua e cadastre só o que falta: o que entrou continua anotado.'
      : `Já tem parcela paga. Para mudar isso, exclua esta ${oQue} e cadastre só o que falta: o que foi pago continua anotado.`;
  throw new ErroApi('VALIDACAO', frase, Object.fromEntries(campos.map((c) => [c, frase])));
}

/** As parcelas que já têm lançamento valendo: do número da parcela para o `id` do lançamento que a pagou. */
export function parcelasPagas(
  tx: Banco,
  id: number,
  coluna: 'divida_id' | 'compra_parcelada_id' = 'divida_id',
): Map<number, number> {
  const pagas = tx.$client
    .prepare(
      `SELECT numero_parcela, id FROM lancamento WHERE ${coluna} = ? AND estado = 'interpretado' ORDER BY numero_parcela`,
    )
    .raw()
    .all(id) as [number, number][];
  return new Map(pagas);
}
