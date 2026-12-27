// Lançamento à mão (RF10, RF11, RF12; docs/api.md, bloco 4). Feito na tela ou no chat (`origem`), já conferido,
// e o mês de caixa sai da data (RN01); no cartão, é o mês da fatura da compra (RN08).
import { type Data, formatarReais, mesDaFatura, mesDe } from '@appfinanceiro/core';
import { z } from 'zod';
import type { Banco } from '../db/abrir';
import { FORMAS_PAGAMENTO, type ORIGENS, SENTIDOS } from '../db/schema';
import { ErroApi, erroDeValidacao } from '../erros';
import { centavos, conferirAlcance, data, semNumeroDeCartao, texto, umDe, type Edicao } from './cadastro';
import { ensinarRegra } from '../banco/esteira/regras';
import { cartaoDe, mesPresoNaLigacao } from './cartoes';
import { voltarDesejoSemGasto } from './desejo-comprado';
import type { Comando, Linha, Registro } from './executar';

/** De onde veio um lançamento que não é do banco: do formulário ou da conversa com a IA. */
export type OrigemAMao = Exclude<(typeof ORIGENS)[number], 'banco'>;

/** Um id que aponta para outra tabela: número inteiro positivo. */
export const idDe = (oQue: string) =>
  z
    .number({ error: `informe ${oQue}` })
    .int(`informe ${oQue}`)
    .positive(`informe ${oQue}`);

const campos = z.object({
  sentido: umDe(SENTIDOS),
  valor_centavos: centavos,
  data,
  descricao: texto,
  categoria_id: idDe('a categoria').nullish(),
  forma_pagamento: umDe(FORMAS_PAGAMENTO).nullish(),
  cartao_id: z
    .number({ error: 'escolha o cartão' })
    .int('escolha o cartão')
    .positive('escolha o cartão')
    .nullish(),
});

/**
 * As travas que envolvem mais de um campo, iguais às do banco: saída tem forma de pagamento; no cartão,
 * o `cartao_id` vem junto (e só nele), e cartão é só para gasto.
 */
export function travasDoCartao(
  l: {
    sentido?: string | undefined;
    forma_pagamento?: string | null | undefined;
    cartao_id?: number | null | undefined;
  },
  ctx: z.RefinementCtx,
): void {
  const temCartao = l.cartao_id !== undefined && l.cartao_id !== null;
  if (l.forma_pagamento === 'cartao' && l.sentido === 'entra') {
    ctx.addIssue({ code: 'custom', path: ['forma_pagamento'], message: 'cartão só vale para gasto' });
  } else if (l.forma_pagamento === 'cartao' && !temCartao) {
    ctx.addIssue({ code: 'custom', path: ['cartao_id'], message: 'escolha o cartão' });
  } else if (l.forma_pagamento !== 'cartao' && temCartao) {
    ctx.addIssue({ code: 'custom', path: ['cartao_id'], message: 'cartão só com forma_pagamento = cartao' });
  }
}

const lancamentoInteiro = campos.superRefine((l, ctx) => {
  if (l.sentido === 'sai' && !l.forma_pagamento) {
    ctx.addIssue({ code: 'custom', path: ['forma_pagamento'], message: 'informe como foi pago' });
  }
  travasDoCartao(l, ctx);
});

export type NovoLancamento = z.infer<typeof campos>;

const edicao = campos.pick({
  valor_centavos: true,
  data: true,
  descricao: true,
  categoria_id: true,
  forma_pagamento: true,
  cartao_id: true,
});

export type EdicaoLancamento = Edicao<z.infer<typeof edicao>>;

// O sentido não muda numa correção: um gasto que vira entrada é outro lançamento. Sem esta trava,
// o campo era ignorado calado e a resposta dizia "Nada para mudar".
const esquemaEdicao = edicao
  .partial()
  .extend({ sentido: z.unknown().optional() })
  .superRefine((e, ctx) => {
    if (e.sentido !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['sentido'],
        message: 'o sentido não muda: exclua e anote de novo',
      });
    }
  })
  .transform(({ sentido: _sentido, ...resto }): EdicaoLancamento => resto);

function fecharPerguntaDeCategoria(
  reg: Registro,
  tx: Banco,
  lancamentoId: number,
  categoriaId: number,
): void {
  const aberta = tx.$client
    .prepare("SELECT id FROM pergunta WHERE lancamento_id = ? AND tipo = 'categoria' AND resposta IS NULL")
    .pluck()
    .get(lancamentoId) as number | undefined;
  if (aberta === undefined) return;
  const nome = tx.$client.prepare('SELECT nome FROM categoria WHERE id = ?').pluck().get(categoriaId);
  reg.atualizar('pergunta', aberta, { resposta: String(nome), respondida_em: new Date().toISOString() });
}

