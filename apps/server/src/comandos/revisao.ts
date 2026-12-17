// Os comandos da revisão do dia (RF27; docs/api.md, blocos 4 e 6): a IA classifica ou pergunta, a pessoa confere
// tudo de uma vez e junta à mão dois lançamentos que são o mesmo. Cada um com Desfazer.
import { formatarReais, type Data } from '@appfinanceiro/core';
import { z } from 'zod';
import { juntarNoDoBanco } from '../banco/esteira/lancado-a-mao';
import { somarDias } from '../banco/esteira/datas';
import type { Banco } from '../db/abrir';
import { ErroApi } from '../erros';
import { data } from './cadastro';
import type { Comando, Linha } from './executar';
import { idDe, lerLancamento } from './lancamentos';

const id = z.number().int().positive();

const resumo = (l: Linha) => `${String(l['descricao'])} ${formatarReais(Number(l['valor_centavos']))}`;

/** O dia de São Paulo em UTC (sem horário de verão desde 2019): das 03h do dia às 03h do dia seguinte. */
export function limitesDoDia(dia: Data): [string, string] {
  return [`${dia}T03:00:00.000Z`, `${somarDias(dia, 1)}T03:00:00.000Z`];
}

/** RN26: a IA é a mais fraca; quem chama já conferiu que o campo continua vazio. */
export const comandoClassificarPelaIa: Comando<{ lancamento_id: number; categoria_id: number }, null> = {
  nome: 'classificar_pela_ia',
  esquema: z.object({ lancamento_id: id, categoria_id: id }),
  executar(reg, { lancamento_id, categoria_id }, tx) {
    const l = lerLancamento(tx, lancamento_id);
    reg.atualizar('lancamento', lancamento_id, { categoria_id, categoria_definida_por: 'ia' });
    const nome = tx.$client.prepare('SELECT nome FROM categoria WHERE id = ?').pluck().get(categoria_id);
    return { descricao: `${resumo(l)}: lancei em ${String(nome)}`, resultado: null };
  },
};

/** "Pix de R$ 18 para João S.: foi o quê?", com as categorias como botões (docs/agente.md, item 7). */
export const comandoPerguntarCategoria: Comando<
  { lancamento_id: number; opcoes: string[]; criada_por: 'ia' | 'busca' },
  null
> = {
  nome: 'perguntar_categoria',
  esquema: z.object({
    lancamento_id: id,
    opcoes: z.array(z.string().min(1)).min(1),
    criada_por: z.enum(['ia', 'busca']),
  }),
  executar(reg, { lancamento_id, opcoes, criada_por }, tx) {
    const l = lerLancamento(tx, lancamento_id);
    const texto = `${String(l['descricao'])}, ${formatarReais(Number(l['valor_centavos']))}: foi o quê?`;
    reg.inserir('pergunta', {
      tipo: 'categoria',
      texto,
      opcoes_json: JSON.stringify(opcoes),
      chave: `categoria:${lancamento_id}`,
      lancamento_id,
      mes: l['mes_caixa'],
      criada_por,
    });
    return { descricao: `Perguntou: ${texto}`, resultado: null };
  },
};

/**
 * Os lançamentos do banco que a revisão pede para conferir: ainda contando (nem juntado, nem sumido, nem fora
 * da conta), não conferidos, sem pergunta aberta (essa a pessoa responde primeiro) e, com `ate`, criados antes dele.
 * O "Está tudo certo" confere estes, e a notificação e o `a_conferir` do `GET /revisao` contam estes: os três
 * olham a mesma lista. A revisão mostra "Está tudo certo" sempre que houver algum, mesmo num dia sem nada novo.
 */
export function lancamentosAConferir(tx: Banco, ate = '9999'): number[] {
  return tx.$client
    .prepare(
      `SELECT l.id FROM lancamento l
        WHERE l.origem = 'banco' AND l.conferido = 0 AND l.estado = 'interpretado' AND l.criado_em < ?
          AND NOT EXISTS (SELECT 1 FROM pergunta p WHERE p.lancamento_id = l.id AND p.resposta IS NULL)
        ORDER BY l.id`,
    )
    .pluck()
    .all(ate) as number[];
}

/** "Está tudo certo" (RF27): confere, numa operação só, os lançamentos a conferir que chegaram até o fim do dia. */
export const comandoTudoCerto: Comando<{ dia: Data }, { conferidos: number }> = {
  nome: 'tudo_certo',
  esquema: z.object({ dia: data }),
  executar(reg, { dia }, tx) {
    const ids = lancamentosAConferir(tx, limitesDoDia(dia)[1]);
    if (ids.length === 0) throw new ErroApi('CONFLITO', 'Não há nada para conferir.');
    for (const lancamentoId of ids) reg.atualizar('lancamento', lancamentoId, { conferido: 1 });
    const n = ids.length;
    return {
      descricao: `Conferiu ${n} ${n === 1 ? 'lançamento' : 'lançamentos'} do banco`,
      resultado: { conferidos: n },
    };
  },
};

/**
 * As travas de juntar, para a rota e para o "Sim" da pergunta: um do banco e um feito à mão, os dois ainda
 * valendo, no mesmo sentido e nunca os dois com baixa. Devolve `[doBanco, aMao]`.
 */
export function paraJuntar(a: Linha, b: Linha): [Linha, Linha] {
  const doBanco = [a, b].find((l) => l['origem'] === 'banco');
  const aMao = [a, b].find((l) => l['origem'] !== 'banco');
  if (!doBanco || !aMao) {
    throw new ErroApi('CONFLITO', 'Só dá para juntar um lançamento feito à mão com um do banco.');
  }
  if (doBanco['estado'] !== 'interpretado' || aMao['estado'] !== 'interpretado') {
    throw new ErroApi('CONFLITO', 'Um dos dois já está fora da conta ou juntado.');
  }
  if (doBanco['sentido'] !== aMao['sentido']) {
    throw new ErroApi('CONFLITO', 'Um é dinheiro que entrou e o outro, que saiu: não são o mesmo.');
  }
  if (aMao['ligacao_definida_por'] !== null && doBanco['ligacao_definida_por'] !== null) {
    throw new ErroApi('CONFLITO', 'Os dois já têm baixa. Desfaça uma delas antes de juntar.');
  }
  return [doBanco, aMao];
}

/**
 * Juntar à mão (RF43, RN21): o lançado à mão e o do banco são o mesmo. O do banco fica valendo, com o valor e a
 * data dele e a categoria e a baixa da pessoa; o de mão vira `juntado`. A ordem do pedido não importa.
 */
export function comandoJuntar(lancamentoId: number): Comando<{ com_id: number }, Linha> {
  return {
    nome: 'juntar',
    alvo: lancamentoId,
    esquema: z.object({ com_id: idDe('o outro lançamento') }),
    executar(reg, { com_id }, tx) {
      const [doBanco, aMao] = paraJuntar(lerLancamento(tx, lancamentoId), lerLancamento(tx, com_id));
      const descricao = juntarNoDoBanco(reg, tx, aMao['id'] as number, doBanco['id'] as number, 'pessoa');
      return { descricao, resultado: lerLancamento(tx, doBanco['id'] as number) };
    },
  };
}
