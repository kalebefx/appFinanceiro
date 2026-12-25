// A porta única para mudar dados (design 5.7, RNF05, RN28). Toda rota e toda ferramenta da IA
// que muda algo passa por aqui: Zod, transação, Chave-Comando e o registro de operações do Desfazer.
import { createHash } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { getTableConfig, type SQLiteTable } from 'drizzle-orm/sqlite-core';
import type { z } from 'zod';
import type { Banco } from '../db/abrir';
import * as schema from '../db/schema';
import { ErroApi, erroDeValidacao } from '../erros';

export type Quem = (typeof schema.QUEM)[number];

// As tabelas que um comando pode mudar. Operação, sessão e execução são do próprio sistema e ficam de fora.
const TABELAS = {
  entrada: schema.entrada,
  excecao_mes: schema.excecao_mes,
  conta_fixa: schema.conta_fixa,
  conta_fixa_status: schema.conta_fixa_status,
  categoria: schema.categoria,
  cartao: schema.cartao,
  compra_parcelada: schema.compra_parcelada,
  divida: schema.divida,
  valor_a_receber: schema.valor_a_receber,
  conta_futura: schema.conta_futura,
  desejo: schema.desejo,
  ajuste_sobra: schema.ajuste_sobra,
  reserva_guardado: schema.reserva_guardado,
  guardado_inicial: schema.guardado_inicial,
  lancamento: schema.lancamento,
  // Filha da lancamento em cascata: entra aqui para o Desfazer devolver as perguntas de um lançamento apagado.
  pergunta: schema.pergunta,
  configuracao: schema.configuracao,
  conexao_pluggy: schema.conexao_pluggy,
  conta_banco: schema.conta_banco,
  regra_aprendida: schema.regra_aprendida,
} satisfies Record<string, SQLiteTable>;

export type NomeTabela = keyof typeof TABELAS;

export type Linha = Record<string, unknown>;

/** O que o comando usa para mudar o banco. Cada chamada vira um `operacao_item`, com o antes e o depois. */
export interface Registro {
  /** Grava a linha e devolve o id. Sem `criado_em`, usa a hora de agora. */
  inserir(tabela: NomeTabela, linha: object): number;
  atualizar(tabela: NomeTabela, id: number, campos: object): void;
  apagar(tabela: NomeTabela, id: number): void;
}

export interface Comando<E, R> {
  nome: string;
  /** O item que o comando muda, quando vem do caminho (`PATCH /lancamentos/7`): entra na impressão do pedido. */
  alvo?: number | string;
  esquema: z.ZodType<E>;
  executar(reg: Registro, entrada: E, tx: Banco): { descricao: string; resultado: R };
}

export interface ContextoComando {
  chave: string;
  quem: Quem;
  /** A mensagem do chat que pediu a operação (só com `quem = 'ia'`). */
  mensagemId?: number;
}

export interface Resposta<R> {
  operacao_id: number;
  resultado: R;
}

interface Mudanca {
  tabela: NomeTabela;
  registro_id: number;
  antes: Linha | null;
  depois: Linha | null;
}

export function executarComando<E, R>(
  db: Banco,
  cmd: Comando<E, R>,
  entrada: unknown,
  ctx: ContextoComando,
): Resposta<R> {
  return rodarComando(db, cmd, entrada, ctx, null);
}

/** O mesmo que `executarComando`, com a operação que esta desfaz (usado só pelo Desfazer). */
export function rodarComando<E, R>(
  db: Banco,
  cmd: Comando<E, R>,
  entrada: unknown,
  ctx: ContextoComando,
  desfazOperacaoId: number | null,
): Resposta<R> {
  // Mesma chave: devolve a resposta da primeira vez, sem rodar nada (docs/api.md, bloco 1, item 4).
  const impressao = impressaoDoPedido(cmd, entrada);
  const repetida = respostaGuardada<R>(db, ctx.chave, cmd.nome, impressao);
  if (repetida) return repetida;

  const lido = cmd.esquema.safeParse(entrada);
  if (!lido.success) throw erroDeValidacao(lido.error);

  return db.$client.transaction((): Resposta<R> => {
    // Confere de novo dentro da transação: nada passa entre a leitura e a gravação.
    const deNovo = respostaGuardada<R>(db, ctx.chave, cmd.nome, impressao);
    if (deNovo) return deNovo;

    const mudancas: Mudanca[] = [];
    const { descricao, resultado } = cmd.executar(criarRegistro(db, mudancas), lido.data, db);

    const agora = new Date().toISOString();
    const op = db
      .insert(schema.operacao)
      .values({
        criado_em: agora,
        chave_comando: ctx.chave,
        comando: cmd.nome,
        pedido_hash: impressao,
        quem: ctx.quem,
        descricao,
        mensagem_id: ctx.mensagemId ?? null,
        desfaz_operacao_id: desfazOperacaoId,
      })
      .returning({ id: schema.operacao.id })
      .get();

    for (const m of mudancas) {
      // Versão = maior versão daquele registro + 1. Calculada item a item, então um registro
      // mudado duas vezes no mesmo comando ganha duas versões seguidas.
      const { versao } = db
        .select({ versao: sql<number>`coalesce(max(${schema.operacao_item.versao}), 0) + 1` })
        .from(schema.operacao_item)
        .where(
          sql`${schema.operacao_item.tabela} = ${m.tabela} AND ${schema.operacao_item.registro_id} = ${m.registro_id}`,
        )
        .get() ?? { versao: 1 };
      db.insert(schema.operacao_item)
        .values({
          criado_em: agora,
          operacao_id: op.id,
          tabela: m.tabela,
          registro_id: m.registro_id,
          versao,
          antes_json: m.antes ? JSON.stringify(m.antes) : null,
          depois_json: m.depois ? JSON.stringify(m.depois) : null,
        })
        .run();
    }

    const resposta: Resposta<R> = { operacao_id: op.id, resultado };
    db.update(schema.operacao)
      .set({ resposta_json: JSON.stringify(resposta) })
      .where(eq(schema.operacao.id, op.id))
      .run();
    return resposta;
  })();
}

