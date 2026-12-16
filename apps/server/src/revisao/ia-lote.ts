// O passo 7 da busca (design, seção 5.7): a revisão do dia. Os lançamentos do banco que ainda estão sem
// categoria vão para a IA numa chamada só, embalados (seguranca-e-operacao, bloco 5). A resposta é conferida
// com Zod: o que vem certo vira `classificar_pela_ia`; o que vem vazio ou fora da lista vira pergunta. Sem a
// IA (sem chave, fora do ar, lenta, no limite do dia ou com resposta fora do formato), a revisão sai com
// "IA pausada" e tudo vira pergunta, com as categorias mais usadas no mês (docs/agente.md, item 12).
import { hojeEmSaoPaulo, mesDe, type Data } from '@appfinanceiro/core';
import { z } from 'zod';
import type { Banco } from '../db/abrir';
import { comandoClassificarPelaIa, comandoPerguntarCategoria } from '../comandos/revisao';
import { executarComando } from '../comandos/executar';
import type { CategoriaParaClassificar, Classificador, ItemParaClassificar } from './classificador';

/** No máximo 50 lançamentos por chamada; o resto fica para a próxima revisão. */
const LOTE = 50;
/** O plano grátis da Groq dá cerca de 1.000 pedidos por dia (docs/agente.md, item 9). */
export const LIMITE_PEDIDOS_DIA = 1000;
/** Texto do banco vai cortado em 80 caracteres (seguranca-e-operacao, bloco 5, item 1). */
const TAMANHO_DO_TEXTO = 80;
const TAMANHO_DO_ERRO = 500;
/** O começo do `erro` da execução da revisão que rodou sem a IA: é assim que o `GET /revisao` sabe. */
export const PAUSADA = 'IA pausada: ';

type Tipo = 'gasto' | 'entrada';
const tipoDe = (sentido: 'entra' | 'sai'): Tipo => (sentido === 'sai' ? 'gasto' : 'entrada');

interface SemCategoria {
  id: number;
  sentido: 'entra' | 'sai';
  valor_centavos: number;
  descricao: string;
  descricao_banco: string;
  nome: string | null;
  documento: string | null;
}

interface Categoria {
  id: number;
  nome: string;
  tipo: Tipo;
  codigo: string | null;
}

interface Sugestao {
  categoriaId: number | null;
  opcoes: number[];
}

// ---- Texto embalado ----

