// Consultas de lançamentos (docs/api.md, bloco 4): a busca com páginas e as somas. Só leem; a tela Lançamentos
// e as ferramentas `buscar_lancamentos` e `somar` do chat usam as mesmas funções.
import { ehEstorno, type Centavos, type Data, type Mes } from '@appfinanceiro/core';
import type Database from 'better-sqlite3';
import { normalizarTexto } from '../banco/texto';
import type { Linha } from '../comandos/executar';
import type { Banco } from '../db/abrir';
import { ErroApi } from '../erros';
import { lerOcupacoes, ocupaDe, type LinhaLancamento } from '../sobra/carregar';

/** O lançamento como o GET /lancamentos já devolve hoje: todas as colunas da tabela. */
export type LancamentoDaApi = Linha;

export interface FiltroLancamentos {
  mes?: Mes | undefined;
  de?: Data | undefined;
  ate?: Data | undefined;
  categoria_id?: number | undefined;
  conferido?: 0 | 1 | undefined;
  origem?: 'banco' | 'chat' | 'tela' | undefined;
  busca?: string | undefined;
  cursor?: string | undefined;
  limite?: number | undefined;
}

const POR_PAGINA = 50;

// A busca compara sem acento e sem diferenciar maiúscula, do mesmo jeito que as regras aprendidas comparam.
// A função vai para o SQLite uma vez por conexão.
const comSemAcento = new WeakSet<Database.Database>();
function ligarSemAcento(db: Banco): void {
  if (comSemAcento.has(db.$client)) return;
  db.$client.function('sem_acento', { deterministic: true }, (texto: unknown) =>
    typeof texto === 'string' ? normalizarTexto(texto) : null,
  );
  comSemAcento.add(db.$client);
}

/** O cursor é `AAAA-MM-DD_id`, o último item da página anterior. */
const CURSOR = /^(\d{4}-\d{2}-\d{2})_(\d+)$/;

/**
 * Os lançamentos do filtro, dos mais novos para os mais velhos, 50 por página. A ordem é a data e, no mesmo dia, o
 * id: o cursor guarda os dois, e a próxima página não repete nem pula nada. A `busca` usa `instr`, não `LIKE`,
 * então `%` e `_` são letras comuns.
 */
export function buscarLancamentos(
  db: Banco,
  f: FiltroLancamentos,
): { itens: LancamentoDaApi[]; proximo_cursor: string | null } {
  const cursor = f.cursor === undefined ? null : CURSOR.exec(f.cursor);
  if (cursor === null && f.cursor !== undefined) {
    throw new ErroApi('VALIDACAO', 'O cursor não está certo.', { cursor: 'cursor inválido' });
  }
  ligarSemAcento(db);
  const limite = Math.min(Math.max(f.limite ?? POR_PAGINA, 1), POR_PAGINA);
  const busca = f.busca === undefined ? '' : normalizarTexto(f.busca);
  const linhas = db.$client
    .prepare(
      `SELECT * FROM lancamento
        WHERE (:mes IS NULL OR mes_caixa = :mes)
          AND (:de IS NULL OR data >= :de)
          AND (:ate IS NULL OR data <= :ate)
          AND (:categoria_id IS NULL OR categoria_id = :categoria_id)
          AND (:conferido IS NULL OR conferido = :conferido)
          AND (:origem IS NULL OR origem = :origem)
          AND (:busca = '' OR instr(sem_acento(descricao), :busca) > 0)
          AND (:cursor_data IS NULL OR data < :cursor_data OR (data = :cursor_data AND id < :cursor_id))
        ORDER BY data DESC, id DESC LIMIT :limite`,
    )
    .all({
      mes: f.mes ?? null,
      de: f.de ?? null,
      ate: f.ate ?? null,
      categoria_id: f.categoria_id ?? null,
      conferido: f.conferido ?? null,
      origem: f.origem ?? null,
      busca,
      cursor_data: cursor?.[1] ?? null,
      cursor_id: cursor ? Number(cursor[2]) : null,
      limite: limite + 1,
    }) as (LancamentoDaApi & { id: number; data: string })[];
  const itens = linhas.slice(0, limite);
  const ultimo = itens.at(-1);
  return {
    itens,
    proximo_cursor: linhas.length > limite && ultimo ? `${ultimo.data}_${ultimo.id}` : null,
  };
}

export interface Soma {
  grupo: string;
  rotulo: string;
  total_centavos: Centavos;
  quantidade: number;
}

type LinhaDaSoma = LinhaLancamento & { categoria_id: number | null; categoria_nome: string | null };

/**
 * Quanto foi gasto no período (a `data` entre `de` e `ate`, como na busca), por categoria ou por mês de caixa.
 * Soma só os gastos interpretados; o estorno no cartão (RN08) desconta, e o que está fora da conta não entra.
 * Por categoria, o maior total primeiro; por mês, na ordem dos meses.
 */
export function somarLancamentos(
  db: Banco,
  p: { de: Data; ate: Data; agrupar: 'categoria' | 'mes' },
): Soma[] {
  const linhas = db.$client
    .prepare(
      `SELECT l.id, l.sentido, l.valor_centavos, l.data, l.mes_caixa, l.estado, l.entrada_id, l.conta_fixa_id,
              l.cartao_id, l.compra_parcelada_id, l.numero_parcela, l.divida_id, l.desejo_id, l.conta_futura_id, l.valor_a_receber_id, l.fatura_cartao_id, l.fatura_mes, l.motivo_fora,
              l.categoria_id, c.nome AS categoria_nome
         FROM lancamento l LEFT JOIN categoria c ON c.id = l.categoria_id
        WHERE l.estado = 'interpretado' AND l.data BETWEEN ? AND ?
          AND (l.sentido = 'sai' OR l.cartao_id IS NOT NULL)
        ORDER BY l.data, l.id`,
    )
    .all(p.de, p.ate) as LinhaDaSoma[];
  const ocupacoes = lerOcupacoes(db);

  const grupos = new Map<string, Soma>();
  for (const l of linhas) {
    const estorno = ehEstorno({ ...l, ocupa: ocupaDe(l, ocupacoes) });
    if (l.sentido === 'entra' && !estorno) continue;
    const [grupo, rotulo] =
      p.agrupar === 'mes'
        ? [l.mes_caixa, l.mes_caixa]
        : l.categoria_id === null
          ? ['sem_categoria', 'Sem categoria']
          : [String(l.categoria_id), l.categoria_nome ?? ''];
    const soma = grupos.get(grupo) ?? { grupo, rotulo, total_centavos: 0, quantidade: 0 };
    soma.total_centavos += estorno ? -l.valor_centavos : l.valor_centavos;
    soma.quantidade++;
    grupos.set(grupo, soma);
  }
  const somas = [...grupos.values()];
  return p.agrupar === 'mes'
    ? somas.sort((a, b) => a.grupo.localeCompare(b.grupo))
    : somas.sort((a, b) => b.total_centavos - a.total_centavos);
}