/** O lançamento como a API devolve, ou `NAO_ENCONTRADO`. */
export function lerLancamento(tx: Banco, id: number): Linha {
  const linha = tx.$client.prepare('SELECT * FROM lancamento WHERE id = ?').get(id) as Linha | undefined;
  if (!linha) throw new ErroApi('NAO_ENCONTRADO', 'Não achei esse lançamento. Ele pode ter sido apagado.');
  return linha;
}

/** A categoria tem de existir, não estar excluída e ser do tipo do lançamento (gasto para saída). */
export function conferirCategoria(tx: Banco, categoriaId: number | null | undefined, sentido: string): void {
  if (categoriaId === null || categoriaId === undefined) return;
  const categoria = tx.$client
    .prepare('SELECT tipo FROM categoria WHERE id = ? AND excluido_em IS NULL')
    .get(categoriaId) as { tipo: string } | undefined;
  if (!categoria) {
    throw new ErroApi('VALIDACAO', 'Algum dado não está certo. Confira os campos.', {
      categoria_id: 'essa categoria não existe',
    });
  }
  const esperado = sentido === 'sai' ? 'gasto' : 'entrada';
  if (categoria.tipo !== esperado) {
    throw new ErroApi('VALIDACAO', 'Algum dado não está certo. Confira os campos.', {
      categoria_id: `escolha uma categoria de ${esperado}`,
    });
  }
}

function resumo(linha: Linha): string {
  return `${String(linha['descricao'])} (${formatarReais(linha['valor_centavos'] as number)})`;
}

/**
 * Lançar à mão. A data pode ser futura (o gasto conta no mês dele, decisão de 14/12/2026), mas não a
 * mais de 10 anos de hoje. No cartão, o mês de caixa é o da fatura (RN08). Pelo chat, quem escolheu a categoria foi
 * a IA, a mais fraca (RN26).
 */
export function comandoCriarLancamento(
  hoje: Data,
  origem: OrigemAMao = 'tela',
): Comando<NovoLancamento, Linha> {
  return {
    nome: 'criar_lancamento',
    esquema: semNumeroDeCartao(lancamentoInteiro),
    executar(reg, l, tx) {
      conferirAlcance('data', l.data, hoje);
      conferirCategoria(tx, l.categoria_id, l.sentido);
      const categoria = l.categoria_id ?? null;
      const cartao = l.cartao_id ?? null;
      const id = reg.inserir('lancamento', {
        origem,
        sentido: l.sentido,
        valor_centavos: l.valor_centavos,
        data: l.data,
        mes_caixa: cartao === null ? mesDe(l.data) : mesDaFatura(l.data, cartaoDe(tx, cartao)),
        descricao: l.descricao,
        categoria_id: categoria,
        categoria_definida_por: categoria === null ? null : origem === 'chat' ? 'ia' : 'pessoa',
        forma_pagamento: l.forma_pagamento ?? null,
        cartao_id: cartao,
        conferido: 1,
        estado: 'interpretado',
      });
      const item = lerLancamento(tx, id);
      return { descricao: `Lançou ${resumo(item)}`, resultado: item };
    },
  };
}

/**
 * Corrigir (docs/api.md, bloco 4): só os campos que vieram, e o lançamento inteiro, como vai ficar,
 * passa pelas mesmas travas. Valor e data de lançamento do banco não mudam. Mudar a data, o cartão ou a
 * forma de pagamento recalcula o mês de caixa (o da data, ou o da fatura no cartão, RN08), menos no
 * lançamento ligado a uma previsão, que fica no mês dela (RN06).
 */
