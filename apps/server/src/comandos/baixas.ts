// Baixa à mão (RF03, RF20; docs/api.md, bloco 4): "recebi" ou "paguei" uma previsão: entrada, conta fixa conta
// futura ou parcela de dívida (a saída pode ser paga no cartão, com o `cartao_id`). Sem `lancamento_id`, cria o
// lançamento ligado; com, liga o que já existe. Nos dois casos o lançamento assume o mês da previsão
// (RN06), mesmo com a data em outro mês; na conta futura, vale o mês em que o dinheiro saiu (RN12). A dívida não tem baixa automática pelo banco (decisão 7 da S03):
// é sempre por aqui, com o `numero_parcela` ou, sem ele, a primeira parcela em aberto.
import { mesDaFatura, mesDe, type Data } from '@appfinanceiro/core';
import { z } from 'zod';
import { FORMAS_PAGAMENTO } from '../db/schema';
import type { Banco } from '../db/abrir';
import { ErroApi } from '../erros';
import { centavos, conferirAlcance, data, itemAtivo, mes, umDe } from './cadastro';
import type { Comando, Linha } from './executar';
import { cartaoDe } from './cartoes';
import { pagamentoDaFutura } from './contas-futuras';
import { parcelasDaDivida, parcelasPagas } from './dividas';
import { fecharPerguntaDaPrevisao } from './pergunta-da-previsao';
import { idDe, lerLancamento, travasDoCartao, type OrigemAMao } from './lancamentos';

const TIPOS_BAIXA = ['entrada', 'conta_fixa', 'conta_futura', 'divida'] as const;

const COMO = {
  entrada: { tabela: 'entrada', coluna: 'entrada_id', sentido: 'entra', verbo: 'Recebeu' },
  conta_fixa: { tabela: 'conta_fixa', coluna: 'conta_fixa_id', sentido: 'sai', verbo: 'Pagou' },
  conta_futura: { tabela: 'conta_futura', coluna: 'conta_futura_id', sentido: 'sai', verbo: 'Pagou' },
  divida: { tabela: 'divida', coluna: 'divida_id', sentido: 'sai', verbo: 'Pagou' },
} as const;

const baixa = z
  .object({
    tipo: umDe(TIPOS_BAIXA),
    id: idDe('o id da previsão'),
    mes: mes.optional(),
    numero_parcela: idDe('o número da parcela').optional(),
    data: data.optional(),
    valor_centavos: centavos.optional(),
    forma_pagamento: umDe(FORMAS_PAGAMENTO).optional(),
    cartao_id: idDe('o cartão').optional(),
    lancamento_id: idDe('o lançamento').optional(),
  })
  .superRefine((b, ctx) => {
    // A parcela da dívida tem o mês dela: vale o número da parcela, não o mês.
    if (b.tipo === 'divida' && b.mes !== undefined) {
      ctx.addIssue({ code: 'custom', path: ['mes'], message: 'na dívida, vale o numero_parcela' });
    }
    // A conta futura conta quando o dinheiro sai (RN12): o mês é o da data, ou o da fatura no cartão.
    if (b.tipo === 'conta_futura' && b.mes !== undefined) {
      ctx.addIssue({ code: 'custom', path: ['mes'], message: 'na conta futura, vale a data do pagamento' });
    }
    if (b.tipo !== 'divida' && b.numero_parcela !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['numero_parcela'],
        message: 'o número da parcela é só da dívida',
      });
    }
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

function perguntasDeLigacaoAbertas(tx: Banco, lancamentoId: number): number[] {
  return tx.$client
    .prepare("SELECT id FROM pergunta WHERE lancamento_id = ? AND tipo = 'ligacao' AND resposta IS NULL")
    .pluck()
    .all(lancamentoId) as number[];
}

/** O que a baixa paga: o mês, o nome, o valor previsto e as colunas a mais do lançamento. */
interface Alvo {
  mes: string;
  nome: string;
  valor_centavos: number;
  colunas: Linha;
}

/** A entrada ou a conta fixa no mês da baixa (o informado, ou o da data), se ainda não tem baixa nele. */
function alvoDaPrevisao(tx: Banco, b: Baixa, previsao: Linha, dataDoDinheiro: string): Alvo {
  const como = COMO[b.tipo];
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
  return {
    mes: mesDaBaixa,
    nome: `${String(previsao['nome'])} de ${mesEscrito(mesDaBaixa)}`,
    valor_centavos: previsao['valor_centavos'] as number,
    colunas: {},
  };
}

