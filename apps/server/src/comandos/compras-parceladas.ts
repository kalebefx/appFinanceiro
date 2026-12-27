// Compras parceladas (RF14, RN08, RN09; docs/api.md, bloco 5). O corpo fala como a pessoa: o total ou o
// valor da parcela, e a data da compra (no cartão) ou o mês da 1ª parcela (carnê, boleto). As colunas
// gravadas saem daqui, pelas funções do core: o mês pela fatura (`mesDaFatura`) e os centavos que sobram
// na 1ª parcela (`dividirParcelas`). A resposta traz as parcelas (`parcelasDe`) para a tela mostrar.
import { dividirParcelas, mesDaFatura, parcelasDe, type Data } from '@appfinanceiro/core';
import { z } from 'zod';
import type { Banco } from '../db/abrir';
import { ErroApi } from '../erros';
import {
  centavos,
  data,
  foraDoAlcance,
  lerItem,
  mes,
  semNumeroDeCartao,
  texto,
  type DefinicaoCadastro,
  type Edicao,
} from './cadastro';
import { cartaoDe } from './cartoes';
import { voltarDesejoSemGasto } from './desejo-comprado';
import type { Linha } from './executar';
import { conferirCategoria, idDe } from './lancamentos';
import { conferirParcelaPaga, mudaValores, parcelasPagas } from './parcela-paga';

export const MAXIMO_DE_PARCELAS = 72;

const parcelas = z
  .number({ error: `use de 2 a ${MAXIMO_DE_PARCELAS} parcelas` })
  .int(`use de 2 a ${MAXIMO_DE_PARCELAS} parcelas`)
  .min(2, `use de 2 a ${MAXIMO_DE_PARCELAS} parcelas`)
  .max(MAXIMO_DE_PARCELAS, `use de 2 a ${MAXIMO_DE_PARCELAS} parcelas`);

const opcionais = {
  total_centavos: centavos.optional(),
  valor_parcela_centavos: centavos.optional(),
  cartao_id: idDe('o cartão').nullish(),
  data_compra: data.optional(),
  primeiro_mes: mes.optional(),
  categoria_id: idDe('a categoria').nullish(),
};

const corpo = z.object({ descricao: texto, numero_parcelas: parcelas, ...opcionais });

export type CorpoCompra = z.infer<typeof corpo>;

// O `numero_parcelas` é campo de verdade; qualquer outro "numero" (o do cartão) dá VALIDACAO.
const PERMITIDOS = ['numero_parcelas'] as const;

const INVALIDO = 'Algum dado não está certo. Confira os campos.';
const DATA_DA_COMPRA = 'informe a data da compra: o mês sai da fatura do cartão';

/** Alguma parcela já tem o gasto de verdade ligado, valendo? */
const temParcelaPaga = (tx: Banco, compraId: unknown) =>
  tx.$client
    .prepare("SELECT 1 FROM lancamento WHERE compra_parcelada_id = ? AND estado = 'interpretado' LIMIT 1")
    .get(compraId) !== undefined;

/**
 * As colunas da compra, a partir do corpo e, ao editar, do que já está gravado. Toda trava que envolve
 * mais de um campo fica aqui, e o erro sai no campo certo.
 */
