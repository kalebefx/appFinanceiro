// RN22: a busca relê os últimos 7 dias e, no cartão, a fatura aberta inteira. O bruto dessa janela que não veio
// nesta busca (compra cancelada antes de confirmar) ganha `sumiu_em`, e o lançamento sai da conta como `sumiu`,
// pelo comando `marcar_sumiu`, com Desfazer. Se a pessoa já tinha dado a categoria, ou o lançamento tinha ligação
// (baixa, parcela, dívida ou desejo), nasce um aviso na revisão.
// Fora da janela, nada some: o lançamento antigo continua contando.
import { dataLocal, formatarReais, type Data } from '@appfinanceiro/core';
import { z } from 'zod';
import type { Banco } from '../../db/abrir';
import { ErroApi } from '../../erros';
import { executarComando, type Comando, type Linha } from '../../comandos/executar';
import { perguntasAbertas } from './novos';

function textoDoAviso(l: Linha): string {
  const valor = formatarReais(Number(l['valor_centavos']));
  return l['sentido'] === 'entra'
    ? `A entrada de ${valor} foi cancelada pelo banco.`
    : `A compra de ${valor} foi cancelada pelo banco.`;
}

export const comandoMarcarSumiu: Comando<{ lancamento_id: number }, null> = {
  nome: 'marcar_sumiu',
  esquema: z.object({ lancamento_id: z.number().int().positive() }),
  executar(reg, { lancamento_id }, tx) {
    const l = tx.$client.prepare('SELECT * FROM lancamento WHERE id = ?').get(lancamento_id) as
      Linha | undefined;
    if (!l) throw new ErroApi('NAO_ENCONTRADO', 'Não achei esse lançamento.');
    reg.atualizar('lancamento', lancamento_id, { estado: 'sumiu', estado_definido_por: 'regra' });
    // O que sumiu não conta mais: a pergunta aberta dele sai da revisão (o Desfazer traz de volta).
    for (const perguntaId of perguntasAbertas(tx, lancamento_id)) reg.apagar('pergunta', perguntaId);

    // Sumir calado quebra o "nunca falha calado": se a pessoa já tinha classificado, ela é avisada.
    const chave = `sumiu:${lancamento_id}`;
    const jaAvisou = tx.$client.prepare('SELECT id FROM pergunta WHERE chave = ?').get(chave);
    // Também quando o lançamento tinha ligação (baixa, parcela, dívida, desejo): a previsão volta a contar.
    const daPessoa = l['categoria_definida_por'] === 'pessoa' || l['ligacao_definida_por'] !== null;
    if (daPessoa && !jaAvisou) {
      reg.inserir('pergunta', {
        tipo: 'aviso',
        texto: textoDoAviso(l),
        opcoes_json: JSON.stringify(['Ok']),
        chave,
        lancamento_id,
        mes: l['mes_caixa'],
        criada_por: 'busca',
      });
    }
    return {
      descricao: `Saiu da conta porque o banco cancelou: ${String(l['descricao'])} (${formatarReais(
        Number(l['valor_centavos']),
      )})`,
      resultado: null,
    };
  },
};

export interface JanelaRelida {
  conta_banco_id: number;
  /** O `dateFrom` pedido à Pluggy nesta busca. */
  desde: Data;
  /** O primeiro dia em que algo pode sumir: 7 dias atrás ou, no cartão, o início da fatura aberta. */
  janela: Data;
}

/** Marca o que sumiu da janela relida e devolve quantos lançamentos saíram da conta. */
export function marcarSumidos(
  db: Banco,
  j: JanelaRelida,
  vistos: Set<number>,
  execucaoId: number,
  agora: string,
): number {
  const candidatos = db.$client
    .prepare(
      `SELECT id, data_hora_pluggy FROM lancamento_bruto
       WHERE conta_banco_id = ? AND sumiu_em IS NULL AND data_hora_pluggy >= ? ORDER BY id`,
    )
    .all(j.conta_banco_id, j.desde) as { id: number; data_hora_pluggy: string }[];
  const lancamentoDo = db.$client.prepare(
    'SELECT id, estado, estado_definido_por FROM lancamento WHERE lancamento_bruto_id = ?',
  );
  const marcarBruto = db.$client.prepare('UPDATE lancamento_bruto SET sumiu_em = ? WHERE id = ?');

  let sairam = 0;
  for (const b of candidatos) {
    if (vistos.has(b.id)) continue;
    // O primeiro dia pedido fica de fora: a Pluggy pode contar o `dateFrom` em outro fuso, e um lançamento
    // da beirada que ela não mandou não pode virar "sumiu" à toa. Na dúvida, continua contando.
    if (b.data_hora_pluggy.slice(0, 10) <= j.desde) continue;
    if (dataLocal(b.data_hora_pluggy) < j.janela) continue;

    marcarBruto.run(agora, b.id);
    const l = lancamentoDo.get(b.id) as Linha | undefined;
    // Só o que ainda conta sai da conta. O juntado e o que já está fora ficam como estão; e o estado que a
    // pessoa definiu não é trocado por uma regra (RN26).
    if (!l || l['estado'] !== 'interpretado' || l['estado_definido_por'] === 'pessoa') continue;
    executarComando(
      db,
      comandoMarcarSumiu,
      { lancamento_id: l['id'] },
      { chave: `busca:${execucaoId}:sumiu:${String(l['id'])}`, quem: 'busca' },
    );
    sairam++;
  }
  return sairam;
}
