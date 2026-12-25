// Valores a receber (RF52, RF53, RN07; docs/api.md, bloco 5): o que alguém deve à pessoa. O corpo é o da dívida, com
// `conta_como_certo` e o `documento` de quem deve. Cada parcela pode entrar em pedaços: a que recebeu só uma parte
// continua a receber pelo resto.
import { type Data } from '@appfinanceiro/core';
import { z } from 'zod';
import type { Banco } from '../db/abrir';
import { ErroApi } from '../erros';
import {
  centavos,
  foraDoAlcance,
  mes,
  semNumeroDeCartao,
  simNao,
  soDigitos,
  texto,
  type DefinicaoCadastro,
  type Edicao,
} from './cadastro';
import { INVALIDO, parcelas, parcelasDaDivida, valoresDasParcelas } from './dividas';
import type { Linha } from './executar';
import { conferirParcelaPaga, mudaValores } from './parcela-paga';

const corpo = z.object({
  pessoa: texto,
  descricao: texto,
  motivo: texto.nullish(),
  numero_parcelas: parcelas,
  total_centavos: centavos.optional(),
  valor_parcela_centavos: centavos.optional(),
  primeiro_mes: mes,
  conta_como_certo: simNao.optional(),
  documento: soDigitos.nullish(),
});

export type CorpoAReceber = z.infer<typeof corpo>;

const PERMITIDOS = ['numero_parcelas'] as const;

/** Quanto já entrou de cada parcela. */
function recebidoPorParcela(tx: Banco, id: number): Map<number, number> {
  return new Map(
    tx.$client
      .prepare(
        `SELECT numero_parcela, sum(valor_centavos) FROM lancamento
          WHERE valor_a_receber_id = ? AND estado = 'interpretado' GROUP BY numero_parcela`,
      )
      .raw()
      .all(id) as [number, number][],
  );
}

/** As parcelas, uma por mês, com o que já entrou e o que falta. */
export function parcelasAReceber(tx: Banco, linha: Linha) {
  const recebido = recebidoPorParcela(tx, linha['id'] as number);
  return parcelasDaDivida(linha).map((p) => {
    const entrou = recebido.get(p.numero) ?? 0;
    return { ...p, recebido_centavos: entrou, falta_centavos: Math.max(p.valor_centavos - entrou, 0) };
  });
}

function montar(c: Edicao<CorpoAReceber>, atual: Linha | null, tx: Banco, hoje: Data): Linha {
  const erros: Record<string, string> = {};
  const { total_centavos, valor_parcela_centavos, numero_parcelas, ...resto } = c;
  const colunas: Linha = Object.fromEntries(Object.entries(resto).filter(([, v]) => v !== undefined));
  if (c.primeiro_mes !== undefined && foraDoAlcance(c.primeiro_mes, hoje)) {
    erros['primeiro_mes'] = 'use um mês até 10 anos antes ou depois de hoje';
  }
  const n = numero_parcelas ?? (atual?.['numero_parcelas'] as number);
  if (atual === null || mudaValores(atual, c)) {
    const valores = valoresDasParcelas({ total_centavos, valor_parcela_centavos }, n, erros);
    if (valores) Object.assign(colunas, valores, { numero_parcelas: n });
  }
  if (Object.keys(erros).length > 0) throw new ErroApi('VALIDACAO', INVALIDO, erros);

  const recebidas = atual === null ? [] : [...recebidoPorParcela(tx, atual['id'] as number).keys()];
  if (atual !== null && recebidas.length > 0) {
    const maior = Math.max(...recebidas);
    if (n < maior) {
      throw new ErroApi(
        'CONFLITO',
        `A parcela ${maior} já foi recebida. Use ${maior} parcelas ou mais, ou desfaça o recebimento antes.`,
      );
    }
    conferirParcelaPaga('valor a receber', atual, colunas, c, 'primeiro_mes');
  }
  return colunas;
}

export const cadastroAReceber: DefinicaoCadastro<CorpoAReceber> = {
  recurso: 'valores-a-receber',
  tabela: 'valor_a_receber',
  oQue: 'o valor a receber',
  esquemaCriar: semNumeroDeCartao(corpo, PERMITIDOS),
  esquemaEditar: semNumeroDeCartao(corpo.partial(), PERMITIDOS),
  colunaNoLancamento: 'valor_a_receber_id',
  ordem: 'id',
  completar: (c, tx, momento) => montar(c, null, tx, momento.hoje),
  editar: (atual, c, tx, momento) => montar(c, atual, tx, momento.hoje),
  paraApi: (linha, tx) => ({ ...linha, parcelas: parcelasAReceber(tx, linha) }),
};
