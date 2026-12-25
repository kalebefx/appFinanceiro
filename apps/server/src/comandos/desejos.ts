// Desejos (RF22–RF25, RN04; docs/api.md, bloco 5). O desejo planejado pesa nos meses dele (a conta fica no core).
// "Mudar de mês" é um PATCH no `mes`. Comprado à vista, vira lançamento com `desejo_id`; parcelado, vira
// compra parcelada com `desejo_id`. Desistir só marca a situação. Os dois só valem no desejo planejado.
import { dividirParcelas, formatarReais, mesDaFatura, mesDe, type Data } from '@appfinanceiro/core';
import { z } from 'zod';
import { temCartaoCabe } from '../chat/historico';
import type { Banco } from '../db/abrir';
import { FORMAS_PAGAMENTO } from '../db/schema';
import { ErroApi } from '../erros';
import {
  centavos,
  conferirAlcance,
  data,
  foraDoAlcance,
  itemAtivo,
  itemParaApi,
  mes,
  semNumeroDeCartao,
  texto,
  umDe,
  type DefinicaoCadastro,
  type Edicao,
  type Momento,
} from './cadastro';
import { cartaoDe } from './cartoes';
import { cadastroComprasParceladas } from './compras-parceladas';
import { reservarParaODesejo, soltarReservasDoDesejo } from './guardado';
import { INVALIDO, parcelas, valoresDasParcelas } from './dividas';
import type { Comando, Linha } from './executar';
import { idDe, lerLancamento, travasDoCartao } from './lancamentos';

const corpo = z.object({
  descricao: texto,
  // Sem ele, à vista. O padrão fica no `montarDesejo`: no esquema, valeria também no PATCH e mudaria o desejo calado.
  numero_parcelas: parcelas.optional(),
  total_centavos: centavos.optional(),
  valor_parcela_centavos: centavos.optional(),
  mes,
});

/** O cartão "cabe?" do chat de onde veio o desejo (RF29). Só ao criar. */
const corpoCriar = corpo.extend({
  cartao: z
    .object({
      mensagem_id: idDe('a mensagem do cartão'),
      posicao: z.number({ error: 'informe a posição do cartão' }).int().nonnegative(),
    })
    .optional(),
  /** "Usar R$ 200 do Guardado" (RN16): o valor que a pessoa viu e confirmou. Reserva junto, com um Desfazer só. */
  usar_guardado_centavos: centavos.optional(),
});

export type CorpoDesejo = z.infer<typeof corpoCriar>;

const PERMITIDOS = ['numero_parcelas'] as const;

/** O desejo que ainda pode mudar: planejado. O comprado já virou gasto, e o desistido saiu da lista. */
function planejado(tx: Banco, id: number): Linha {
  const desejo = itemAtivo(tx, 'desejo', id);
  if (desejo['situacao'] === 'comprado') throw new ErroApi('CONFLITO', 'Esse desejo já foi comprado.');
  if (desejo['situacao'] === 'desistiu') throw new ErroApi('CONFLITO', 'Você já desistiu desse desejo.');
  return desejo;
}

/** As colunas do desejo, a partir do corpo e, ao editar, do que já está gravado. */
function montarDesejo(c: Edicao<CorpoDesejo>, atual: Linha | null, hoje: Data): Linha {
  const erros: Record<string, string> = {};
  const colunas: Linha = {};
  if (c.descricao !== undefined) colunas['descricao'] = c.descricao;
  // Desejo num mês que já passou não entra na conta (decisão 3 da S03): o mês é de hoje em diante.
  if (c.mes !== undefined) {
    if (c.mes < mesDe(hoje)) erros['mes'] = 'escolha o mês de hoje em diante';
    else if (foraDoAlcance(c.mes, hoje)) erros['mes'] = 'use um mês até 10 anos depois de hoje';
    else colunas['mes'] = c.mes;
  }
  const n = c.numero_parcelas ?? (atual?.['numero_parcelas'] as number | undefined) ?? 1;
  if (
    atual === null ||
    c.numero_parcelas !== undefined ||
    c.total_centavos !== undefined ||
    c.valor_parcela_centavos !== undefined
  ) {
    const valores = valoresDasParcelas(c, n, erros);
    if (valores) {
      colunas['numero_parcelas'] = n;
      colunas['valor_parcela_centavos'] = valores.valor_parcela_centavos;
      colunas['primeira_parcela_centavos'] = valores.primeira_parcela_centavos;
    }
  }
  if (Object.keys(erros).length > 0) throw new ErroApi('VALIDACAO', INVALIDO, erros);
  return colunas;
}

