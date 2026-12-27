// Cartões (RF16; modelo de dados, bloco 3). Só apelido, fechamento, vencimento e limite: o número do
// cartão nunca é aceito nem gravado. Mudar o fechamento ou o vencimento leva os gastos no cartão para o
// mês da fatura nova (RN08), no mesmo comando, para o Desfazer voltar tudo junto.
import { mesDaFatura, type DiasDoCartao } from '@appfinanceiro/core';
import { z } from 'zod';
import type { Banco } from '../db/abrir';
import { ErroApi } from '../erros';
import { centavos, dia, lerItem, semNumeroDeCartao, texto, type DefinicaoCadastro } from './cadastro';
import type { Linha } from './executar';

const campos = z.object({
  apelido: texto,
  dia_fechamento: dia,
  dia_vencimento: dia,
  limite_centavos: centavos.nullish(),
  conta_banco_id: z
    .number({ error: 'informe a conta do banco' })
    .int('informe a conta do banco')
    .positive('informe a conta do banco')
    .nullish(),
});

export type Cartao = z.infer<typeof campos>;

const INVALIDO = 'Algum dado não está certo. Confira os campos.';

/**
 * O cartão de um gasto ou de uma compra, ou `VALIDACAO` no `cartao_id`. Um cartão novo na ligação tem de
 * estar ativo; o que já estava ligado vale mesmo excluído (o gasto antigo continua no cartão dele).
 */
export function cartaoDe(tx: Banco, id: number, jaLigado = false): DiasDoCartao {
  const linha = lerItem(tx, 'cartao', id);
  if (!linha || (!jaLigado && linha['excluido_em'] !== null)) {
    throw new ErroApi('VALIDACAO', INVALIDO, { cartao_id: 'esse cartão não existe' });
  }
  return {
    dia_fechamento: linha['dia_fechamento'] as number,
    dia_vencimento: linha['dia_vencimento'] as number,
  };
}

/** O lançamento tem alguma ligação: previsão, parcela, dívida, desejo, conta futura ou pagamento de fatura? */
export function temLigacao(l: Linha): boolean {
  return (
    l['entrada_id'] !== null ||
    l['conta_fixa_id'] !== null ||
    l['compra_parcelada_id'] !== null ||
    l['divida_id'] !== null ||
    l['valor_a_receber_id'] !== null ||
    l['desejo_id'] !== null ||
    l['conta_futura_id'] !== null ||
    l['fatura_cartao_id'] !== null
  );
}

/**
 * O mês de caixa está preso à ligação? Ligado a uma previsão, parcela, dívida ou fatura, o lançamento fica no mês
 * dela (RN06), não no da data nem no da fatura. O desejo comprado e a conta futura paga seguem a data, ou a fatura
 * no cartão, como um gasto comum (RN04, RN12), e o que alguém devia conta quando entra (RN07).
 */
export function mesPresoNaLigacao(l: Linha): boolean {
  return (
    temLigacao(l) &&
    l['desejo_id'] === null &&
    l['conta_futura_id'] === null &&
    l['valor_a_receber_id'] === null
  );
}

/**
 * As colunas da ligação de `l`, para passar a outro lançamento que é o mesmo gasto (RN20, RN21): a previsão, a
 * parcela, a dívida, o desejo ou a conta futura, e quem ligou. O mês vai junto só quando está preso à ligação (RN06).
 */
export function ligacaoDe(l: Linha): Linha {
  return {
    entrada_id: l['entrada_id'],
    conta_fixa_id: l['conta_fixa_id'],
    compra_parcelada_id: l['compra_parcelada_id'],
    divida_id: l['divida_id'],
    valor_a_receber_id: l['valor_a_receber_id'],
    desejo_id: l['desejo_id'],
    conta_futura_id: l['conta_futura_id'],
    numero_parcela: l['numero_parcela'],
    ligacao_definida_por: l['ligacao_definida_por'],
    ...(mesPresoNaLigacao(l) ? { mes_caixa: l['mes_caixa'] } : {}),
  };
}

export const cadastroCartoes: DefinicaoCadastro<Cartao> = {
  recurso: 'cartoes',
  tabela: 'cartao',
  oQue: 'o cartão',
  esquemaCriar: semNumeroDeCartao(campos),
  esquemaEditar: semNumeroDeCartao(campos.partial()),
  colunaNoLancamento: 'cartao_id',
  ordem: 'id',
  // Com compra parcelada ou pagamento de fatura ligado (e sem gasto), o cartão também só sai da lista:
  // o banco recusa apagá-lo.
  soMarcarExcluido: (linha, tx) =>
    tx.$client
      .prepare(
        `SELECT 1 FROM compra_parcelada WHERE cartao_id = ?
         UNION ALL SELECT 1 FROM lancamento WHERE fatura_cartao_id = ? LIMIT 1`,
      )
      .get(linha['id'], linha['id']) !== undefined,
  // A conta do banco aceita um cartão só: o excluído a solta, para outro cadastro usar.
  aoMarcarExcluido: { conta_banco_id: null },
  conferir(linha, tx, id) {
    const contaBanco = linha['conta_banco_id'];
    if (contaBanco === null || contaBanco === undefined) return;
    if (!tx.$client.prepare('SELECT 1 FROM conta_banco WHERE id = ?').get(contaBanco)) {
      throw new ErroApi('VALIDACAO', INVALIDO, { conta_banco_id: 'essa conta do banco não existe' });
    }
    const outro = tx.$client
      .prepare('SELECT 1 FROM cartao WHERE conta_banco_id = ? AND id IS NOT ?')
      .get(contaBanco, id);
    if (outro) {
      throw new ErroApi('VALIDACAO', INVALIDO, { conta_banco_id: 'essa conta do banco já tem um cartão' });
    }
  },
  depoisDeEditar(reg, antes, depois, tx) {
    if (
      antes['dia_fechamento'] === depois['dia_fechamento'] &&
      antes['dia_vencimento'] === depois['dia_vencimento']
    ) {
      return;
    }
    const dias: DiasDoCartao = {
      dia_fechamento: depois['dia_fechamento'] as number,
      dia_vencimento: depois['dia_vencimento'] as number,
    };
    const gastos = tx.$client
      // Só os feitos à mão, na tela ou no chat: o do banco fica no mês que a Pluggy mandar (RN08, caso difícil).
      .prepare(`SELECT * FROM lancamento WHERE cartao_id = ? AND origem <> 'banco' ORDER BY id`)
      .all(depois['id']) as Linha[];
    for (const gasto of gastos) {
      if (mesPresoNaLigacao(gasto)) continue;
      const mes = mesDaFatura(String(gasto['data']), dias);
      if (mes !== gasto['mes_caixa']) reg.atualizar('lancamento', gasto['id'] as number, { mes_caixa: mes });
    }
  },
};
