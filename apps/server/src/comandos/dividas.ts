// Dívidas (RF18, RF20, RN11; docs/api.md, bloco 5). O corpo fala como a pessoa: o total ou o valor da parcela
// (ou os dois, se fecham), em quantas parcelas e o mês da 1ª. As colunas saem daqui: o total dividido pelo
// `dividirParcelas` do core (os centavos que sobram na 1ª) ou a parcela vezes o número. Os juros (RF19) ficam
// para depois: o `juros_mes_centesimos` no corpo dá VALIDACAO.
import { dividirParcelas, parcelasDe, type Data } from '@appfinanceiro/core';
import { z } from 'zod';
import type { Banco } from '../db/abrir';
import { ErroApi } from '../erros';
import {
  centavos,
  foraDoAlcance,
  MAXIMO_CENTAVOS,
  mes,
  semNumeroDeCartao,
  texto,
  type DefinicaoCadastro,
  type Edicao,
} from './cadastro';
import { MAXIMO_DE_PARCELAS } from './compras-parceladas';
import type { Linha } from './executar';
import { conferirParcelaPaga, mudaValores } from './parcela-paga';

const PARCELAS = `use de 1 a ${MAXIMO_DE_PARCELAS} parcelas`;

/** De 1 (à vista) a 72 parcelas. */
export const parcelas = z
  .number({ error: PARCELAS })
  .int(PARCELAS)
  .min(1, PARCELAS)
  .max(MAXIMO_DE_PARCELAS, PARCELAS);

export const INVALIDO = 'Algum dado não está certo. Confira os campos.';

/** Os valores como a pessoa manda: o total, a parcela ou os dois. */
export interface ValoresPedidos {
  total_centavos?: number | undefined;
  valor_parcela_centavos?: number | undefined;
}

/**
 * As colunas dos valores (RN09, RN11): o total dividido com os centavos que sobram na 1ª, ou a parcela, todas
 * iguais. Os dois juntos só valem quando fecham (R$ 100 em 3x com parcela de R$ 33,33). Os erros vão em `erros`.
 */
export function valoresDasParcelas(
  v: ValoresPedidos,
  n: number,
  erros: Record<string, string>,
): { total_centavos: number; valor_parcela_centavos: number; primeira_parcela_centavos: number } | null {
  if (v.total_centavos !== undefined) {
    if (v.total_centavos < n) {
      erros['total_centavos'] = 'o total precisa dar ao menos 1 centavo por parcela';
      return null;
    }
    const divididas = dividirParcelas(v.total_centavos, n);
    if (
      v.valor_parcela_centavos !== undefined &&
      v.valor_parcela_centavos !== divididas.valor_parcela_centavos
    ) {
      erros['valor_parcela_centavos'] = 'a parcela não fecha com o total: mande só um dos dois';
      return null;
    }
    return { total_centavos: v.total_centavos, ...divididas };
  }
  if (v.valor_parcela_centavos !== undefined) {
    const total = v.valor_parcela_centavos * n;
    if (total > MAXIMO_CENTAVOS) {
      erros['valor_parcela_centavos'] = 'o total passa de R$ 90 bilhões';
      return null;
    }
    return {
      total_centavos: total,
      valor_parcela_centavos: v.valor_parcela_centavos,
      primeira_parcela_centavos: v.valor_parcela_centavos,
    };
  }
  erros['total_centavos'] = 'informe o total ou o valor da parcela';
  return null;
}

/** As parcelas que já têm lançamento valendo: do número da parcela para o `id` do lançamento que a pagou. */
export function parcelasPagas(tx: Banco, divida_id: number): Map<number, number> {
  const pagas = tx.$client
    .prepare(
      `SELECT numero_parcela, id FROM lancamento WHERE divida_id = ? AND estado = 'interpretado' ORDER BY numero_parcela`,
    )
    .raw()
    .all(divida_id) as [number, number][];
  return new Map(pagas);
}

