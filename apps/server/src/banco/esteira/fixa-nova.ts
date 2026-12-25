// RF67, RN25: o mesmo pagamento 2 meses seguidos perto do mesmo dia vira pergunta, uma vez só. A chave da pergunta é
// de quem recebe: o "não" fica guardado e ela não volta. A conta do "se repete" é do packages/core.
import {
  formatarReais,
  mesDe,
  repetidos,
  somarMeses,
  type Data,
  type Movimento,
  type Repetido,
} from '@appfinanceiro/core';
import type { Banco } from '../../db/abrir';
import type { TIPOS_CONTA_FIXA } from '../../db/schema';
import { limparTextoDoBanco } from '../../texto';
import { traduzirCategoriaPluggy, type CodigoCategoria } from '../categorias-pluggy';
import { normalizarTexto } from '../texto';
import { CATEGORIA_PAGAMENTO_DE_CARTAO } from './fatura';
import { confirmadoSolto, lerNovos } from './novos';
import { perguntarUmaVez } from './pergunta';

export const RESPOSTAS_DA_FIXA_NOVA = { sim: 'Sim, é conta fixa', nao: 'Não' } as const;

/** Um pagamento que o banco mostrou, com o que o cadastro precisa para reconhecer o próximo. */
export interface MovimentoDoBanco extends Movimento {
  id: number | string;
  nome: string;
  documento: string | null;
  /** O nome no extrato, só quando não há documento: é por ele que a conta reconhece o próximo. */
  nome_extrato: string | null;
  categoria: string | null;
}

export function movimentoDoBanco(m: {
  id: number | string;
  data: Data;
  valor_centavos: number;
  descricao: string;
  nome: string | null;
  documento: string | null;
  categoria: string | null;
}): MovimentoDoBanco {
  const descricao = limparTextoDoBanco(m.descricao);
  const nome_extrato = m.documento === null ? normalizarTexto(descricao).slice(0, 200) : null;
  return {
    id: m.id,
    data: m.data,
    valor_centavos: m.valor_centavos,
    chave: m.documento ?? (nome_extrato as string),
    nome: (limparTextoDoBanco(m.nome) || descricao || 'Conta do banco').slice(0, 200),
    documento: m.documento,
    nome_extrato,
    categoria: m.categoria,
  };
}

type TipoContaFixa = (typeof TIPOS_CONTA_FIXA)[number];
const TIPO_DO_CODIGO: Partial<Record<CodigoCategoria, TipoContaFixa>> = {
  casa: 'moradia',
  saude: 'saude',
  estudos: 'educacao',
  transporte: 'transporte',
};
const TELEFONE = ['Telecommunications', 'Internet', 'Mobile', 'TV'];
const ASSINATURA = ['Video streaming', 'Music streaming'];

/** Os campos do cadastro de uma conta fixa que o banco mostrou. */
export function contaFixaDo(r: Repetido<MovimentoDoBanco>) {
  const { categoria } = r.ultimo;
  const codigo = traduzirCategoriaPluggy(categoria);
  const tipo: TipoContaFixa =
    categoria !== null && TELEFONE.includes(categoria)
      ? 'internet_telefone'
      : categoria !== null && ASSINATURA.includes(categoria)
        ? 'assinaturas'
        : ((codigo && TIPO_DO_CODIGO[codigo]) ?? 'outro');
  return {
    nome: r.ultimo.nome,
    tipo,
    valor_centavos: r.valor_centavos,
    valor_varia: r.varia ? (1 as const) : (0 as const),
    dia_vencimento: r.dia,
    documento: r.ultimo.documento,
    nome_extrato: r.ultimo.nome_extrato,
  };
}

interface FixaCadastrada {
  id: number;
  nome: string;
  valor_centavos: number;
  dia_vencimento: number;
  documento: string | null;
  nome_extrato: string | null;
}

/**
 * A conta fixa que já é este pagamento: `ja_reconhece` quando o cadastro tem o documento ou o nome do extrato; sem os
 * dois, `parecida` pelo valor (até 10%) e pelo dia (até 3): a pessoa a cadastrou à mão, e criar outra contaria em dobro.
 */
