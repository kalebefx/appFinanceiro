// O desejo comprado é o gasto dele (RN04): um lançamento com `desejo_id` (à vista) ou a compra parcelada com
// `desejo_id`. Quando esse gasto sai (tirado da conta ou excluído), o desejo volta a ser planejado no mesmo
// comando, para não ficar "comprado" sem gasto nenhum. O Desfazer devolve os dois juntos.
// Fica num arquivo só dele porque os comandos de lançamento e de compra parcelada usam, e o de desejos usa os dois.
import type { Banco } from '../db/abrir';
import type { Registro } from './executar';

export function voltarDesejoSemGasto(reg: Registro, tx: Banco, desejoId: unknown): void {
  if (typeof desejoId !== 'number') return;
  const desejo = tx.$client.prepare('SELECT situacao FROM desejo WHERE id = ?').get(desejoId) as
    { situacao: string } | undefined;
  if (desejo?.situacao !== 'comprado') return;
  const aindaTemGasto = tx.$client
    .prepare(
      `SELECT 1 FROM lancamento WHERE desejo_id = ? AND estado = 'interpretado'
       UNION ALL SELECT 1 FROM compra_parcelada WHERE desejo_id = ? AND excluido_em IS NULL LIMIT 1`,
    )
    .get(desejoId, desejoId);
  if (aindaTemGasto) return;
  reg.atualizar('desejo', desejoId, { situacao: 'planejado', situacao_em: null });
}