export function comandoEditarLancamento(id: number, hoje: Data): Comando<EdicaoLancamento, Linha> {
  return {
    nome: 'editar_lancamento',
    alvo: id,
    esquema: semNumeroDeCartao(esquemaEdicao),
    executar(reg, campos, tx) {
      const mudancas: Linha = Object.fromEntries(Object.entries(campos).filter(([, v]) => v !== undefined));
      if (Object.keys(mudancas).length === 0) {
        throw new ErroApi('VALIDACAO', 'Nada para mudar. Mande ao menos um campo.');
      }
      const atual = lerLancamento(tx, id);
      // Saiu do cartão: o cartão sai junto, sem a pessoa precisar mandar `cartao_id: null`.
      if (
        typeof mudancas['forma_pagamento'] === 'string' &&
        mudancas['forma_pagamento'] !== 'cartao' &&
        !('cartao_id' in mudancas)
      ) {
        mudancas['cartao_id'] = null;
      }
      if (atual['origem'] === 'banco') {
        const travado: Record<string, string> = {};
        if ('valor_centavos' in mudancas) travado['valor_centavos'] = 'o valor do banco não muda';
        if ('data' in mudancas) travado['data'] = 'a data do banco não muda';
        if (Object.keys(travado).length > 0) {
          throw new ErroApi('VALIDACAO', 'Algum dado não está certo. Confira os campos.', travado);
        }
      }
      const inteiro = lancamentoInteiro.safeParse({ ...atual, ...mudancas });
      if (!inteiro.success) throw erroDeValidacao(inteiro.error);
      conferirAlcance('data', campos.data, hoje);

      if ('categoria_id' in mudancas) {
        conferirCategoria(tx, mudancas['categoria_id'] as number | null, String(atual['sentido']));
        mudancas['categoria_definida_por'] = mudancas['categoria_id'] === null ? null : 'pessoa';
        // RF28: a correção no lançamento do banco ensina a regra, no mesmo comando.
        if (atual['origem'] === 'banco' && mudancas['categoria_id'] !== null) {
          ensinarRegra(reg, tx, atual['lancamento_bruto_id'] as number, mudancas['categoria_id'] as number);
        }
        // A pergunta "foi o quê?" ainda aberta fica respondida com a categoria escolhida aqui.
        if (mudancas['categoria_id'] !== null)
          fecharPerguntaDeCategoria(reg, tx, id, mudancas['categoria_id'] as number);
      }
      const mudouOMes = 'data' in mudancas || 'cartao_id' in mudancas;
      if (mudouOMes && !mesPresoNaLigacao(atual)) {
        const dataFinal = String(mudancas['data'] ?? atual['data']);
        const cartao = (('cartao_id' in mudancas ? mudancas['cartao_id'] : atual['cartao_id']) ?? null) as
          number | null;
        mudancas['mes_caixa'] =
          cartao === null
            ? mesDe(dataFinal)
            : mesDaFatura(dataFinal, cartaoDe(tx, cartao, cartao === atual['cartao_id']));
      } else if ('cartao_id' in mudancas && mudancas['cartao_id'] !== null) {
        cartaoDe(tx, mudancas['cartao_id'] as number, mudancas['cartao_id'] === atual['cartao_id']);
      }

      reg.atualizar('lancamento', id, mudancas);
      const item = lerLancamento(tx, id);
      return { descricao: `Corrigiu ${resumo(item)}`, resultado: item };
    },
  };
}

/**
 * Conferir (docs/api.md, bloco 4; RN03): a pessoa viu o lançamento e ele está certo. Só muda o `conferido`; o
 * que já foi conferido dá `CONFLITO`, para o botão repetido não gravar um Desfazer que não desfaz nada.
 */
export function comandoConferirLancamento(id: number): Comando<Record<string, never>, Linha> {
  return {
    nome: 'conferir_lancamento',
    alvo: id,
    esquema: z.object({}),
    executar(reg, _entrada, tx) {
      const atual = lerLancamento(tx, id);
      if (atual['conferido'] === 1) throw new ErroApi('CONFLITO', 'Esse lançamento já foi conferido.');
      reg.atualizar('lancamento', id, { conferido: 1 });
      const item = lerLancamento(tx, id);
      return { descricao: `Conferiu ${resumo(item)}`, resultado: item };
    },
  };
}

/**
 * Tirar da conta (docs/api.md, bloco 4): o feito à mão é apagado (o registro guarda como era); o do
 * banco nunca some, vira `fora_da_conta` com `motivo_fora = pessoa`.
 */
export function comandoExcluirLancamento(id: number): Comando<Record<string, never>, Linha | null> {
  return {
    nome: 'excluir_lancamento',
    alvo: id,
    esquema: z.object({}),
    executar(reg, _entrada, tx) {
      const atual = lerLancamento(tx, id);
      const descricao = `Tirou ${resumo(atual)}`;
      if (atual['origem'] === 'banco') {
        // Também o pendente já juntado no confirmado e o que sumiu do banco: nenhum deles conta.
        if (atual['estado'] !== 'interpretado')
          throw new ErroApi('CONFLITO', 'Esse lançamento já está fora da conta.');
        reg.atualizar('lancamento', id, {
          estado: 'fora_da_conta',
          motivo_fora: 'pessoa',
          estado_definido_por: 'pessoa',
        });
        voltarDesejoSemGasto(reg, tx, atual['desejo_id']);
        return { descricao, resultado: lerLancamento(tx, id) };
      }
      reg.apagar('lancamento', id);
      // O gasto do desejo comprado saiu: o desejo volta a ser planejado (RN04).
      voltarDesejoSemGasto(reg, tx, atual['desejo_id']);
      return { descricao, resultado: null };
    },
  };
}