export function fixaCadastrada(
  db: Banco,
  r: Repetido<MovimentoDoBanco>,
): { ja_reconhece: boolean; id: number; nome: string } | null {
  const fixas = db.$client
    .prepare(
      `SELECT id, nome, valor_centavos, dia_vencimento, documento, nome_extrato
         FROM conta_fixa WHERE excluido_em IS NULL ORDER BY id`,
    )
    .all() as FixaCadastrada[];
  const texto = r.ultimo.nome_extrato ?? normalizarTexto(r.ultimo.nome);
  const mesma = fixas.find(
    (f) =>
      (f.documento !== null && f.documento === r.ultimo.documento) ||
      (f.nome_extrato !== null && texto.includes(normalizarTexto(f.nome_extrato))),
  );
  if (mesma) return { ja_reconhece: true, id: mesma.id, nome: mesma.nome };
  const parecida = fixas.find(
    (f) =>
      f.documento === null &&
      f.nome_extrato === null &&
      Math.abs(f.valor_centavos - r.valor_centavos) * 10 <= f.valor_centavos &&
      Math.abs(f.dia_vencimento - r.dia) <= 3,
  );
  return parecida ? { ja_reconhece: false, id: parecida.id, nome: parecida.nome } : null;
}

/** A parcela de uma dívida também se repete todo mês, e já está na conta como dívida. */
export function ehParcelaDeDivida(db: Banco, valor: number): boolean {
  return (
    db.$client
      .prepare(
        `SELECT 1 FROM divida WHERE excluido_em IS NULL
          AND abs(valor_parcela_centavos - ?) * 10 <= valor_parcela_centavos LIMIT 1`,
      )
      .get(valor) !== undefined
  );
}

/** Os pagamentos soltos que se repetem, olhando os lançamentos do banco até o dia. */
export function pagamentosQueSeRepetem(db: Banco, ate: Data): Repetido<MovimentoDoBanco>[] {
  const brutos = db.$client
    .prepare(
      `SELECT lancamento_bruto_id FROM lancamento
        WHERE origem = 'banco' AND sentido = 'sai' AND estado = 'interpretado'
          AND data BETWEEN ? AND ? ORDER BY data, id`,
    )
    .pluck()
    .all(`${somarMeses(mesDe(ate), -2)}-01`, ate) as number[];
  const nomes = new Map(
    (
      db.$client
        .prepare(
          `SELECT l.id, b.nome_contraparte AS nome FROM lancamento l
             JOIN lancamento_bruto b ON b.id = l.lancamento_bruto_id
            WHERE b.id IN (SELECT value FROM json_each(?))`,
        )
        .all(JSON.stringify(brutos)) as { id: number; nome: string | null }[]
    ).map((l) => [l.id, l.nome]),
  );
  // Também se repetem, e não são conta fixa: a parcela do cartão (RN09) e a fatura de um cartão ainda não cadastrado,
  // que contaria junto com as compras dela (RN10).
  const soltos = lerNovos(db, brutos).filter(
    (n) => confirmadoSolto(n) && n.parcela === null && n.categoria_pluggy !== CATEGORIA_PAGAMENTO_DE_CARTAO,
  );
  return repetidos(
    soltos.map((n) =>
      movimentoDoBanco({
        id: n.id,
        data: n.data,
        valor_centavos: n.valor_centavos,
        descricao: n.descricao_banco,
        nome: nomes.get(n.id) ?? null,
        documento: n.documento_contraparte,
        categoria: n.categoria_pluggy,
      }),
    ),
    ate,
  );
}

export function perguntarContasNovas(db: Banco, hoje: Data, execucaoId: number): void {
  for (const r of pagamentosQueSeRepetem(db, hoje)) {
    const cadastrada = fixaCadastrada(db, r);
    if (cadastrada?.ja_reconhece || ehParcelaDeDivida(db, r.valor_centavos)) continue;
    perguntarUmaVez(
      db,
      {
        tipo: 'fixa_nova',
        texto: `Vi ${formatarReais(r.valor_centavos)} para ${r.ultimo.nome} todo dia ${r.dia}. ${
          cadastrada ? `É a conta fixa ${cadastrada.nome}?` : 'É conta fixa?'
        }`,
        opcoes: [RESPOSTAS_DA_FIXA_NOVA.sim, RESPOSTAS_DA_FIXA_NOVA.nao],
        chave: `fixa_nova:${r.ultimo.chave}`,
        lancamento_id: Number(r.ultimo.id),
        mes: mesDe(r.ultimo.data),
        ...(cadastrada ? { conta_fixa_id: cadastrada.id } : {}),
      },
      execucaoId,
    );
  }
}
