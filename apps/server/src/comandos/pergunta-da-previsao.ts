// As perguntas sobre uma previsão que não apareceu no banco (RN05). Quando ela ganha baixa ou exceção, por
// qualquer caminho, a pergunta fica respondida no mesmo comando: o Desfazer volta as duas coisas juntas.
import type { Mes } from '@appfinanceiro/core';
import type { Banco } from '../db/abrir';
import type { Registro } from './executar';

const COLUNA = { entrada: 'entrada_id', conta_fixa: 'conta_fixa_id' } as const;
const TIPO = { entrada: 'entrada_atrasada', conta_fixa: 'fixa_sumiu' } as const;

export function fecharPerguntaDaPrevisao(
  reg: Registro,
  tx: Banco,
  previsao: { tipo: keyof typeof COLUNA; id: number; mes: Mes },
  resposta: string,
): void {
  const abertas = tx.$client
    .prepare(
      `SELECT id FROM pergunta WHERE tipo = ? AND ${COLUNA[previsao.tipo]} = ? AND mes = ? AND resposta IS NULL`,
    )
    .pluck()
    .all(TIPO[previsao.tipo], previsao.id, previsao.mes) as number[];
  for (const id of abertas) {
    reg.atualizar('pergunta', id, { resposta, respondida_em: new Date().toISOString() });
  }
}