function montarCompra(c: Edicao<CorpoCompra>, atual: Linha | null, tx: Banco, hoje: Data): Linha {
  const erros: Record<string, string> = {};
  const colunas: Linha = {};
  if (c.descricao !== undefined) colunas['descricao'] = c.descricao;

  // Os valores (RN09): o total, dividido com os centavos que sobram na 1ª, ou a parcela, todas iguais.
  const n = c.numero_parcelas ?? (atual?.['numero_parcelas'] as number);
  if (c.numero_parcelas !== undefined) {
    colunas['numero_parcelas'] = n;
    // Parcela já paga não pode ficar fora da compra: "Fone (3/2)" não existe.
    const paga = atual
      ? (tx.$client
          .prepare('SELECT max(numero_parcela) AS maior FROM lancamento WHERE compra_parcelada_id = ?')
          .get(atual['id']) as { maior: number | null })
      : { maior: null };
    if (paga.maior !== null && n < paga.maior) {
      throw new ErroApi(
        'CONFLITO',
        `A parcela ${paga.maior} já foi paga. Use ${paga.maior} parcelas ou mais, ou desfaça o pagamento antes.`,
      );
    }
  }
  if (c.total_centavos !== undefined && c.valor_parcela_centavos !== undefined) {
    erros['valor_parcela_centavos'] = 'mande o total ou o valor da parcela, não os dois';
  } else if (atual !== null && !mudaValores(atual, c)) {
    // Os mesmos valores de agora: nada a refazer.
  } else if (c.total_centavos !== undefined) {
    if (c.total_centavos < n) {
      erros['total_centavos'] = 'o total precisa dar ao menos 1 centavo por parcela';
    } else {
      Object.assign(colunas, dividirParcelas(c.total_centavos, n));
    }
  } else if (c.valor_parcela_centavos !== undefined) {
    colunas['valor_parcela_centavos'] = c.valor_parcela_centavos;
    colunas['primeira_parcela_centavos'] = c.valor_parcela_centavos;
  } else {
    // Mudar o número de parcelas sem o valor deixaria o total ambíguo: a pessoa diz qual vale.
    erros['total_centavos'] = 'informe o total ou o valor da parcela';
  }

  // O mês da 1ª parcela: no cartão, o da fatura da compra (RN08); sem cartão, o informado.
  const cartaoAntes = (atual?.['cartao_id'] as number | null | undefined) ?? null;
  const cartaoId = c.cartao_id !== undefined ? c.cartao_id : cartaoAntes;
  if (c.cartao_id !== undefined) colunas['cartao_id'] = c.cartao_id;
  if (cartaoId !== null) {
    if (c.primeiro_mes !== undefined) erros['primeiro_mes'] = 'com cartão, o mês sai da data da compra';
    if (c.data_compra !== undefined) {
      if (foraDoAlcance(c.data_compra, hoje)) {
        erros['data_compra'] = 'use uma data até 10 anos antes ou depois de hoje';
      } else {
        const dias = cartaoDe(tx, cartaoId, cartaoId === cartaoAntes);
        colunas['primeiro_mes'] = mesDaFatura(c.data_compra, dias);
      }
    } else if (cartaoId !== cartaoAntes) {
      erros['data_compra'] = DATA_DA_COMPRA;
    }
  } else {
    if (c.data_compra !== undefined) erros['data_compra'] = 'sem cartão, vale o primeiro_mes';
    if (c.primeiro_mes !== undefined) {
      if (foraDoAlcance(c.primeiro_mes, hoje)) {
        erros['primeiro_mes'] = 'use uma data até 10 anos antes ou depois de hoje';
      } else {
        colunas['primeiro_mes'] = c.primeiro_mes;
      }
    } else if (atual === null) {
      erros['primeiro_mes'] = 'informe o mês da 1ª parcela';
    }
  }

  if (Object.keys(erros).length > 0) throw new ErroApi('VALIDACAO', INVALIDO, erros);
  if (atual !== null && temParcelaPaga(tx, atual['id'])) {
    conferirParcelaPaga('compra', atual, colunas, c, cartaoId === null ? 'primeiro_mes' : 'data_compra');
  }
  if (c.categoria_id !== undefined) {
    conferirCategoria(tx, c.categoria_id, 'sai');
    colunas['categoria_id'] = c.categoria_id;
  }
  return colunas;
}

/** A compra como a API devolve: as colunas e as parcelas, uma por mês (RN09), cada uma com o que a pagou. */
function comParcelas(linha: Linha, tx: Banco): Linha {
  const pagas = parcelasPagas(tx, linha['id'] as number, 'compra_parcelada_id');
  return {
    ...linha,
    parcelas: parcelasDe({
      numero_parcelas: linha['numero_parcelas'] as number,
      valor_parcela_centavos: linha['valor_parcela_centavos'] as number,
      primeira_parcela_centavos: linha['primeira_parcela_centavos'] as number,
      primeiro_mes: String(linha['primeiro_mes']),
    }).map((p) => ({ ...p, paga: pagas.has(p.numero), lancamento_id: pagas.get(p.numero) ?? null })),
  };
}

export const cadastroComprasParceladas: DefinicaoCadastro<CorpoCompra> = {
  recurso: 'compras-parceladas',
  tabela: 'compra_parcelada',
  oQue: 'a compra parcelada',
  esquemaCriar: semNumeroDeCartao(corpo, PERMITIDOS),
  esquemaEditar: semNumeroDeCartao(corpo.partial(), PERMITIDOS),
  colunaNoLancamento: 'compra_parcelada_id',
  ordem: 'id',
  completar: (c, tx, momento) => montarCompra(c, null, tx, momento.hoje),
  editar: (atual, c, tx, momento) => montarCompra(c, atual, tx, momento.hoje),
  paraApi: comParcelas,
  // A compra que veio de um desejo (RN04): excluída, solta o desejo, que volta a ser planejado. A marcada como
  // excluída perde o `desejo_id` (único), para o desejo poder ser comprado de novo.
  depoisDeExcluir(reg, antes, tx) {
    if (antes['desejo_id'] === null) return;
    if (lerItem(tx, 'compra_parcelada', antes['id'] as number)) {
      reg.atualizar('compra_parcelada', antes['id'] as number, { desejo_id: null });
    }
    voltarDesejoSemGasto(reg, tx, antes['desejo_id']);
  },
};