/**
 * As colunas que ligam o desejo ao cartão do chat. O mesmo cartão tocado duas vezes, ou reaberto no histórico, não
 * guarda dois desejos: sem isso, o segundo pesaria de novo na sobra. O desfeito, o excluído e o desistido liberam.
 */
function doCartao(cartao: CorpoDesejo['cartao'], tx: Banco): Linha {
  if (!cartao) return {};
  const { mensagem_id, posicao } = cartao;
  if (!temCartaoCabe(tx, mensagem_id, posicao)) {
    throw new ErroApi('VALIDACAO', INVALIDO, { cartao: 'não achei esse cartão na conversa' });
  }
  const jaGuardado = tx.$client
    .prepare(
      `SELECT 1 FROM desejo WHERE mensagem_id = ? AND mensagem_posicao = ?
          AND excluido_em IS NULL AND situacao <> 'desistiu'`,
    )
    .get(mensagem_id, posicao);
  if (jaGuardado) throw new ErroApi('CONFLITO', 'Esse desejo já foi guardado.');
  return { mensagem_id, mensagem_posicao: posicao };
}

export const cadastroDesejos: DefinicaoCadastro<CorpoDesejo> = {
  recurso: 'desejos',
  tabela: 'desejo',
  oQue: 'o desejo',
  esquemaCriar: semNumeroDeCartao(corpoCriar, PERMITIDOS),
  esquemaEditar: semNumeroDeCartao(corpo.partial(), PERMITIDOS),
  colunaNoLancamento: 'desejo_id',
  // O desejo comprado parcelado é a compra parcelada dele: o banco recusa apagá-lo.
  soMarcarExcluido: (linha, tx) =>
    tx.$client.prepare('SELECT 1 FROM compra_parcelada WHERE desejo_id = ?').get(linha['id']) !== undefined,
  ordem: 'mes, id',
  completar: (c, tx, momento) => ({ ...montarDesejo(c, null, momento.hoje), ...doCartao(c.cartao, tx) }),
  aoCriar(reg, id, { hoje }, c, tx) {
    if (c.usar_guardado_centavos === undefined) return;
    reservarParaODesejo(reg, tx, id, c.usar_guardado_centavos, hoje);
  },
  // Outro mês ou outro valor é outra conta: o que estava reservado volta para o Guardado, e a pessoa decide de novo.
  depoisDeEditar(reg, antes, depois, tx) {
    const mudou = ['mes', 'numero_parcelas', 'valor_parcela_centavos', 'primeira_parcela_centavos'].some(
      (campo) => antes[campo] !== depois[campo],
    );
    if (mudou) soltarReservasDoDesejo(reg, tx, depois['id'] as number);
  },
  antesDeExcluir: (reg, atual, tx) => soltarReservasDoDesejo(reg, tx, atual['id'] as number),
  editar(atual, c, tx, momento) {
    planejado(tx, atual['id'] as number);
    return montarDesejo(c, atual, momento.hoje);
  },
};

const compra = z
  .object({
    data,
    forma_pagamento: umDe(FORMAS_PAGAMENTO),
    cartao_id: idDe('o cartão').optional(),
    // O total que saiu de verdade; sem ele, o total do desejo.
    valor_centavos: centavos.optional(),
  })
  .superRefine((b, ctx) => travasDoCartao({ ...b, sentido: 'sai' }, ctx));

export type CompraDoDesejo = z.infer<typeof compra>;

export interface ResultadoCompra {
  item: Linha;
  /** À vista: o lançamento. */
  lancamento: Linha | null;
  /** Parcelado: a compra parcelada, com as `parcelas`, como nas rotas dela. */
  compra_parcelada: Linha | null;
}

/**
 * "Comprei" (RF25, RN04): à vista, cria o lançamento ligado ao desejo, no mês da data (no cartão, o da fatura,
 * RN08); parcelado, cria a compra parcelada ligada, com o 1º mês igual. O `valor_centavos` é o total pago de
 * verdade (no parcelado, dividido como na RN09). O desejo vira `comprado`. Tudo numa operação só, com um Desfazer.
 * Parcelado só no cartão, por enquanto: a compra parcelada sem cartão (carnê) ainda não recebe o pagamento de
 * cada parcela, e contaria duas vezes.
 */
