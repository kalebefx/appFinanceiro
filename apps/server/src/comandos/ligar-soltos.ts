// A previsão que nasce depois do dinheiro (RF64, RF67): o salário ou a conta fixa que a pessoa acabou de confirmar pode
// já ter caído neste mês. O lançamento do banco dá a baixa nela, no mesmo comando; solto, contaria duas vezes (RN03).
import { mesDe, type Data } from '@appfinanceiro/core';
import { baixaDaRegra } from '../banco/esteira/baixa';
import { confirmadoSolto, lerNovos } from '../banco/esteira/novos';
import { normalizarTexto } from '../banco/texto';
import type { Banco } from '../db/abrir';
import { itemAtivo } from './cadastro';
import type { Registro } from './executar';

export function ligarSoltoDoMes(
  reg: Registro,
  tx: Banco,
  tipo: 'entrada' | 'conta_fixa',
  id: number,
  hoje: Data,
): void {
  const previsao = itemAtivo(tx, tipo, id);
  const mes = mesDe(hoje);
  const jaTem = tx.$client
    .prepare(`SELECT 1 FROM lancamento WHERE ${tipo}_id = ? AND mes_caixa = ? AND estado = 'interpretado'`)
    .get(id, mes);
  if (jaTem) return;
  const brutos = tx.$client
    .prepare(
      `SELECT lancamento_bruto_id FROM lancamento
        WHERE origem = 'banco' AND sentido = ? AND data BETWEEN ? AND ? ORDER BY data, id`,
    )
    .pluck()
    .all(tipo === 'entrada' ? 'entra' : 'sai', `${mes}-01`, hoje) as number[];
  const { documento, nome_extrato } = previsao;
  const nome = typeof nome_extrato === 'string' ? normalizarTexto(nome_extrato) : '';
  const valor = previsao['valor_centavos'] as number;
  const livre = previsao['valor_varia'] === 1 || previsao['certeza'] === 'incerta';
  const dele = lerNovos(tx, brutos).find(
    (n) =>
      confirmadoSolto(n) &&
      n.parcela === null &&
      ((documento !== null && n.documento_contraparte === documento) ||
        (nome !== '' && normalizarTexto(n.descricao_banco).includes(nome))) &&
      (livre || Math.abs(n.valor_centavos - valor) * 10 <= valor),
  );
  if (dele) baixaDaRegra.executar(reg, { lancamento_id: dele.id, tipo, previsao_id: id, mes }, tx);
}
