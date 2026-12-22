// A nossa leitura do bruto (modelo de dados, bloco 5, item 3): cada bruto vira exatamente um `lancamento`,
// pelo comando `trazer_do_banco` (quem = busca). O de R$ 0,00 fica só no bruto: não muda dinheiro (15/12/2026).
// O cartão (mês da fatura, `cartao_id`) é o passo seguinte (`cartao.ts`): aqui a compra fica no mês da data.
// O gasto já entra com a categoria da Pluggy traduzida (`categoria_definida_por = pluggy`), sem operação própria.
import { dataLocal, formatarReais, mesDe } from '@appfinanceiro/core';
import { z } from 'zod';
import type { Banco } from '../../db/abrir';
import { ErroApi } from '../../erros';
import { MAXIMO_DE_LETRAS } from '../../comandos/cadastro';
import { executarComando, type Comando, type Linha } from '../../comandos/executar';
import { limparTextoDoBanco } from '../../texto';
import { traduzirCategoriaPluggy } from '../categorias-pluggy';

export const TRAZER_DO_BANCO = 'trazer_do_banco';

/** Pix, quando a Pluggy diz (`paymentData.paymentMethod` ou `operationType`, docs/referencias/teste-pluggy.md). */
function ehPix(dadosJson: string): boolean {
  const dados = JSON.parse(dadosJson) as {
    operationType?: unknown;
    paymentData?: { paymentMethod?: unknown } | null;
  };
  return dados.paymentData?.paymentMethod === 'PIX' || dados.operationType === 'PIX';
}

/**
 * `pix` quando a Pluggy diz Pix; `outro` no resto. A compra na conta de cartão também fica `outro` aqui:
 * `cartao` exige o `cartao_id`, que só o passo do cartão (`cartao.ts`) liga (modelo de dados, pontos decididos, 9).
 */
function formaDePagamento(bruto: Linha, tipoConta: string): 'pix' | 'outro' {
  if (tipoConta === 'cartao') return 'outro';
  return ehPix(String(bruto['dados_json'])) ? 'pix' : 'outro';
}

/** A categoria nossa para a da Pluggy, só no gasto: as 8 categorias da tradução são de gasto. */
function categoriaDaPluggy(bruto: Linha, porCodigo: Map<string, number>): number | null {
  const codigo = traduzirCategoriaPluggy(bruto['categoria_pluggy'] as string | null);
  return Number(bruto['valor_centavos']) < 0 && codigo !== null ? (porCodigo.get(codigo) ?? null) : null;
}

const comandoTrazerDoBanco = (
  porCodigo: Map<string, number>,
): Comando<{ bruto_id: number }, { lancamento_id: number }> => ({
  nome: TRAZER_DO_BANCO,
  esquema: z.object({ bruto_id: z.number().int().positive() }),
  executar(reg, { bruto_id }, tx) {
    const bruto = tx.$client
      .prepare(
        `SELECT b.*, c.tipo AS tipo_conta FROM lancamento_bruto b JOIN conta_banco c ON c.id = b.conta_banco_id
         WHERE b.id = ?`,
      )
      .get(bruto_id) as Linha | undefined;
    if (!bruto) throw new ErroApi('NAO_ENCONTRADO', 'Não achei esse lançamento do banco.');
    const valor = Number(bruto['valor_centavos']);
    if (valor === 0) throw new Error('Lançamento de R$ 0,00 não vira lançamento.');

    // O texto do banco é dado: vai para a descrição, nunca como instrução, sem o que não aparece na tela.
    const descricao = (
      limparTextoDoBanco(bruto['descricao']) ||
      limparTextoDoBanco(bruto['nome_contraparte']) ||
      'Lançamento do banco'
    ).slice(0, MAXIMO_DE_LETRAS);
    const data = dataLocal(String(bruto['data_hora_pluggy'])); // RN27
    const categoria = categoriaDaPluggy(bruto, porCodigo);
    const id = reg.inserir('lancamento', {
      origem: 'banco',
      sentido: valor < 0 ? 'sai' : 'entra',
      valor_centavos: Math.abs(valor),
      data,
      mes_caixa: mesDe(data),
      descricao,
      categoria_id: categoria,
      categoria_definida_por: categoria === null ? null : 'pluggy',
      forma_pagamento: formaDePagamento(bruto, String(bruto['tipo_conta'])),
      conferido: 0,
      estado: 'interpretado',
      lancamento_bruto_id: bruto_id,
      conta_banco_id: bruto['conta_banco_id'],
    });
    return {
      descricao: `Trouxe do banco ${descricao} (${formatarReais(Math.abs(valor))})`,
      resultado: { lancamento_id: id },
    };
  },
});

/** Cria o lançamento de cada bruto novo e devolve quantos foram criados. */
export function interpretar(db: Banco, brutosNovos: number[], execucaoId: number): number {
  const valorDe = db.$client.prepare('SELECT valor_centavos FROM lancamento_bruto WHERE id = ?');
  const porCodigo = new Map(
    (
      db.$client
        .prepare('SELECT codigo, id FROM categoria WHERE codigo IS NOT NULL AND excluido_em IS NULL')
        .all() as { codigo: string; id: number }[]
    ).map((c) => [c.codigo, c.id]),
  );
  const comando = comandoTrazerDoBanco(porCodigo);
  let criados = 0;
  for (const brutoId of brutosNovos) {
    const { valor_centavos } = valorDe.get(brutoId) as { valor_centavos: number };
    if (valor_centavos === 0) continue;
    executarComando(
      db,
      comando,
      { bruto_id: brutoId },
      { chave: `busca:${execucaoId}:trazer:${brutoId}`, quem: 'busca' },
    );
    criados++;
  }
  return criados;
}