/** A conta futura (RN12), uma vez só: no mês em que o dinheiro saiu, ou no da fatura se foi no cartão. */
function alvoDaFutura(tx: Banco, b: Baixa, conta: Linha, dataDoDinheiro: string, existente?: Linha): Alvo {
  const nome = String(conta['descricao']);
  if (pagamentoDaFutura(tx, b.id) !== undefined) {
    throw new ErroApi('CONFLITO', `${nome} já foi paga. Desfaça o pagamento antes.`);
  }
  return {
    mes: existente
      ? String(existente['mes_caixa'])
      : b.cartao_id === undefined
        ? mesDe(dataDoDinheiro)
        : mesDaFatura(dataDoDinheiro, cartaoDe(tx, b.cartao_id)),
    nome,
    valor_centavos: conta['valor_centavos'] as number,
    colunas:
      conta['categoria_id'] === null || (existente && existente['categoria_id'] !== null)
        ? {}
        : { categoria_id: conta['categoria_id'], categoria_definida_por: 'pessoa' },
  };
}

/** A parcela da dívida (RF20, RN11): a pedida, ou a primeira em aberto. Parcela já paga dá `CONFLITO`. */
function alvoDaDivida(tx: Banco, b: Baixa, divida: Linha): Alvo {
  const parcelas = parcelasDaDivida(divida);
  const pagas = parcelasPagas(tx, b.id);
  const nome = String(divida['descricao']);
  const parcela =
    b.numero_parcela === undefined
      ? parcelas.find((p) => !pagas.has(p.numero))
      : parcelas[b.numero_parcela - 1];
  if (!parcela) {
    if (b.numero_parcela === undefined) {
      throw new ErroApi('CONFLITO', `Todas as parcelas de ${nome} já foram pagas.`);
    }
    throw new ErroApi('VALIDACAO', 'Algum dado não está certo. Confira os campos.', {
      numero_parcela: `essa dívida tem ${parcelas.length} parcelas`,
    });
  }
  if (pagas.has(parcela.numero)) {
    throw new ErroApi(
      'CONFLITO',
      `A parcela ${parcela.numero} de ${nome} já foi paga. Desfaça o pagamento antes.`,
    );
  }
  return {
    mes: parcela.mes,
    nome: `${nome} (${parcela.numero}/${parcelas.length})`,
    valor_centavos: parcela.valor_centavos,
    colunas: { numero_parcela: parcela.numero },
  };
}

export function comandoDarBaixa(hoje: Data, origem: OrigemAMao = 'tela'): Comando<Baixa, ResultadoBaixa> {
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
      const alvo =
        b.tipo === 'divida'
          ? alvoDaDivida(tx, b, previsao)
          : b.tipo === 'conta_futura'
            ? alvoDaFutura(tx, b, previsao, dataDoDinheiro, existente)
            : alvoDaPrevisao(tx, b, previsao, dataDoDinheiro);
      const descricao = `${como.verbo} ${alvo.nome}`;
      if (b.tipo === 'entrada' || b.tipo === 'conta_fixa') {
        fecharPerguntaDaPrevisao(reg, tx, { tipo: b.tipo, id: b.id, mes: alvo.mes }, descricao);
      }

      if (existente) {
        if (existente['estado'] !== 'interpretado') {
          throw new ErroApi('CONFLITO', 'Esse lançamento está fora da conta e não pode dar baixa.');
        }
        if (existente['ligacao_definida_por'] !== null) {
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
          ...alvo.colunas,
          ligacao_definida_por: 'pessoa',
          mes_caixa: alvo.mes,
        });
        // A pergunta "é qual previsão?" desse lançamento fica respondida pela baixa, no mesmo comando: sem isso,
        // ela continuaria na revisão, e o lançamento ainda ocuparia a previsão dela (RN03).
        for (const perguntaId of perguntasDeLigacaoAbertas(tx, id)) {
          reg.atualizar('pergunta', perguntaId, {
            resposta: `Ligado a ${alvo.nome}`,
            respondida_em: new Date().toISOString(),
          });
        }
        return { descricao, resultado: { item: lerLancamento(tx, id), criado: false } };
      }

      // Pago no cartão: o cartão tem de existir; o mês continua o da previsão (RN06).
      if (b.cartao_id !== undefined) cartaoDe(tx, b.cartao_id);
      const id = reg.inserir('lancamento', {
        origem,
        sentido: como.sentido,
        valor_centavos: b.valor_centavos ?? alvo.valor_centavos,
        data: dataDoDinheiro,
        mes_caixa: alvo.mes,
        descricao: previsao['nome'] ?? alvo.nome,
        // Saída sempre tem forma de pagamento; sem ela, "outro" (paguei por fora).
        forma_pagamento: b.forma_pagamento ?? (como.sentido === 'sai' ? 'outro' : null),
        cartao_id: b.cartao_id ?? null,
        conferido: 1,
        estado: 'interpretado',
        [como.coluna]: b.id,
        ...alvo.colunas,
        ligacao_definida_por: 'pessoa',
      });
      return { descricao, resultado: { item: lerLancamento(tx, id), criado: true } };
    },
  };
}