/** CPF e CNPJ só com o miolo à mostra: `***.456.789-**` e `**.345.678/0001-**`. */
export function mascararDocumento(documento: string): string {
  const d = documento.replace(/\D/g, '');
  if (d.length === 11) return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`;
  if (d.length === 14) return `**.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-**`;
  return '***';
}

const CNPJ_NO_TEXTO = /\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g;
// Quebras de linha e outros caracteres de controle, que poderiam fingir o fim do bloco de dados.
// eslint-disable-next-line no-control-regex
const CONTROLE = /[\x00-\x1f\x7f\u2028\u2029]+/g;
const CPF_NO_TEXTO = /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g;

/** O texto do banco como vai para a IA: sem quebra de linha, com o CPF e o CNPJ mascarados, até 80 caracteres. */
export function embalar(texto: string): string {
  return texto
    .replace(CONTROLE, ' ')
    .replace(CNPJ_NO_TEXTO, mascararDocumento)
    .replace(CPF_NO_TEXTO, mascararDocumento)
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, TAMANHO_DO_TEXTO);
}

// ---- Leituras ----

/**
 * Os lançamentos do banco que valem, sem categoria, sem ligação e sem pergunta aberta (nem pergunta de
 * categoria já feita), de um sentido que tem categoria. Os mais novos primeiro.
 */
function lerSemCategoria(db: Banco, tipos: Set<Tipo>): SemCategoria[] {
  const sentidos = [...tipos].map((t) => (t === 'gasto' ? 'sai' : 'entra'));
  return db.$client
    .prepare(
      `SELECT l.id, l.sentido, l.valor_centavos, l.descricao, b.descricao AS descricao_banco,
              b.nome_contraparte AS nome, b.documento_contraparte AS documento
         FROM lancamento l JOIN lancamento_bruto b ON b.id = l.lancamento_bruto_id
        WHERE l.estado = 'interpretado' AND l.categoria_id IS NULL
          AND l.sentido IN (SELECT value FROM json_each(?))
          AND l.entrada_id IS NULL AND l.conta_fixa_id IS NULL
          AND l.compra_parcelada_id IS NULL AND l.fatura_cartao_id IS NULL
          AND NOT EXISTS (SELECT 1 FROM pergunta p WHERE p.lancamento_id = l.id
                            AND (p.resposta IS NULL OR p.tipo = 'categoria'))
        ORDER BY l.data DESC, l.id DESC
        LIMIT ?`,
    )
    .all(JSON.stringify(sentidos), LOTE) as SemCategoria[];
}

function lerCategorias(db: Banco): Categoria[] {
  return db.$client
    .prepare('SELECT id, nome, tipo, codigo FROM categoria WHERE excluido_em IS NULL ORDER BY ordem, id')
    .all() as Categoria[];
}

/** As 3 categorias mais usadas no mês, de cada tipo; no empate, a ordem da lista. */
function maisUsadas(db: Banco, mes: string): Record<Tipo, number[]> {
  const linhas = db.$client
    .prepare(
      `SELECT c.id, c.tipo FROM categoria c
         LEFT JOIN lancamento l ON l.categoria_id = c.id AND l.mes_caixa = ? AND l.estado = 'interpretado'
        WHERE c.excluido_em IS NULL
        GROUP BY c.id ORDER BY count(l.id) DESC, c.ordem, c.id`,
    )
    .all(mes) as { id: number; tipo: Tipo }[];
  const doTipo = (tipo: Tipo) =>
    linhas
      .filter((c) => c.tipo === tipo)
      .slice(0, 3)
      .map((c) => c.id);
  return { gasto: doTipo('gasto'), entrada: doTipo('entrada') };
}

function pedidosHoje(db: Banco, dia: Data): number {
  return db.$client
    .prepare('SELECT coalesce(sum(pedidos), 0) FROM uso_ia WHERE dia = ?')
    .pluck()
    .get(dia) as number;
}

/** O uso é medição, como a `execucao`: entra direto, sem comando nem Desfazer. */
function somarUso(db: Banco, dia: Data, modelo: string, entrada: number, saida: number): void {
  db.$client
    .prepare(
      `INSERT INTO uso_ia (criado_em, dia, modelo, pedidos, tokens_entrada, tokens_saida)
       VALUES (?, ?, ?, 1, ?, ?)
       ON CONFLICT (dia, modelo) DO UPDATE SET pedidos = pedidos + 1,
         tokens_entrada = tokens_entrada + excluded.tokens_entrada,
         tokens_saida = tokens_saida + excluded.tokens_saida`,
    )
    .run(new Date().toISOString(), dia, modelo, entrada, saida);
}

// ---- A IA ----

const respostaDaIa = z.array(
  z.object({
    id: z.number().int(),
    categoria: z.string().nullable(),
    opcoes: z.array(z.string()),
  }),
);

type Lido = { sugestoes: Map<number, Sugestao> } | { pausada: string };

/**
 * Uma chamada só para o lote. A resposta é conferida: fora do formato, nada vale (IA pausada). Dentro do
 * formato, cada código tem de ser de uma categoria do tipo do lançamento; o resto é ignorado.
 */
async function perguntarAIa(
  db: Banco,
  ia: Classificador | null,
  itens: SemCategoria[],
  categorias: Categoria[],
  dia: Data,
): Promise<Lido> {
  if (!ia) return { pausada: 'sem a chave da IA' };
  if (pedidosHoje(db, dia) >= LIMITE_PEDIDOS_DIA) return { pausada: 'limite de pedidos do dia' };

  const tipos = new Set(itens.map((i) => tipoDe(i.sentido)));
  const lista: CategoriaParaClassificar[] = categorias
    .filter((c) => tipos.has(c.tipo))
    .map((c) => ({ codigo: String(c.id), nome: c.nome }));
  const paraIa: ItemParaClassificar[] = itens.map((i) => ({
    id: i.id,
    descricao: embalar(i.descricao_banco),
    nome: i.nome === null ? null : embalar(i.nome),
    documento_mascarado: i.documento === null ? null : mascararDocumento(i.documento),
    valor_centavos: i.valor_centavos,
    sentido: i.sentido,
  }));

  let resposta;
  try {
    resposta = await ia.classificar(paraIa, lista);
  } catch (erro) {
    return { pausada: `a IA não respondeu: ${erro instanceof Error ? erro.message : String(erro)}` };
  }
  somarUso(db, dia, ia.modelo, resposta.tokens_entrada, resposta.tokens_saida);

  const lido = respostaDaIa.safeParse(resposta.respostas);
  if (!lido.success) return { pausada: 'a resposta da IA veio fora do formato' };

  const porId = new Map(categorias.map((c) => [String(c.id), c]));
  const sentidoDe = new Map(itens.map((i) => [i.id, i.sentido]));
  const sugestoes = new Map<number, Sugestao>();
  for (const r of lido.data) {
    const sentido = sentidoDe.get(r.id);
    if (!sentido) continue;
    const valida = (codigo: string | null) => {
      const c = codigo === null ? undefined : porId.get(codigo);
      return c?.tipo === tipoDe(sentido) ? c.id : null;
    };
    const opcoes = [...new Set(r.opcoes.map(valida).filter((id) => id !== null))].slice(0, 3);
    sugestoes.set(r.id, { categoriaId: valida(r.categoria), opcoes });
  }
  return { sugestoes };
}

// ---- A revisão ----

/** Grava a classificação ou a pergunta de cada item. Devolve quantos itens foram decididos. */
function aplicar(
  db: Banco,
  itens: SemCategoria[],
  lido: Lido,
  categorias: Categoria[],
  mes: string,
  execucaoId: number,
): number {
  const sugestoes = 'sugestoes' in lido ? lido.sugestoes : new Map<number, Sugestao>();
  const usadas = maisUsadas(db, mes);
  const nome = new Map(categorias.map((c) => [c.id, c.nome]));
  const outro = categorias.find((c) => c.codigo === 'outro');
  // RN26: a IA é a mais fraca. Se alguém classificou enquanto ela respondia, a resposta dela é descartada.
  const aindaSemCategoria = db.$client
    .prepare("SELECT 1 FROM lancamento WHERE id = ? AND categoria_id IS NULL AND estado = 'interpretado'")
    .pluck();
  let decididos = 0;

  for (const item of itens) {
    if (!aindaSemCategoria.get(item.id)) continue;
    const sugestao = sugestoes.get(item.id);
    const ctx = (passo: string) => ({
      chave: `revisao:${execucaoId}:${passo}:${item.id}`,
      quem: 'ia' as const,
    });
    if (sugestao?.categoriaId != null) {
      executarComando(
        db,
        comandoClassificarPelaIa,
        { lancamento_id: item.id, categoria_id: sugestao.categoriaId },
        ctx('categoria'),
      );
    } else {
      const ids = sugestao?.opcoes.length ? sugestao.opcoes : usadas[tipoDe(item.sentido)];
      // "Outro" no fim, quando é do tipo: a pessoa sempre tem uma saída.
      const comOutro =
        outro && outro.tipo === tipoDe(item.sentido) && !ids.includes(outro.id) ? [...ids, outro.id] : ids;
      executarComando(
        db,
        comandoPerguntarCategoria,
        {
          lancamento_id: item.id,
          opcoes: comOutro.map((id) => nome.get(id) ?? ''),
          criada_por: 'sugestoes' in lido ? 'ia' : 'busca',
        },
        ctx('pergunta'),
      );
    }
    decididos++;
  }
  return decididos;
}

/** A IA desiste em 30 s: uma revisão "rodando" há mais de 5 minutos é de um servidor que parou no meio dela. */
const PRESA_MS = 5 * 60 * 1000;

/**
 * Abre a execução. A revisão que ficou presa em "rodando" vira "falhou" antes, senão travaria as próximas (só pode
 * haver uma rodando por rotina).
 */
function abrirExecucao(db: Banco, agora: Date): number {
  const inicio = agora.toISOString();
  db.$client
    .prepare(
      `UPDATE execucao SET resultado = 'falhou', erro = 'o servidor parou no meio da revisão', fim_em = ?
        WHERE rotina = 'revisao' AND resultado = 'rodando' AND inicio_em < ?`,
    )
    .run(inicio, new Date(agora.getTime() - PRESA_MS).toISOString());
  const info = db.$client
    .prepare(
      `INSERT INTO execucao (criado_em, rotina, gatilho, inicio_em, resultado) VALUES (?, 'revisao', 'agenda', ?, 'rodando')`,
    )
    .run(inicio, inicio);
  return Number(info.lastInsertRowid);
}

/**
 * Fecha a execução. A "IA pausada" não é falha: a revisão rodou, e o `erro` guarda só o motivo da pausa,
 * que o `GET /revisao` lê como `ia_pausada`.
 */
function fecharExecucao(
  db: Banco,
  id: number,
  resultado: 'ok' | 'sem_novidade' | 'falhou',
  erro: string | null,
  novos: number | null,
): void {
  db.$client
    .prepare('UPDATE execucao SET resultado = ?, erro = ?, novos = ?, fim_em = ? WHERE id = ?')
    .run(resultado, erro?.slice(0, TAMANHO_DO_ERRO) ?? null, novos, new Date().toISOString(), id);
}

/** Roda a revisão. Nunca derruba quem chamou: a falha fica na `execucao` e no log. */
export async function rodarRevisao(db: Banco, ia: Classificador | null, agora: Date): Promise<void> {
  let execucaoId: number;
  try {
    execucaoId = abrirExecucao(db, agora);
  } catch (erro) {
    // Outra revisão está rodando agora: esta não roda, e a próxima busca chama de novo.
    console.error(`Revisão não começou: ${erro instanceof Error ? erro.message : String(erro)}`);
    return;
  }
  try {
    const dia = hojeEmSaoPaulo(agora);
    const categorias = lerCategorias(db);
    const itens = lerSemCategoria(db, new Set(categorias.map((c) => c.tipo)));
    if (itens.length === 0) {
      fecharExecucao(db, execucaoId, 'sem_novidade', ia ? null : `${PAUSADA}sem a chave da IA`, 0);
      return;
    }
    const lido = await perguntarAIa(db, ia, itens, categorias, dia);
    const novos = db.$client.transaction(() =>
      aplicar(db, itens, lido, categorias, mesDe(dia), execucaoId),
    )();
    fecharExecucao(db, execucaoId, 'ok', 'pausada' in lido ? `${PAUSADA}${lido.pausada}` : null, novos);
  } catch (erro) {
    const motivo = (erro instanceof Error ? erro.message : String(erro)).trim() || 'erro sem mensagem';
    console.error(`Revisão ${execucaoId} falhou: ${motivo.slice(0, TAMANHO_DO_ERRO)}`);
    try {
      fecharExecucao(db, execucaoId, 'falhou', motivo, null);
    } catch (erroAoFechar) {
      console.error(`Revisão ${execucaoId}: não gravou a falha: ${String(erroAoFechar)}`);
    }
  }
}
