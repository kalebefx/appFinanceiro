// Baixa à mão (RF03; docs/api.md, bloco 4): "recebi" ou "paguei" uma previsão. Por enquanto, só entrada
// e conta fixa (a conta fixa pode ser paga no cartão, com o `cartao_id`). Sem `lancamento_id`, cria o
// lançamento ligado; com, liga o que já existe. Nos dois casos o lançamento assume o mês da previsão
// (RN06), mesmo com a data em outro mês.
import { mesDe, type Data } from '@appfinanceiro/core';
import { z } from 'zod';
import { FORMAS_PAGAMENTO } from '../db/schema';
import { ErroApi } from '../erros';
import { centavos, conferirAlcance, data, itemAtivo, mes, umDe } from './cadastro';
import type { Comando, Linha } from './executar';
import { cartaoDe } from './cartoes';
import { idDe, lerLancamento, travasDoCartao } from './lancamentos';

const TIPOS_BAIXA = ['entrada', 'conta_fixa'] as const;

const COMO = {
  entrada: { tabela: 'entrada', coluna: 'entrada_id', sentido: 'entra', verbo: 'Recebeu' },
  conta_fixa: { tabela: 'conta_fixa', coluna: 'conta_fixa_id', sentido: 'sai', verbo: 'Pagou' },
} as const;

const baixa = z
  .object({
    tipo: umDe(TIPOS_BAIXA),
    id: idDe('o id da previsão'),
    mes: mes.optional(),
    data: data.optional(),
    valor_centavos: centavos.optional(),
    forma_pagamento: umDe(FORMAS_PAGAMENTO).optional(),
    cartao_id: idDe('o cartão').optional(),
    lancamento_id: idDe('o lançamento').optional(),
  })
  .superRefine((b, ctx) => {
    if (b.lancamento_id === undefined) {
      travasDoCartao({ ...b, sentido: COMO[b.tipo].sentido }, ctx);
      return;
    }
    // Ligando um lançamento que existe, valem o valor, a data e a forma dele: nada é ignorado calado.
    for (const campo of ['valor_centavos', 'data', 'forma_pagamento', 'cartao_id'] as const) {
      if (b[campo] !== undefined) {
        ctx.addIssue({ code: 'custom', path: [campo], message: 'com lancamento_id, vale o do lançamento' });
      }
    }
  });

export type Baixa = z.infer<typeof baixa>;

export interface ResultadoBaixa {
  item: Linha;
  /** `true` quando a baixa criou o lançamento; `false` quando ligou um que já existia. */
  criado: boolean;
}

function mesEscrito(m: string): string {
  const [ano, numero] = m.split('-');
  return `${numero ?? ''}/${ano ?? ''}`;
}

export function comandoDarBaixa(hoje: Data): Comando<Baixa, ResultadoBaixa> {
  return {
    nome: 'dar_baixa',
    esquema: baixa,
    executar(reg, b, tx) {
      const como = COMO[b.tipo];
      conferirAlcance('data', b.data, hoje);
      conferirAlcance('mes', b.mes, hoje);
      const previsao = itemAtivo(tx, como.tabela, b.id);
      const existente = b.lancamento_id === undefined ? undefined : lerLancamento(tx, b.lancamento_id);
      const dataDoDinheiro = existente ? String(existente['data']) : (b.data ?? hoje);
      const mesDaBaixa = b.mes ?? mesDe(dataDoDinheiro);

      if (b.tipo === 'entrada' && previsao['recorrente'] === 0 && previsao['mes'] !== mesDaBaixa) {
        throw new ErroApi('VALIDACAO', 'Algum dado não está certo. Confira os campos.', {
          mes: `essa entrada é de ${mesEscrito(String(previsao['mes']))}`,
        });
      }

      const jaTem = tx.$client
        .prepare(
          `SELECT 1 FROM lancamento
            WHERE "${como.coluna}" = ? AND mes_caixa = ? AND estado = 'interpretado' LIMIT 1`,
        )
        .get(b.id, mesDaBaixa);
      if (jaTem) {
        throw new ErroApi(
          'CONFLITO',
          `${String(previsao['nome'])} já tem baixa em ${mesEscrito(mesDaBaixa)}. Desfaça a outra antes.`,
        );
      }

      const descricao = `${como.verbo} ${String(previsao['nome'])} de ${mesEscrito(mesDaBaixa)}`;

      if (existente) {
        if (existente['estado'] !== 'interpretado') {
          throw new ErroApi('CONFLITO', 'Esse lançamento está fora da conta e não pode dar baixa.');
        }
        if (existente['entrada_id'] !== null || existente['conta_fixa_id'] !== null) {
          throw new ErroApi('CONFLITO', 'Esse lançamento já está ligado a outra previsão.');
        }
        if (existente['sentido'] !== como.sentido) {
          throw new ErroApi('VALIDACAO', 'Algum dado não está certo. Confira os campos.', {
            lancamento_id: como.sentido === 'entra' ? 'escolha um dinheiro que entrou' : 'escolha um gasto',
          });
        }
        const id = existente['id'] as number;
        reg.atualizar('lancamento', id, {
          [como.coluna]: b.id,
          ligacao_definida_por: 'pessoa',
          mes_caixa: mesDaBaixa,
        });
        return { descricao, resultado: { item: lerLancamento(tx, id), criado: false } };
      }

      // Pago no cartão: o cartão tem de existir; o mês continua o da previsão (RN06).
      if (b.cartao_id !== undefined) cartaoDe(tx, b.cartao_id);
      const id = reg.inserir('lancamento', {
        origem: 'tela',
        sentido: como.sentido,
        valor_centavos: b.valor_centavos ?? previsao['valor_centavos'],
        data: dataDoDinheiro,
        mes_caixa: mesDaBaixa,
        descricao: previsao['nome'],
        // Saída sempre tem forma de pagamento; sem ela, "outro" (paguei por fora).
        forma_pagamento: b.forma_pagamento ?? (como.sentido === 'sai' ? 'outro' : null),
        cartao_id: b.cartao_id ?? null,
        conferido: 1,
        estado: 'interpretado',
        [como.coluna]: b.id,
        ligacao_definida_por: 'pessoa',
      });
      return { descricao, resultado: { item: lerLancamento(tx, id), criado: true } };
    },
  };
}
