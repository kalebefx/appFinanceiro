// O que os passos da esteira leem de cada bruto novo: o lançamento que ele virou, o que a Pluggy disse dele e o
// tipo da conta. O cartão (parcela e vencimento da fatura) sai do `dados_json`, já sem o número do cartão.
import type { Data } from '@appfinanceiro/core';
import type { Banco } from '../../db/abrir';
import { ErroApi } from '../../erros';
import { temLigacao } from '../../comandos/cartoes';
import type { Linha } from '../../comandos/executar';

export type NovoDoBanco = {
  id: number;
  sentido: 'entra' | 'sai';
  valor_centavos: number;
  data: Data;
  descricao: string;
  categoria_definida_por: string | null;
  mes_caixa: string;
  estado: string;
  cartao_id: number | null;
  entrada_id: number | null;
  conta_fixa_id: number | null;
  compra_parcelada_id: number | null;
  divida_id: number | null;
  valor_a_receber_id: number | null;
  desejo_id: number | null;
  conta_futura_id: number | null;
  fatura_cartao_id: number | null;
  pendente: boolean;
  documento_contraparte: string | null;
  nome_contraparte: string | null;
  /** A descrição como o banco mandou (a do lançamento a pessoa pode mudar). */
  descricao_banco: string;
  categoria_pluggy: string | null;
  conta_banco_id: number;
  tipo_conta: 'conta' | 'cartao';
  nome_conta: string;
  /** A parcela que o banco diz (`creditCardMetadata`), quando a compra é parcelada. */
  parcela: { numero: number; total: number } | null;
  /** O vencimento da fatura que o banco diz (`billForecastDate`), quando manda. */
  fatura_vencimento: Data | null;
};

type LinhaNovo = Omit<NovoDoBanco, 'pendente' | 'parcela' | 'fatura_vencimento'> & {
  pendente: number;
  dados_json: string;
};

interface MetadadosDoCartao {
  installmentNumber?: unknown;
  totalInstallments?: unknown;
  billForecastDate?: unknown;
}

function doCartao(dadosJson: string): Pick<NovoDoBanco, 'parcela' | 'fatura_vencimento'> {
  const cartao = (JSON.parse(dadosJson) as { creditCardMetadata?: MetadadosDoCartao | null })
    .creditCardMetadata;
  const numero = cartao?.installmentNumber;
  const total = cartao?.totalInstallments;
  const vencimento = cartao?.billForecastDate;
  return {
    parcela: typeof numero === 'number' && typeof total === 'number' ? { numero, total } : null,
    fatura_vencimento: typeof vencimento === 'string' ? vencimento.slice(0, 10) : null,
  };
}

/**
 * O lançamento de cada bruto, na ordem dos brutos, numa consulta só. O bruto que não virou lançamento
 * (R$ 0,00) fica de fora.
 */
export function lerNovos(db: Banco, brutoIds: number[]): NovoDoBanco[] {
  if (brutoIds.length === 0) return [];
  const linhas = db.$client
    .prepare(
      `SELECT b.id AS bruto_id, l.id, l.sentido, l.valor_centavos, l.data, l.descricao, l.categoria_definida_por,
         l.mes_caixa, l.estado, l.cartao_id, l.entrada_id, l.conta_fixa_id, l.compra_parcelada_id,
         l.divida_id, l.valor_a_receber_id, l.desejo_id, l.conta_futura_id, l.fatura_cartao_id, b.pendente, b.documento_contraparte, b.nome_contraparte, b.descricao AS descricao_banco,
         b.categoria_pluggy, b.dados_json, b.conta_banco_id, c.tipo AS tipo_conta, c.nome AS nome_conta
       FROM lancamento_bruto b
       JOIN lancamento l ON l.lancamento_bruto_id = b.id
       JOIN conta_banco c ON c.id = b.conta_banco_id
       WHERE b.id IN (SELECT value FROM json_each(?))`,
    )
    .all(JSON.stringify(brutoIds)) as (LinhaNovo & { bruto_id: number })[];
  const porBruto = new Map(linhas.map(({ bruto_id, ...l }) => [bruto_id, l]));
  const novos: NovoDoBanco[] = [];
  for (const brutoId of brutoIds) {
    const linha = porBruto.get(brutoId);
    if (!linha) continue;
    const { dados_json, pendente, ...resto } = linha;
    novos.push({ ...resto, pendente: pendente === 1, ...doCartao(dados_json) });
  }
  return novos;
}

/**
 * Confirmado, ainda contando e sem ligação: o que a busca pode tirar da conta ou ligar. O pendente é provisório
 * (RN20): espera confirmar, para a decisão não ficar presa num lançamento que vai ser juntado ou sumir.
 */
export function confirmadoSolto(n: NovoDoBanco): boolean {
  return !n.pendente && n.estado === 'interpretado' && !temLigacao(n);
}

export function lancamentoOuFalhar(tx: Banco, id: number): Linha {
  const linha = tx.$client.prepare('SELECT * FROM lancamento WHERE id = ?').get(id) as Linha | undefined;
  if (!linha) throw new ErroApi('NAO_ENCONTRADO', 'Não achei esse lançamento.');
  return linha;
}

/**
 * SQL: nenhum destes comandos passou pelo lançamento `l`. O que a busca recolhe depois é recolhido uma vez só; o que
 * a pessoa desfez fica desfeito (RN26).
 */
export const nuncaPassou = (comandos: string) =>
  `NOT EXISTS (SELECT 1 FROM operacao_item i JOIN operacao o ON o.id = i.operacao_id
    WHERE i.tabela = 'lancamento' AND i.registro_id = l.id AND o.comando IN (${comandos}))`;

/** As perguntas ainda sem resposta de um lançamento. */
export function perguntasAbertas(tx: Banco, lancamentoId: number): number[] {
  return tx.$client
    .prepare('SELECT id FROM pergunta WHERE lancamento_id = ? AND resposta IS NULL ORDER BY id')
    .pluck()
    .all(lancamentoId) as number[];
}

/** A chave de um comando da busca (`busca:{execucao}:{passo}:{id}`): a mesma busca não decide duas vezes. */
export function daBusca(execucaoId: number, passo: string, id: number) {
  return { chave: `busca:${execucaoId}:${passo}:${id}`, quem: 'busca' as const };
}
