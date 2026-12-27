// Contas futuras (RF15, RN12; docs/api.md, bloco 5): o gasto único com data, como o IPVA ou a matrícula. Pesa no mês
// do vencimento desde já; paga pelo `POST /baixas`, conta no mês em que o dinheiro saiu.
import type { Data } from '@appfinanceiro/core';
import { z } from 'zod';
import type { Banco } from '../db/abrir';
import { centavos, conferirAlcance, data, texto, type DefinicaoCadastro, type Edicao } from './cadastro';
import type { Linha } from './executar';
import { conferirCategoria, idDe } from './lancamentos';

const campos = z.object({
  descricao: texto,
  valor_centavos: centavos,
  vencimento: data,
  categoria_id: idDe('a categoria').nullish(),
});

export type ContaFutura = z.infer<typeof campos>;

function conferida(c: Edicao<ContaFutura>, tx: Banco, hoje: Data): Linha {
  conferirAlcance('vencimento', c.vencimento, hoje);
  conferirCategoria(tx, c.categoria_id, 'sai');
  return Object.fromEntries(Object.entries(c).filter(([, v]) => v !== undefined));
}

/** O lançamento que pagou a conta, se já foi paga. */
export function pagamentoDaFutura(tx: Banco, id: number): number | undefined {
  return tx.$client
    .prepare("SELECT id FROM lancamento WHERE conta_futura_id = ? AND estado = 'interpretado' LIMIT 1")
    .pluck()
    .get(id) as number | undefined;
}

export const cadastroContasFuturas: DefinicaoCadastro<ContaFutura> = {
  recurso: 'contas-futuras',
  tabela: 'conta_futura',
  oQue: 'a conta futura',
  esquemaCriar: campos,
  esquemaEditar: campos.partial(),
  colunaNoLancamento: 'conta_futura_id',
  ordem: 'vencimento, id',
  completar: (c, tx, momento) => conferida(c, tx, momento.hoje),
  editar: (_atual, c, tx, momento) => conferida(c, tx, momento.hoje),
  paraApi(linha, tx) {
    const lancamento_id = pagamentoDaFutura(tx, linha['id'] as number) ?? null;
    return { ...linha, paga: lancamento_id !== null, lancamento_id };
  },
};