/** As parcelas da dívida (RN11), uma por mês a partir do `primeiro_mes`. */
export function parcelasDaDivida(linha: Linha) {
  return parcelasDe({
    numero_parcelas: linha['numero_parcelas'] as number,
    valor_parcela_centavos: linha['valor_parcela_centavos'] as number,
    primeira_parcela_centavos: linha['primeira_parcela_centavos'] as number,
    primeiro_mes: String(linha['primeiro_mes']),
  });
}

const corpo = z.object({
  pessoa: texto,
  descricao: texto,
  motivo: texto.nullish(),
  numero_parcelas: parcelas,
  total_centavos: centavos.optional(),
  valor_parcela_centavos: centavos.optional(),
  primeiro_mes: mes,
  // Os juros (RF19) ficam para depois: recusados, em vez de ignorados calados.
  juros_mes_centesimos: z
    .never({ error: 'os juros ainda não entram: informe o valor da parcela' })
    .optional(),
});

export type CorpoDivida = z.infer<typeof corpo>;

// O `numero_parcelas` é campo de verdade; qualquer outro "numero" (o do cartão) dá VALIDACAO.
const PERMITIDOS = ['numero_parcelas'] as const;

/** As colunas da dívida, a partir do corpo e, ao editar, do que já está gravado. */
function montarDivida(c: Edicao<CorpoDivida>, atual: Linha | null, tx: Banco, hoje: Data): Linha {
  const erros: Record<string, string> = {};
  const { total_centavos, valor_parcela_centavos, numero_parcelas, ...resto } = c;
  const colunas: Linha = Object.fromEntries(Object.entries(resto).filter(([, v]) => v !== undefined));
  if (c.primeiro_mes !== undefined && foraDoAlcance(c.primeiro_mes, hoje)) {
    erros['primeiro_mes'] = 'use um mês até 10 anos antes ou depois de hoje';
  }

  const n = numero_parcelas ?? (atual?.['numero_parcelas'] as number);
  if (atual === null || mudaValores(atual, c)) {
    // Mudar só o número de parcelas deixaria o total ambíguo: a pessoa diz qual vale.
    const valores = valoresDasParcelas({ total_centavos, valor_parcela_centavos }, n, erros);
    if (valores) Object.assign(colunas, valores, { numero_parcelas: n });
  }
  if (Object.keys(erros).length > 0) throw new ErroApi('VALIDACAO', INVALIDO, erros);

  // Parcela já paga não pode ficar fora da dívida: "Empréstimo (3/2)" não existe.
  const pagas = atual === null ? [] : [...parcelasPagas(tx, atual['id'] as number).keys()];
  if (atual !== null && pagas.length > 0) {
    const maior = Math.max(...pagas);
    if (n < maior) {
      throw new ErroApi(
        'CONFLITO',
        `A parcela ${maior} já foi paga. Use ${maior} parcelas ou mais, ou desfaça o pagamento antes.`,
      );
    }
    conferirParcelaPaga('dívida', atual, colunas, c, 'primeiro_mes');
  }
  return colunas;
}

/** A dívida como a API devolve: as colunas e as parcelas, uma por mês (RN11), cada uma com o lançamento que a pagou. */
function comParcelas(linha: Linha, tx: Banco): Linha {
  const pagas = parcelasPagas(tx, linha['id'] as number);
  return {
    ...linha,
    parcelas: parcelasDaDivida(linha).map((p) => ({
      ...p,
      paga: pagas.has(p.numero),
      lancamento_id: pagas.get(p.numero) ?? null,
    })),
  };
}

export const cadastroDividas: DefinicaoCadastro<CorpoDivida> = {
  recurso: 'dividas',
  tabela: 'divida',
  oQue: 'a dívida',
  esquemaCriar: semNumeroDeCartao(corpo, PERMITIDOS),
  esquemaEditar: semNumeroDeCartao(corpo.partial(), PERMITIDOS),
  colunaNoLancamento: 'divida_id',
  ordem: 'id',
  completar: (c, tx, momento) => montarDivida(c, null, tx, momento.hoje),
  editar: (atual, c, tx, momento) => montarDivida(c, atual, tx, momento.hoje),
  paraApi: comParcelas,
};
