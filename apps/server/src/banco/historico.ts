// RF45, RF64: o histórico de até 12 meses que o banco entrega, lido na hora e só para aprender. Nada daqui é gravado,
// vai para o log ou para a IA. Fica de fora o que não é gasto nem entrada: a transferência entre contas da pessoa
// (RN19), o pagamento da fatura (RN10: as compras do cartão já contam) e a parcela do cartão (RN09).
import { dataLocal, mesDe, somarMeses, type Data } from '@appfinanceiro/core';
import type { Banco } from '../db/abrir';
import type { ClientePluggy, LancamentoPluggy } from './cliente';
import { CATEGORIA_PAGAMENTO_DE_CARTAO } from './esteira/fatura';
import { movimentoDoBanco, type MovimentoDoBanco } from './esteira/fixa-nova';
import { CATEGORIA_MESMA_PESSOA } from './esteira/transferencia';

const MESES_LIDOS = 12;

export interface Historico {
  saidas: MovimentoDoBanco[];
  entradas: MovimentoDoBanco[];
  /** O dia do primeiro movimento que o banco mostrou; `null` sem nenhum. */
  desde: Data | null;
}

interface ContaLigada {
  conta_id: string;
  tipo: 'conta' | 'cartao';
}

export async function lerHistorico(db: Banco, pluggy: ClientePluggy, hoje: Data): Promise<Historico> {
  const contas = db.$client
    .prepare(
      `SELECT c.conta_id_pluggy AS conta_id, c.tipo FROM conta_banco c
         JOIN conexao_pluggy p ON p.id = c.conexao_id
        WHERE c.excluido_em IS NULL AND p.excluido_em IS NULL ORDER BY c.id`,
    )
    .all() as ContaLigada[];
  const titulares = new Set(
    db.$client
      .prepare('SELECT documento_titular FROM conexao_pluggy WHERE documento_titular IS NOT NULL')
      .pluck()
      .all() as string[],
  );
  const inicio = `${somarMeses(mesDe(hoje), -MESES_LIDOS)}-01`;

  const historico: Historico = { saidas: [], entradas: [], desde: null };
  for (const conta of contas) {
    for (const l of await pluggy.lancamentos(conta.conta_id, inicio)) {
      if (l.pendente || !Number.isSafeInteger(l.valor_centavos) || l.valor_centavos === 0) continue;
      const data = dataLocal(l.data_hora);
      if (historico.desde === null || data < historico.desde) historico.desde = data;
      if (!ensina(l, conta.tipo, titulares)) continue;
      (l.valor_centavos < 0 ? historico.saidas : historico.entradas).push(
        movimentoDoBanco({
          id: l.id,
          data,
          valor_centavos: Math.abs(l.valor_centavos),
          descricao: l.descricao,
          nome: l.nome_contraparte,
          documento: l.documento_contraparte,
          categoria: l.categoria,
        }),
      );
    }
  }
  return historico;
}

function ensina(l: LancamentoPluggy, tipo: ContaLigada['tipo'], titulares: Set<string>): boolean {
  if (l.documento_contraparte !== null && titulares.has(l.documento_contraparte)) return false;
  if (l.categoria?.startsWith(CATEGORIA_MESMA_PESSOA) || l.categoria === CATEGORIA_PAGAMENTO_DE_CARTAO) {
    return false;
  }
  // No cartão, o que entra é estorno ou o pagamento da fatura: nenhum dos dois é entrada.
  return tipo === 'conta' || (l.valor_centavos < 0 && l.parcela === null);
}
