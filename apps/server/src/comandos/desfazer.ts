// Desfazer (RNF05, RN28): aplica o inverso de uma operação, como uma operação nova.
// Só passa se cada registro mudado ainda está como a operação deixou (o que veio depois e já foi desfeito não conta).
import { eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Banco } from '../db/abrir';
import { operacao, operacao_item } from '../db/schema';
import { ErroApi } from '../erros';
import {
  rodarComando,
  type Comando,
  type ContextoComando,
  type Linha,
  type NomeTabela,
  type Registro,
} from './executar';

const MUDOU_DEPOIS = 'Isso mudou depois. Desfaça a mudança mais recente primeiro.';
const REPETIDO = 'Já existe outro item igual a este. Mude ou exclua o outro antes de desfazer.';
const EM_USO = 'Isso já está em uso. Desfaça antes o que usa este item.';
const USA_EXCLUIDO = 'Algo que isso usa foi excluído. Desfaça antes a exclusão.';
const VEIO_DO_BANCO = 'O que veio do banco não some. Para tirar da conta, exclua o lançamento.';

const comandoDesfazer: Comando<{ operacao_id: number }, null> = {
  nome: 'desfazer',
  esquema: z.object({ operacao_id: z.number().int().positive() }),
  executar(reg, { operacao_id }, tx) {
    const original = tx.select().from(operacao).where(eq(operacao.id, operacao_id)).get();
    if (!original) throw new ErroApi('NAO_ENCONTRADO', 'Não achei essa mudança.');
    // O bruto continua lá: desfazer o lançamento que veio do banco o deixaria órfão (modelo de dados, bloco 5).
    if (original.comando === 'trazer_do_banco') throw new ErroApi('CONFLITO', VEIO_DO_BANCO);

    const jaDesfeita = tx
      .select({ id: operacao.id })
      .from(operacao)
      .where(eq(operacao.desfaz_operacao_id, operacao_id))
      .get();
    if (jaDesfeita) throw new ErroApi('CONFLITO', 'Isso já foi desfeito.');

    const itens = tx
      .select()
      .from(operacao_item)
      .where(eq(operacao_item.operacao_id, operacao_id))
      .orderBy(operacao_item.id)
      .all();

    // Cada registro tem de estar como esta operação deixou: depois dela, só mudanças que já foram desfeitas.
    for (const item of itens) {
      const daOperacao = Math.max(
        ...itens
          .filter((i) => i.tabela === item.tabela && i.registro_id === item.registro_id)
          .map((i) => i.versao),
      );
      const depois = tx
        .select({ operacao_id: operacao_item.operacao_id })
        .from(operacao_item)
        .where(
          sql`${operacao_item.tabela} = ${item.tabela} AND ${operacao_item.registro_id} = ${item.registro_id} AND ${operacao_item.versao} > ${daOperacao}`,
        )
        .all();
      if (!seAnulam(tx, new Set(depois.map((d) => d.operacao_id)))) {
        throw new ErroApi('CONFLITO', MUDOU_DEPOIS);
      }
    }

    // O inverso, na ordem contrária.
    for (const item of [...itens].reverse()) {
      const tabela = item.tabela as NomeTabela;
      const antes = item.antes_json ? (JSON.parse(item.antes_json) as Linha) : null;
      if (!antes) {
        apagarOuAvisar(reg, tabela, item.registro_id); // foi criado: apaga
      } else if (!item.depois_json) {
        voltarOuAvisar(() => reg.inserir(tabela, antes)); // foi apagado: volta com o mesmo id
      } else {
        voltarOuAvisar(() => reg.atualizar(tabela, item.registro_id, antes)); // foi mudado: volta ao antes
      }
    }

    return { descricao: `Desfez: ${original.descricao}`, resultado: null };
  },
};

// Algo criado depois passou a usar este registro (um gasto na categoria nova): o banco recusa apagar.
function apagarOuAvisar(reg: Registro, tabela: NomeTabela, id: number): void {
  try {
    reg.apagar(tabela, id);
  } catch (erro) {
    // O SQLite responde "FOREIGN KEY constraint failed" (código _FOREIGNKEY, ou _TRIGGER no ON DELETE RESTRICT).
    if (erro instanceof Error && erro.message.includes('FOREIGN KEY constraint failed')) {
      throw new ErroApi('CONFLITO', EM_USO);
    }
    throw erro;
  }
}

// Algo criado depois ocupou o lugar (outra categoria ativa com o mesmo nome): o índice único recusa voltar.
// Ou o item aponta para algo apagado depois (o gasto da categoria que foi excluída): o banco recusa a ligação.
function voltarOuAvisar(fn: () => unknown): void {
  try {
    fn();
  } catch (erro) {
    if (erro instanceof Error && erro.message.includes('UNIQUE constraint failed')) {
      throw new ErroApi('CONFLITO', REPETIDO);
    }
    if (erro instanceof Error && erro.message.includes('FOREIGN KEY constraint failed')) {
      throw new ErroApi('CONFLITO', USA_EXCLUIDO);
    }
    throw erro;
  }
}

/**
 * As operações de `ids` (as que mexeram no registro depois) se anulam quando formam cadeias
 * "mudança → desfazer" de tamanho par: mudar e desfazer volta ao estado de antes;
 * mudar, desfazer e desfazer o desfazer deixa a mudança valendo.
 */
function seAnulam(tx: Banco, ids: Set<number>): boolean {
  if (ids.size === 0) return true;
  const ops = tx
    .select({ id: operacao.id, desfaz: operacao.desfaz_operacao_id })
    .from(operacao)
    .where(inArray(operacao.id, [...ids]))
    .all();
  const quemDesfaz = new Map(ops.filter((o) => o.desfaz !== null).map((o) => [o.desfaz, o.id]));
  for (const inicio of ops.filter((o) => o.desfaz === null || !ids.has(o.desfaz))) {
    let tamanho = 1;
    let atual: number | undefined = quemDesfaz.get(inicio.id);
    while (atual !== undefined) {
      tamanho++;
      atual = quemDesfaz.get(atual);
    }
    if (tamanho % 2 !== 0) return false;
  }
  return true;
}

/**
 * Depois de "desfazer o desfazer", a mudança original vale de novo. Desfazê-la outra vez é desfazer o
 * último desfazer da cadeia (cada operação só pode ser desfeita uma vez). Com um número ímpar de
 * desfazer na cadeia, a mudança está desfeita e a checagem do comando responde "Isso já foi desfeito.".
 */
function alvoDoDesfazer(db: Banco, operacaoId: number): number {
  let atual = operacaoId;
  let quantos = 0;
  for (;;) {
    const proximo = db
      .select({ id: operacao.id })
      .from(operacao)
      .where(eq(operacao.desfaz_operacao_id, atual))
      .get();
    if (!proximo) break;
    atual = proximo.id;
    quantos++;
  }
  return quantos > 0 && quantos % 2 === 0 ? atual : operacaoId;
}

export function desfazer(db: Banco, operacaoId: number, ctx: ContextoComando): { operacao_id: number } {
  const alvo = alvoDoDesfazer(db, operacaoId);
  const { operacao_id } = rodarComando(db, comandoDesfazer, { operacao_id: alvo }, ctx, alvo);
  return { operacao_id };
}