/**
 * A resposta já dada a esta chave, para a rota que precisa ler algo de fora (a Pluggy) antes do comando:
 * o pedido repetido devolve a primeira resposta sem chamar ninguém. Chave usada em outro pedido: `CONFLITO`.
 */
export function respostaRepetida<R>(
  db: Banco,
  cmd: { nome: string; alvo?: number | string },
  entrada: unknown,
  chave: string,
): Resposta<R> | undefined {
  return respostaGuardada<R>(db, chave, cmd.nome, impressaoDoPedido(cmd, entrada));
}

/** O corpo mais fundo de verdade tem 3 níveis (itens dentro de uma lista dentro do corpo). */
const NIVEIS_DO_CORPO = 20;

/**
 * O corpo com as chaves em ordem, para o mesmo pedido dar sempre o mesmo texto. Um corpo com milhares de listas uma
 * dentro da outra estouraria a pilha aqui, antes do Zod: passou dos níveis, é `VALIDACAO`.
 */
function emOrdem(valor: unknown, nivel = 0): unknown {
  if (valor === null || typeof valor !== 'object') return valor;
  if (nivel >= NIVEIS_DO_CORPO)
    throw new ErroApi('VALIDACAO', 'O pedido chegou num formato que não entendo.');
  if (Array.isArray(valor)) return valor.map((v) => emOrdem(v, nivel + 1));
  const objeto = valor as Record<string, unknown>;
  return Object.fromEntries(
    Object.keys(objeto)
      .sort()
      .map((k) => [k, emOrdem(objeto[k], nivel + 1)]),
  );
}

/** A impressão do pedido: o comando, o item do caminho e o corpo. O SHA-256 vai em `operacao.pedido_hash`. */
function impressaoDoPedido(cmd: { nome: string; alvo?: number | string }, entrada: unknown): string {
  const texto = JSON.stringify([cmd.nome, cmd.alvo ?? null, emOrdem(entrada ?? null)]);
  return createHash('sha256').update(texto).digest('hex');
}

/**
 * A resposta guardada da chave. A chave vale para um pedido só: usada em outro comando (um desfazer com
 * a chave de um lançamento), em outro item ou com outro corpo, devolver a resposta antiga fingiria que o
 * pedido novo deu certo. Operação gravada antes de existir a impressão (`pedido_hash` vazio) só confere o comando.
 */
function respostaGuardada<R>(
  db: Banco,
  chave: string,
  comando: string,
  impressao: string,
): Resposta<R> | undefined {
  const linha = db
    .select({
      comando: schema.operacao.comando,
      pedido_hash: schema.operacao.pedido_hash,
      resposta_json: schema.operacao.resposta_json,
    })
    .from(schema.operacao)
    .where(eq(schema.operacao.chave_comando, chave))
    .get();
  if (!linha) return undefined;
  if (linha.comando !== comando || (linha.pedido_hash !== null && linha.pedido_hash !== impressao)) {
    throw new ErroApi('CONFLITO', 'Essa chave já foi usada em outro pedido. Tente de novo.');
  }
  if (!linha.resposta_json) return undefined;
  return JSON.parse(linha.resposta_json) as Resposta<R>;
}

// ---- O registro: muda o banco e anota cada mudança ----

const COLUNAS = new Map<NomeTabela, Set<string>>(
  Object.entries(TABELAS).map(([nome, tabela]) => [
    nome as NomeTabela,
    new Set(getTableConfig(tabela).columns.map((c) => c.name)),
  ]),
);

