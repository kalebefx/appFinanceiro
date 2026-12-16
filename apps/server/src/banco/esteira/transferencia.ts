// Passo 3 da esteira (RN19): dinheiro que vai de uma conta da pessoa para outra dela não é gasto nem entrada.
// Fica fora da conta (`motivo_fora = transferencia`):
// - o lançamento cujo CPF ou CNPJ da contraparte é o de quem tem as conexões (vale o documento, não o nome);
// - o que a Pluggy marca como transferência da mesma pessoa;
// - no cartão, o crédito do pagamento da fatura: o pagamento na conta corrente já cuida da RN10 (15/12/2026).
// A transferência para o próprio CPF sem o outro lado numa conta conectada foi para uma conta fora do app: a revisão
// pergunta uma vez se é dela. Quando o outro lado chega depois, a pergunta ainda sem resposta sai.
import { formatarReais } from '@appfinanceiro/core';
import { z } from 'zod';
import type { Banco } from '../../db/abrir';
import { executarComando, type Comando, type Linha } from '../../comandos/executar';
import type { Conhecidos } from './conhecidos';
import { somarDias } from './datas';
import { CATEGORIA_PAGAMENTO_DE_CARTAO } from './fatura';
import { confirmadoSolto, daBusca, lancamentoOuFalhar, lerNovos, type NovoDoBanco } from './novos';

/** As categorias da Pluggy de transferência da mesma pessoa ("Same person transfer - PIX"...), a confirmar na Tarefa 0. */
const CATEGORIA_MESMA_PESSOA = 'Same person transfer';

/** O outro lado do mesmo dinheiro chega com a data a até 3 dias, o "data perto" da RN20 e da RN21. */
const DIAS_ENTRE_OS_LADOS = 3;

function textoDaPergunta(l: Linha): string {
  const valor = formatarReais(Number(l['valor_centavos']));
  return l['sentido'] === 'sai'
    ? `A transferência de ${valor} para o seu CPF foi para outra conta sua?`
    : `A transferência de ${valor} do seu CPF veio de outra conta sua?`;
}

/** O outro lado do mesmo dinheiro, numa conta conectada, já separado como transferência. */
function outroLado(tx: Banco, l: Linha): number | undefined {
  const data = String(l['data']);
  return tx.$client
    .prepare(
      `SELECT id FROM lancamento
       WHERE origem = 'banco' AND conta_banco_id <> ? AND sentido <> ? AND valor_centavos = ?
         AND data BETWEEN ? AND ? AND estado = 'fora_da_conta' AND motivo_fora = 'transferencia'
       ORDER BY id LIMIT 1`,
    )
    .pluck()
    .get(
      l['conta_banco_id'],
      l['sentido'],
      l['valor_centavos'],
      somarDias(data, -DIAS_ENTRE_OS_LADOS),
      somarDias(data, DIAS_ENTRE_OS_LADOS),
    ) as number | undefined;
}

const comandoSepararTransferencia: Comando<{ lancamento_id: number; para_o_titular: boolean }, null> = {
  nome: 'separar_transferencia',
  esquema: z.object({ lancamento_id: z.number().int().positive(), para_o_titular: z.boolean() }),
  executar(reg, { lancamento_id, para_o_titular }, tx) {
    const l = lancamentoOuFalhar(tx, lancamento_id);
    reg.atualizar('lancamento', lancamento_id, {
      estado: 'fora_da_conta',
      motivo_fora: 'transferencia',
      estado_definido_por: 'regra',
    });

    if (para_o_titular) {
      const par = outroLado(tx, l);
      if (par === undefined) {
        reg.inserir('pergunta', {
          tipo: 'transferencia_propria',
          texto: textoDaPergunta(l),
          opcoes_json: JSON.stringify(['É minha', l['sentido'] === 'sai' ? 'Foi gasto' : 'Foi entrada']),
          chave: `transferencia_propria:${lancamento_id}`,
          lancamento_id,
          mes: l['mes_caixa'],
          criada_por: 'busca',
        });
      } else {
        const aberta = tx.$client
          .prepare(
            "SELECT id FROM pergunta WHERE lancamento_id = ? AND tipo = 'transferencia_propria' AND resposta IS NULL",
          )
          .pluck()
          .get(par) as number | undefined;
        if (aberta !== undefined) reg.apagar('pergunta', aberta);
      }
    }
    return {
      descricao: `Transferência entre contas suas, fora da conta: ${String(l['descricao'])} (${formatarReais(
        Number(l['valor_centavos']),
      )})`,
      resultado: null,
    };
  },
};

function ehTransferencia(n: NovoDoBanco, paraOTitular: boolean): boolean {
  return (
    paraOTitular ||
    (n.categoria_pluggy?.startsWith(CATEGORIA_MESMA_PESSOA) ?? false) ||
    (n.tipo_conta === 'cartao' &&
      n.sentido === 'entra' &&
      n.categoria_pluggy === CATEGORIA_PAGAMENTO_DE_CARTAO)
  );
}

export function separarTransferencias(
  db: Banco,
  brutosNovos: number[],
  conhecidos: Conhecidos,
  execucaoId: number,
): void {
  for (const n of lerNovos(db, brutosNovos).filter(confirmadoSolto)) {
    const paraOTitular =
      n.documento_contraparte !== null && conhecidos.titulares.has(n.documento_contraparte);
    if (!ehTransferencia(n, paraOTitular)) continue;
    executarComando(
      db,
      comandoSepararTransferencia,
      { lancamento_id: n.id, para_o_titular: paraOTitular },
      daBusca(execucaoId, 'transferencia', n.id),
    );
  }
}
