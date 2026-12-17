// Passo 1 da esteira (design, seção 5.7; modelo de dados, bloco 5): o bruto, o que a Pluggy mandou, como veio.
// O bruto e o saldo da conta são fatos da Pluggy, não a nossa leitura: a busca grava os dois direto, como grava
// a `execucao`, e nunca apaga o bruto. A nossa leitura (o `lancamento` e as perguntas) passa pelos comandos.
import type { Data } from '@appfinanceiro/core';
import type { LancamentoPluggy } from '../cliente';
import { paraBruto } from '../converter';
import type { Banco } from '../../db/abrir';

/** Uma conta ligada, como a busca a lê do banco de dados. */
export interface ContaDaBusca {
  id: number;
  conta_id_pluggy: string;
  tipo: 'conta' | 'cartao';
  /** O `saldo_em`: a hora em que a conta foi ligada (ou religada) ou lida pela última busca boa. */
  ligada_ou_lida_em: string | null;
  data_inicio: Data;
}

export interface Gravados {
  /** Os brutos que entraram agora, na ordem em que vieram. */
  novos: number[];
  /** Os que já existiam pendentes e chegaram confirmados com o mesmo id da Pluggy. */
  confirmados: number[];
  /** Todo bruto desta conta que veio nesta busca, novo ou não. */
  vistos: Set<number>;
}

/**
 * Grava o bruto novo; o que já existe (mesmo id da Pluggy, RN20) só atualiza o "visto por último", o `pendente`
 * e o `dados_json`. Transação antes da `data_inicio` (no dia de São Paulo, RN27) não entra.
 */
export function gravarBrutos(
  db: Banco,
  conta: ContaDaBusca,
  lancamentos: LancamentoPluggy[],
  execucaoId: number,
  agora: string,
): Gravados {
  const novos: number[] = [];
  const confirmados: number[] = [];
  const vistos = new Set<number>();
  const existente = db.$client.prepare(
    'SELECT id, pendente FROM lancamento_bruto WHERE transacao_id_pluggy = ?',
  );
  const atualizar = db.$client.prepare(
    'UPDATE lancamento_bruto SET visto_por_ultimo_em = ?, pendente = ?, dados_json = ? WHERE id = ?',
  );
  const inserir = db.$client.prepare(
    `INSERT INTO lancamento_bruto (criado_em, conta_banco_id, execucao_id, transacao_id_pluggy, data_hora_pluggy,
       valor_centavos, descricao, documento_contraparte, nome_contraparte, categoria_pluggy, pendente, dados_json,
       visto_por_ultimo_em)
     VALUES (@criado_em, @conta_banco_id, @execucao_id, @transacao_id_pluggy, @data_hora_pluggy, @valor_centavos,
       @descricao, @documento_contraparte, @nome_contraparte, @categoria_pluggy, @pendente, @dados_json,
       @visto_por_ultimo_em)`,
  );

  for (const l of lancamentos) {
    // O `paraBruto` tira o número do cartão e o da conta: nada daqui grava o objeto da Pluggy sem passar por ele.
    const { data, colunas } = paraBruto(l);
    if (data < conta.data_inicio) continue;

    const ja = existente.get(colunas.transacao_id_pluggy) as { id: number; pendente: number } | undefined;
    if (ja) {
      atualizar.run(agora, colunas.pendente, colunas.dados_json, ja.id);
      if (ja.pendente === 1 && colunas.pendente === 0) confirmados.push(ja.id);
      vistos.add(ja.id);
      continue;
    }
    const info = inserir.run({
      ...colunas,
      criado_em: agora,
      conta_banco_id: conta.id,
      execucao_id: execucaoId,
      visto_por_ultimo_em: agora,
    });
    const id = Number(info.lastInsertRowid);
    novos.push(id);
    vistos.add(id);
  }
  return { novos, confirmados, vistos };
}

/** O saldo que a Pluggy informa, para a conferência diária e o aviso do Guardado (RN17). */
export function atualizarSaldo(db: Banco, contaId: number, saldoCentavos: number, agora: string): void {
  db.$client
    .prepare('UPDATE conta_banco SET saldo_centavos = ?, saldo_em = ? WHERE id = ?')
    .run(saldoCentavos, agora, contaId);
}