/** Só nomes de coluna que existem no schema chegam ao SQL; o resto é recusado. */
function colunasDe(tabela: NomeTabela, campos: Linha): string[] {
  const conhecidas = COLUNAS.get(tabela);
  const nomes = Object.keys(campos).filter((k) => campos[k] !== undefined);
  for (const nome of nomes) {
    if (!conhecidas?.has(nome)) throw new Error(`A coluna ${tabela}.${nome} não existe.`);
  }
  return nomes;
}

// Os filhos que o banco apaga em cascata junto com cada tabela (ex.: as exceções de uma entrada).
// O Registro apaga e anota cada um antes da linha-mãe, para o Desfazer conseguir devolver tudo.
const FILHOS_EM_CASCATA = new Map<NomeTabela, { tabela: NomeTabela; coluna: string }[]>();
for (const [nome, tabela] of Object.entries(TABELAS) as [NomeTabela, SQLiteTable][]) {
  for (const fk of getTableConfig(tabela).foreignKeys) {
    if (fk.onDelete !== 'cascade') continue;
    const ref = fk.reference();
    const mae = Object.entries(TABELAS).find(([, t]) => t === ref.foreignTable)?.[0] as
      NomeTabela | undefined;
    const coluna = ref.columns[0]?.name;
    if (!mae || !coluna) continue;
    FILHOS_EM_CASCATA.set(mae, [...(FILHOS_EM_CASCATA.get(mae) ?? []), { tabela: nome, coluna }]);
  }
}

function lerLinha(db: Banco, tabela: NomeTabela, id: number): Linha | undefined {
  return db.$client.prepare(`SELECT * FROM "${tabela}" WHERE id = ?`).get(id) as Linha | undefined;
}

function lerOuFalhar(db: Banco, tabela: NomeTabela, id: number): Linha {
  const linha = lerLinha(db, tabela, id);
  if (!linha) throw new ErroApi('NAO_ENCONTRADO', 'Não achei esse item. Ele pode ter sido apagado.');
  return linha;
}

// Tabelas que dividem a linha com o que não pode ir para o registro: só estas colunas entram no antes e no
// depois. A `configuracao` ainda tem as colunas da senha antiga na linha do horário e do tema
// (foco da revisão 5 do plano da S02). O Desfazer volta só elas.
const COLUNAS_NO_REGISTRO: Partial<Record<NomeTabela, readonly string[]>> = {
  configuracao: ['id', 'horario_notificacao', 'tema'],
};

function paraRegistro(tabela: NomeTabela, linha: Linha): Linha {
  const colunas = COLUNAS_NO_REGISTRO[tabela];
  return colunas ? Object.fromEntries(colunas.map((c) => [c, linha[c]])) : linha;
}

function criarRegistro(db: Banco, mudancas: Mudanca[]): Registro {
  return {
    inserir(tabela, linha) {
      const campos: Linha = { criado_em: new Date().toISOString(), ...(linha as Linha) };
      const nomes = colunasDe(tabela, campos);
      const info = db.$client
        .prepare(
          `INSERT INTO "${tabela}" (${nomes.map((n) => `"${n}"`).join(', ')}) VALUES (${nomes.map(() => '?').join(', ')})`,
        )
        .run(...nomes.map((n) => campos[n]));
      const id = Number(info.lastInsertRowid);
      mudancas.push({
        tabela,
        registro_id: id,
        antes: null,
        depois: paraRegistro(tabela, lerOuFalhar(db, tabela, id)),
      });
      return id;
    },
    atualizar(tabela, id, campos) {
      const antes = paraRegistro(tabela, lerOuFalhar(db, tabela, id));
      const nomes = colunasDe(tabela, campos as Linha).filter((n) => n !== 'id');
      if (nomes.length > 0) {
        db.$client
          .prepare(`UPDATE "${tabela}" SET ${nomes.map((n) => `"${n}" = ?`).join(', ')} WHERE id = ?`)
          .run(...nomes.map((n) => (campos as Linha)[n]), id);
      }
      mudancas.push({
        tabela,
        registro_id: id,
        antes,
        depois: paraRegistro(tabela, lerOuFalhar(db, tabela, id)),
      });
    },
    apagar(tabela, id) {
      const antes = paraRegistro(tabela, lerOuFalhar(db, tabela, id));
      for (const filho of FILHOS_EM_CASCATA.get(tabela) ?? []) {
        const ids = db.$client
          .prepare(`SELECT id FROM "${filho.tabela}" WHERE "${filho.coluna}" = ? ORDER BY id`)
          .all(id) as { id: number }[];
        for (const linha of ids) this.apagar(filho.tabela, linha.id);
      }
      db.$client.prepare(`DELETE FROM "${tabela}" WHERE id = ?`).run(id);
      mudancas.push({ tabela, registro_id: id, antes, depois: null });
    },
  };
}
