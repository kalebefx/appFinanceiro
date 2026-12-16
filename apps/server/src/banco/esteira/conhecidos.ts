// O que a busca precisa saber dos cadastros, lido uma vez por busca, antes do laço de lançamentos: os cartões,
// as compras parceladas no cartão, o CPF ou CNPJ de quem tem as conexões (RN19) e o que o passo 6 usa.
import type { DiasDoCartao, Mes } from '@appfinanceiro/core';
import type { Banco } from '../../db/abrir';
import { carregarRegras, type Regras } from './regras';

export interface CartaoConhecido extends DiasDoCartao {
  id: number;
  apelido: string;
  conta_banco_id: number | null;
}

export interface CompraConhecida {
  id: number;
  cartao_id: number;
  numero_parcelas: number;
  valor_parcela_centavos: number;
  primeira_parcela_centavos: number;
  primeiro_mes: Mes;
}

export interface Conhecidos {
  cartoes: CartaoConhecido[];
  /** O cartão cadastrado de cada conta de cartão do banco. */
  cartaoDaConta: Map<number, CartaoConhecido>;
  /** As compras parceladas de cada cartão. A busca acrescenta aqui as que ela cria. */
  comprasDoCartao: Map<number, CompraConhecida[]>;
  /** As parcelas que já têm lançamento contando (`{compra}:{numero}`). A busca acrescenta as que ela liga. */
  parcelasLigadas: Set<string>;
  titulares: Set<string>;
  /** Entradas, contas fixas, lançados à mão e regras aprendidas, para o passo 6 (Tarefa 8). */
  regras: Regras;
}

export const parcelaLigada = (compraId: number, numero: number) => `${compraId}:${numero}`;

export function carregarConhecidos(db: Banco): Conhecidos {
  const cartoes = db.$client
    .prepare(
      `SELECT id, apelido, dia_fechamento, dia_vencimento, conta_banco_id FROM cartao
       WHERE excluido_em IS NULL ORDER BY id`,
    )
    .all() as CartaoConhecido[];
  const compras = db.$client
    .prepare(
      `SELECT id, cartao_id, numero_parcelas, valor_parcela_centavos, primeira_parcela_centavos, primeiro_mes
       FROM compra_parcelada WHERE excluido_em IS NULL AND cartao_id IS NOT NULL ORDER BY id`,
    )
    .all() as CompraConhecida[];
  const titulares = db.$client
    .prepare(
      `SELECT DISTINCT documento_titular FROM conexao_pluggy
       WHERE excluido_em IS NULL AND documento_titular IS NOT NULL`,
    )
    .pluck()
    .all() as string[];

  const ligadas = db.$client
    .prepare(
      `SELECT compra_parcelada_id, numero_parcela FROM lancamento
       WHERE compra_parcelada_id IS NOT NULL AND estado = 'interpretado'`,
    )
    .all() as { compra_parcelada_id: number; numero_parcela: number }[];

  const comprasDoCartao = new Map<number, CompraConhecida[]>();
  for (const c of compras) comprasDoCartao.set(c.cartao_id, [...(comprasDoCartao.get(c.cartao_id) ?? []), c]);
  return {
    cartoes,
    cartaoDaConta: new Map(
      cartoes.filter((c) => c.conta_banco_id !== null).map((c) => [c.conta_banco_id as number, c]),
    ),
    comprasDoCartao,
    parcelasLigadas: new Set(ligadas.map((l) => parcelaLigada(l.compra_parcelada_id, l.numero_parcela))),
    titulares: new Set(titulares),
    regras: carregarRegras(db),
  };
}
