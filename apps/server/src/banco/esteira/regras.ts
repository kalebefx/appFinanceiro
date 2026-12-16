// Passo 6 da esteira (design, seção 5.7), para cada lançamento novo ainda valendo e sem ligação, nesta ordem:
// o lançado à mão (RN21), a baixa automática (RN23) e a regra aprendida (RN26). A categoria da Pluggy já entrou
// no `trazer_do_banco`. Nenhum passo escreve num campo que alguém mais forte que a regra definiu (RN26:
// pessoa > regra > Pluggy > IA). Entradas, contas fixas, lançados à mão e regras são lidos uma vez por busca.
import { formatarReais } from '@appfinanceiro/core';
import { z } from 'zod';
import type { Banco } from '../../db/abrir';
import { executarComando, type Comando, type Registro } from '../../comandos/executar';
import { lerLancamento } from '../../comandos/lancamentos';
import { normalizarTexto } from '../texto';
import { baixaAutomatica, carregarPrevisoes, type Previsoes } from './baixa';
import { carregarLancadosAMao, juntarLancadoAMao, type LancadoAMao } from './lancado-a-mao';

/** O lançamento do banco que os passos olham, com o documento e a descrição do bruto. */
export interface DoBanco {
  id: number;
  sentido: 'entra' | 'sai';
  valor_centavos: number;
  data: string;
  descricao: string;
  cartao_id: number | null;
  categoria_definida_por: string | null;
  documento: string | null;
  /** A descrição do banco, normalizada. */
  texto: string;
}

interface Categoria {
  nome: string;
  tipo: 'gasto' | 'entrada';
}

export interface Regras {
  aMao: LancadoAMao[];
  previsoes: Previsoes;
  porDocumento: Map<string, number>;
  porDescricao: Map<string, number>;
  categorias: Map<number, Categoria>;
}

export function carregarRegras(db: Banco): Regras {
  const porDocumento = new Map<string, number>();
  const porDescricao = new Map<string, number>();
  for (const r of db.$client.prepare('SELECT tipo_chave, chave, categoria_id FROM regra_aprendida').all() as {
    tipo_chave: 'documento' | 'descricao';
    chave: string;
    categoria_id: number;
  }[]) {
    (r.tipo_chave === 'documento' ? porDocumento : porDescricao).set(r.chave, r.categoria_id);
  }
  const categorias = new Map(
    (
      db.$client.prepare('SELECT id, nome, tipo FROM categoria WHERE excluido_em IS NULL').all() as ({
        id: number;
      } & Categoria)[]
    ).map(({ id, ...c }) => [id, c]),
  );
  return {
    aMao: carregarLancadosAMao(db),
    previsoes: carregarPrevisoes(db),
    porDocumento,
    porDescricao,
    categorias,
  };
}

/** Roda o passo 6 nos lançamentos dos brutos novos desta conta. */
export function aplicarRegras(db: Banco, regras: Regras, brutosNovos: number[], execucaoId: number): void {
  if (brutosNovos.length === 0) return;
  const lancamentos = (
    db.$client
      .prepare(
        `SELECT l.id, l.sentido, l.valor_centavos, l.data, l.descricao, l.cartao_id, l.categoria_definida_por,
                b.documento_contraparte AS documento, b.descricao AS descricao_banco
           FROM lancamento l JOIN lancamento_bruto b ON b.id = l.lancamento_bruto_id
          WHERE b.id IN (SELECT value FROM json_each(?)) AND l.estado = 'interpretado'
            AND l.entrada_id IS NULL AND l.conta_fixa_id IS NULL
            AND l.compra_parcelada_id IS NULL AND l.fatura_cartao_id IS NULL
          ORDER BY l.id`,
      )
      .all(JSON.stringify(brutosNovos)) as (Omit<DoBanco, 'texto'> & { descricao_banco: string })[]
  ).map(({ descricao_banco, ...l }): DoBanco => ({ ...l, texto: normalizarTexto(descricao_banco) }));

  for (const l of lancamentos) {
    if (juntarLancadoAMao(db, regras.aMao, l, execucaoId)) continue;
    baixaAutomatica(db, regras.previsoes, l, execucaoId);
    categoriaPorRegra(db, regras, l, execucaoId);
  }
}

const comandoCategoriaPorRegra: Comando<{ lancamento_id: number; categoria_id: number }, null> = {
  nome: 'categoria_por_regra',
  esquema: z.object({
    lancamento_id: z.number().int().positive(),
    categoria_id: z.number().int().positive(),
  }),
  executar(reg, { lancamento_id, categoria_id }, tx) {
    const l = lerLancamento(tx, lancamento_id);
    reg.atualizar('lancamento', lancamento_id, { categoria_id, categoria_definida_por: 'regra' });
    const { nome } = tx.$client.prepare('SELECT nome FROM categoria WHERE id = ?').get(categoria_id) as {
      nome: string;
    };
    return {
      descricao: `${String(l['descricao'])} ${formatarReais(Number(l['valor_centavos']))}: lancei em ${nome}`,
      resultado: null,
    };
  },
};

/** RN26: a regra pelo documento vem antes da regra pela descrição; vale só a categoria do tipo do lançamento. */
function categoriaPorRegra(db: Banco, regras: Regras, l: DoBanco, execucaoId: number): void {
  if (l.categoria_definida_por === 'pessoa' || l.categoria_definida_por === 'regra') return;
  const tipo = l.sentido === 'sai' ? 'gasto' : 'entrada';
  const categoriaId = [
    l.documento === null ? undefined : regras.porDocumento.get(l.documento),
    regras.porDescricao.get(l.texto),
  ].find((id) => id !== undefined && regras.categorias.get(id)?.tipo === tipo);
  if (categoriaId === undefined) return;
  executarComando(
    db,
    comandoCategoriaPorRegra,
    { lancamento_id: l.id, categoria_id: categoriaId },
    { chave: `busca:${execucaoId}:regra:${l.id}`, quem: 'busca' },
  );
}

/**
 * RF28: a pessoa corrigiu a categoria de um lançamento do banco, e isso vira regra, no mesmo comando (um
 * Desfazer volta as duas coisas). Pelo documento, se o bruto tem; senão, pela descrição normalizada.
 * A regra que já existe não muda: a correção vale só para aquele lançamento (RN26, caso difícil).
 */
export function ensinarRegra(reg: Registro, tx: Banco, brutoId: number, categoriaId: number): void {
  const bruto = tx.$client
    .prepare('SELECT documento_contraparte AS documento, descricao FROM lancamento_bruto WHERE id = ?')
    .get(brutoId) as { documento: string | null; descricao: string };
  const [tipo_chave, chave] = bruto.documento
    ? (['documento', bruto.documento] as const)
    : (['descricao', normalizarTexto(bruto.descricao)] as const);
  if (!chave) return;
  if (
    tx.$client
      .prepare('SELECT 1 FROM regra_aprendida WHERE tipo_chave = ? AND chave = ?')
      .get(tipo_chave, chave)
  ) {
    return;
  }
  reg.inserir('regra_aprendida', { tipo_chave, chave, categoria_id: categoriaId });
}