export function comandoComprarDesejo(id: number, momento: Momento): Comando<CompraDoDesejo, ResultadoCompra> {
  return {
    nome: 'comprar_desejo',
    alvo: id,
    esquema: semNumeroDeCartao(compra),
    executar(reg, b, tx) {
      conferirAlcance('data', b.data, momento.hoje);
      const desejo = planejado(tx, id);
      const n = desejo['numero_parcelas'] as number;
      if (n > 1 && b.forma_pagamento !== 'cartao') {
        throw new ErroApi('VALIDACAO', 'Parcelado, por enquanto, só no cartão.', {
          forma_pagamento: 'parcelado, por enquanto, só no cartão',
        });
      }
      const cartao = b.cartao_id ?? null;
      const mesDoGasto = cartao === null ? mesDe(b.data) : mesDaFatura(b.data, cartaoDe(tx, cartao));
      let valor = desejo['valor_parcela_centavos'] as number;
      let primeira = desejo['primeira_parcela_centavos'] as number;
      if (b.valor_centavos !== undefined) {
        if (b.valor_centavos < n) {
          throw new ErroApi('VALIDACAO', INVALIDO, {
            valor_centavos: 'o total precisa dar ao menos 1 centavo por parcela',
          });
        }
        ({ valor_parcela_centavos: valor, primeira_parcela_centavos: primeira } = dividirParcelas(
          b.valor_centavos,
          n,
        ));
      }

      let lancamento: Linha | null = null;
      let compraParcelada: Linha | null = null;
      if (n === 1) {
        const lancamentoId = reg.inserir('lancamento', {
          origem: 'tela',
          sentido: 'sai',
          valor_centavos: primeira,
          data: b.data,
          mes_caixa: mesDoGasto,
          descricao: desejo['descricao'],
          forma_pagamento: b.forma_pagamento,
          cartao_id: cartao,
          conferido: 1,
          estado: 'interpretado',
          desejo_id: id,
          ligacao_definida_por: 'pessoa',
        });
        lancamento = lerLancamento(tx, lancamentoId);
      } else {
        const compraId = reg.inserir('compra_parcelada', {
          descricao: desejo['descricao'],
          cartao_id: cartao,
          numero_parcelas: n,
          valor_parcela_centavos: valor,
          primeira_parcela_centavos: primeira,
          primeiro_mes: mesDoGasto,
          desejo_id: id,
        });
        compraParcelada = itemParaApi(
          cadastroComprasParceladas,
          tx,
          itemAtivo(tx, 'compra_parcelada', compraId),
        );
      }
      // Comprado em outro mês, o que estava reservado não cobre mais nada ali: volta para o Guardado (RN18).
      if (mesDoGasto !== desejo['mes']) soltarReservasDoDesejo(reg, tx, id);
      reg.atualizar('desejo', id, { situacao: 'comprado', situacao_em: momento.agora });

      const total = primeira + (n - 1) * valor;
      return {
        descricao: `Comprou o desejo ${String(desejo['descricao'])} (${formatarReais(total)})`,
        resultado: {
          item: itemAtivo(tx, 'desejo', id),
          lancamento,
          compra_parcelada: compraParcelada,
        },
      };
    },
  };
}

/** "Desisti" (RF25): o desejo sai da conta e da lista de planejados, sem bronca. */
export function comandoDesistirDoDesejo(id: number, momento: Momento): Comando<Record<string, never>, Linha> {
  return {
    nome: 'desistir_do_desejo',
    alvo: id,
    esquema: z.object({}),
    executar(reg, _entrada, tx) {
      const desejo = planejado(tx, id);
      soltarReservasDoDesejo(reg, tx, id);
      reg.atualizar('desejo', id, { situacao: 'desistiu', situacao_em: momento.agora });
      return {
        descricao: `Desistiu do desejo ${String(desejo['descricao'])}`,
        resultado: itemAtivo(tx, 'desejo', id),
      };
    },
  };
}

const usoDoGuardado = z.object({ valor_centavos: centavos });

/** "Usar R$ 200 do Guardado" num desejo que já está na lista (RN16): o mesmo que o `usar_guardado_centavos` ao criar. */
export function comandoUsarGuardadoNoDesejo(
  id: number,
  { hoje }: Momento,
): Comando<z.infer<typeof usoDoGuardado>, Linha> {
  return {
    nome: 'usar_guardado_no_desejo',
    alvo: id,
    esquema: usoDoGuardado,
    executar(reg, { valor_centavos }, tx) {
      const desejo = planejado(tx, id);
      reservarParaODesejo(reg, tx, id, valor_centavos, hoje);
      return {
        descricao: `Usou ${formatarReais(valor_centavos)} do Guardado para ${String(desejo['descricao'])}`,
        resultado: desejo,
      };
    },
  };
}
