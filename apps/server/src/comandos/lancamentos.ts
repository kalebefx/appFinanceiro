// Lançamento à mão (RF10, RF11; docs/api.md, bloco 4). Feito na tela: `origem = tela`, já conferido,
// e o mês de caixa sai da data (RN01). O cartão (forma de pagamento e `cartao_id`) entra na S02.
import { type Data, formatarReais, mesDe } from '@appfinanceiro/core';
import { z } from 'zod';
import type { Banco } from '../db/abrir';
import { FORMAS_PAGAMENTO, SENTIDOS } from '../db/schema';
import { ErroApi, erroDeValidacao } from '../erros';
import { centavos, conferirAlcance, data, texto, umDe, type Edicao } from './cadastro';
import type { Comando, Linha } from './executar';

const CARTAO_DEPOIS = 'Cartão entra na próxima versão.';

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
  // Só para recusar com a mensagem certa enquanto o cartão não existe.
  cartao_id: z.unknown().optional(),
});

/** As travas que envolvem mais de um campo, iguais às do banco: saída tem forma de pagamento; cartão só na S02. */
const lancamentoInteiro = campos.superRefine((l, ctx) => {
  if (l.forma_pagamento === 'cartao') {
    ctx.addIssue({ code: 'custom', path: ['forma_pagamento'], message: CARTAO_DEPOIS });
  } else if (l.sentido === 'sai' && !l.forma_pagamento) {
    ctx.addIssue({ code: 'custom', path: ['forma_pagamento'], message: 'informe como foi pago' });
  }
  if (l.cartao_id !== undefined && l.cartao_id !== null) {
    ctx.addIssue({ code: 'custom', path: ['cartao_id'], message: CARTAO_DEPOIS });
  }
});

export type NovoLancamento = z.infer<typeof campos>;

const edicao = campos.pick({
  valor_centavos: true,
  data: true,
  descricao: true,
  categoria_id: true,
  forma_pagamento: true,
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

/** O lançamento como a API devolve, ou `NAO_ENCONTRADO`. */
export function lerLancamento(tx: Banco, id: number): Linha {
  const linha = tx.$client.prepare('SELECT * FROM lancamento WHERE id = ?').get(id) as Linha | undefined;
  if (!linha) throw new ErroApi('NAO_ENCONTRADO', 'Não achei esse lançamento. Ele pode ter sido apagado.');
  return linha;
}

/** A categoria tem de existir, não estar excluída e ser do tipo do lançamento (gasto para saída). */
function conferirCategoria(tx: Banco, categoriaId: number | null | undefined, sentido: string): void {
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
 * mais de 10 anos de hoje.
 */
export function comandoCriarLancamento(hoje: Data): Comando<NovoLancamento, Linha> {
  return {
    nome: 'criar_lancamento',
    esquema: lancamentoInteiro,
    executar(reg, l, tx) {
      conferirAlcance('data', l.data, hoje);
      conferirCategoria(tx, l.categoria_id, l.sentido);
      const categoria = l.categoria_id ?? null;
      const id = reg.inserir('lancamento', {
        origem: 'tela',
        sentido: l.sentido,
        valor_centavos: l.valor_centavos,
        data: l.data,
        mes_caixa: mesDe(l.data),
        descricao: l.descricao,
        categoria_id: categoria,
        categoria_definida_por: categoria === null ? null : 'pessoa',
        forma_pagamento: l.forma_pagamento ?? null,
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
 * passa pelas mesmas travas. Valor e data de lançamento do banco não mudam. Mudar a data muda o mês
 * de caixa, menos no lançamento ligado a uma previsão, que fica no mês dela (RN06).
 */
export function comandoEditarLancamento(id: number, hoje: Data): Comando<EdicaoLancamento, Linha> {
  return {
    nome: 'editar_lancamento',
    alvo: id,
    esquema: esquemaEdicao,
    executar(reg, campos, tx) {
      const mudancas: Linha = Object.fromEntries(Object.entries(campos).filter(([, v]) => v !== undefined));
      if (Object.keys(mudancas).length === 0) {
        throw new ErroApi('VALIDACAO', 'Nada para mudar. Mande ao menos um campo.');
      }
      const atual = lerLancamento(tx, id);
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
      }
      const ligado = atual['entrada_id'] !== null || atual['conta_fixa_id'] !== null;
      if (typeof mudancas['data'] === 'string' && !ligado) mudancas['mes_caixa'] = mesDe(mudancas['data']);

      reg.atualizar('lancamento', id, mudancas);
      const item = lerLancamento(tx, id);
      return { descricao: `Corrigiu ${resumo(item)}`, resultado: item };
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
        if (atual['estado'] === 'fora_da_conta')
          throw new ErroApi('CONFLITO', 'Esse lançamento já está fora da conta.');
        reg.atualizar('lancamento', id, {
          estado: 'fora_da_conta',
          motivo_fora: 'pessoa',
          estado_definido_por: 'pessoa',
        });
        return { descricao, resultado: lerLancamento(tx, id) };
      }
      reg.apagar('lancamento', id);
      return { descricao, resultado: null };
    },
  };
}
