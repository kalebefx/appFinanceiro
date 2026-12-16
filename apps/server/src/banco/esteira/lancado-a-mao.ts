// RN21: o gasto que a pessoa lançou à mão (tela ou chat) e depois chega do banco conta uma vez só. Mesmo valor,
// mesmo sentido, mesmo cartão (ou sem cartão) e data a até 3 dias: o de mão vira `juntado` no do banco, que
// fica com a categoria e a ligação do de mão, e com o valor e a data do banco. Valor parecido não junta
// sozinho: a revisão pergunta "É o lanche de R$ 40?".
import { formatarReais } from '@appfinanceiro/core';
import { z } from 'zod';
import type { Banco } from '../../db/abrir';
import { executarComando, type Comando } from '../../comandos/executar';
import { lerLancamento } from '../../comandos/lancamentos';
import { diasEntre } from './datas';
import { perguntarUmaVez } from './pergunta';
import type { DoBanco } from './regras';

const DIAS_DE_DIFERENCA = 3;
/** Até 20% de diferença no valor, a revisão pergunta se é o mesmo (16/12/2026). Mais que isso, é outro gasto. */
const DIFERENCA_QUE_PERGUNTA = 5;

export interface LancadoAMao {
  id: number;
  sentido: string;
  valor_centavos: number;
  data: string;
  descricao: string;
  cartao_id: number | null;
}

const comandoJuntarLancadoAMao: Comando<{ a_mao_id: number; banco_id: number }, null> = {
  nome: 'juntar_lancado_a_mao',
  esquema: z.object({ a_mao_id: z.number().int().positive(), banco_id: z.number().int().positive() }),
  executar(reg, { a_mao_id, banco_id }, tx) {
    const aMao = lerLancamento(tx, a_mao_id);
    const doBanco = lerLancamento(tx, banco_id);
    reg.atualizar('lancamento', a_mao_id, {
      estado: 'juntado',
      juntado_com_id: banco_id,
      estado_definido_por: 'regra',
    });
    reg.atualizar('lancamento', banco_id, {
      // RN26: a categoria que a pessoa deu vale mais que a da Pluggy ou da IA.
      ...(aMao['categoria_id'] !== null && doBanco['categoria_definida_por'] !== 'pessoa'
        ? { categoria_id: aMao['categoria_id'], categoria_definida_por: aMao['categoria_definida_por'] }
        : {}),
      // A baixa feita à mão passa para o do banco, no mês dela (RN06).
      ...(aMao['ligacao_definida_por'] !== null
        ? {
            entrada_id: aMao['entrada_id'],
            conta_fixa_id: aMao['conta_fixa_id'],
            ligacao_definida_por: aMao['ligacao_definida_por'],
            mes_caixa: aMao['mes_caixa'],
          }
        : {}),
    });
    return {
      descricao: `Juntou o que você lançou com o do banco: ${String(aMao['descricao'])} (${formatarReais(
        Number(doBanco['valor_centavos']),
      )})`,
      resultado: null,
    };
  },
};

/** Os lançados à mão que ainda contam, lidos uma vez por busca. */
export function carregarLancadosAMao(db: Banco): LancadoAMao[] {
  return db.$client
    .prepare(
      `SELECT id, sentido, valor_centavos, data, descricao, cartao_id FROM lancamento
       WHERE origem IN ('tela', 'chat') AND estado = 'interpretado' ORDER BY id`,
    )
    .all() as LancadoAMao[];
}

const distancia = (m: LancadoAMao, l: DoBanco) => Math.abs(diasEntre(m.data, l.data));

/**
 * Junta o lançamento do banco no lançado à mão igual, ou pergunta se há um parecido. Devolve `true` quando
 * juntou: o lançamento já tem a categoria e a ligação da pessoa, e os outros passos não mexem nele.
 */
export function juntarLancadoAMao(db: Banco, aMao: LancadoAMao[], l: DoBanco, execucaoId: number): boolean {
  const perto = aMao.filter(
    (m) =>
      m.sentido === l.sentido &&
      distancia(m, l) <= DIAS_DE_DIFERENCA &&
      (m.cartao_id === null || m.cartao_id === l.cartao_id),
  );
  const igual = perto
    .filter((m) => m.valor_centavos === l.valor_centavos)
    .sort((a, b) => distancia(a, l) - distancia(b, l))[0];
  if (igual) {
    executarComando(
      db,
      comandoJuntarLancadoAMao,
      { a_mao_id: igual.id, banco_id: l.id },
      { chave: `busca:${execucaoId}:a_mao:${l.id}`, quem: 'busca' },
    );
    aMao.splice(aMao.indexOf(igual), 1);
    return true;
  }

  const diferenca = (m: LancadoAMao) => Math.abs(m.valor_centavos - l.valor_centavos);
  const parecido = perto
    .filter((m) => diferenca(m) * DIFERENCA_QUE_PERGUNTA <= m.valor_centavos)
    .sort((a, b) => diferenca(a) - diferenca(b))[0];
  if (parecido) {
    perguntarUmaVez(
      db,
      {
        tipo: 'juntar',
        texto: `É o ${parecido.descricao} de ${formatarReais(parecido.valor_centavos)}?`,
        opcoes: ['Sim', 'Não'],
        chave: `juntar:${parecido.id}:${l.id}`,
        lancamento_id: l.id,
      },
      execucaoId,
    );
  }
  return false;
}
