// RN20: o pendente que volta confirmado com outro id é o mesmo lançamento. Um bruto novo confirmado é juntado
// num pendente da mesma conta com o mesmo valor, a data a até 3 dias e o mesmo documento quando os dois têm.
// O do pendente vira `juntado` apontando para o novo, e a categoria que a pessoa deu passa para o novo.
// Dois confirmados nunca são juntados pelo conteúdo (dois cafés de R$ 5 são dois gastos).
import { formatarReais } from '@appfinanceiro/core';
import { z } from 'zod';
import type { Banco } from '../../db/abrir';
import { ErroApi } from '../../erros';
import { executarComando, type Comando, type Linha } from '../../comandos/executar';
import { diasEntre } from './datas';

const DIAS_DE_DIFERENCA = 3;

function lancamentoOuFalhar(tx: Banco, id: number): Linha {
  const linha = tx.$client.prepare('SELECT * FROM lancamento WHERE id = ?').get(id) as Linha | undefined;
  if (!linha) throw new ErroApi('NAO_ENCONTRADO', 'Não achei esse lançamento.');
  return linha;
}

const comandoJuntarRepetido: Comando<{ pendente_id: number; confirmado_id: number }, null> = {
  nome: 'juntar_repetido',
  esquema: z.object({ pendente_id: z.number().int().positive(), confirmado_id: z.number().int().positive() }),
  executar(reg, { pendente_id, confirmado_id }, tx) {
    const pendente = lancamentoOuFalhar(tx, pendente_id);
    const confirmado = lancamentoOuFalhar(tx, confirmado_id);
    reg.atualizar('lancamento', pendente_id, {
      estado: 'juntado',
      juntado_com_id: confirmado_id,
      estado_definido_por: 'regra',
    });
    // RN26: a categoria da pessoa é a mais forte; a do confirmado só é trocada se não veio dela.
    if (
      pendente['categoria_definida_por'] === 'pessoa' &&
      confirmado['categoria_definida_por'] !== 'pessoa'
    ) {
      reg.atualizar('lancamento', confirmado_id, {
        categoria_id: pendente['categoria_id'],
        categoria_definida_por: 'pessoa',
      });
    }
    return {
      descricao: `Juntou o pendente com o confirmado: ${String(confirmado['descricao'])} (${formatarReais(
        Number(confirmado['valor_centavos']),
      )})`,
      resultado: null,
    };
  },
};

interface Candidato {
  lancamento_id: number;
  data: string;
  documento: string | null;
}

/** Junta cada bruto novo confirmado no pendente igual da mesma conta, se houver. */
export function juntarRepetidos(db: Banco, brutosNovos: number[], execucaoId: number): void {
  const novo = db.$client.prepare(
    `SELECT b.conta_banco_id, b.valor_centavos, b.documento_contraparte, l.id AS lancamento_id, l.data
     FROM lancamento_bruto b JOIN lancamento l ON l.lancamento_bruto_id = b.id
     WHERE b.id = ? AND b.pendente = 0 AND l.estado = 'interpretado'`,
  );
  const pendentes = db.$client.prepare(
    `SELECT l.id AS lancamento_id, l.data, b.documento_contraparte AS documento
     FROM lancamento_bruto b JOIN lancamento l ON l.lancamento_bruto_id = b.id
     WHERE b.conta_banco_id = ? AND b.valor_centavos = ? AND b.pendente = 1 AND l.estado = 'interpretado'
     ORDER BY l.id`,
  );

  for (const brutoId of brutosNovos) {
    const n = novo.get(brutoId) as
      | {
          conta_banco_id: number;
          valor_centavos: number;
          documento_contraparte: string | null;
          lancamento_id: number;
          data: string;
        }
      | undefined;
    if (!n) continue; // pendente, R$ 0,00 ou já fora da conta

    const candidatos = (pendentes.all(n.conta_banco_id, n.valor_centavos) as Candidato[])
      .filter((p) => p.lancamento_id !== n.lancamento_id)
      .filter((p) => Math.abs(diasEntre(p.data, n.data)) <= DIAS_DE_DIFERENCA)
      .filter(
        (p) =>
          p.documento === null || n.documento_contraparte === null || p.documento === n.documento_contraparte,
      )
      // O de data mais perto; no empate, o mais antigo.
      .sort((a, b) => Math.abs(diasEntre(a.data, n.data)) - Math.abs(diasEntre(b.data, n.data)));
    const escolhido = candidatos[0];
    if (!escolhido) continue;

    executarComando(
      db,
      comandoJuntarRepetido,
      { pendente_id: escolhido.lancamento_id, confirmado_id: n.lancamento_id },
      { chave: `busca:${execucaoId}:juntar:${escolhido.lancamento_id}`, quem: 'busca' },
    );
  }
}
