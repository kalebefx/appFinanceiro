// Passo 2 da esteira (RN08): a compra numa conta de cartão do banco, com o cartão cadastrado, ganha o `cartao_id`
// e pesa no mês da fatura. Vale o vencimento que o banco manda; sem ele, o `mesDaFatura`. Sem cartão cadastrado,
// a compra fica no mês da data, como `outro`, e a revisão pede o cadastro uma vez (modelo de dados, ponto 9).
import { formatarReais, mesDaFatura, mesDe } from '@appfinanceiro/core';
import { z } from 'zod';
import type { Banco } from '../../db/abrir';
import { mes } from '../../comandos/cadastro';
import { executarComando, type Comando } from '../../comandos/executar';
import type { CartaoConhecido, Conhecidos } from './conhecidos';
import { daBusca, lancamentoOuFalhar, lerNovos, type NovoDoBanco } from './novos';

const comandoCompraNoCartao: Comando<{ lancamento_id: number; cartao_id: number; mes_caixa: string }, null> =
  {
    nome: 'compra_no_cartao',
    esquema: z.object({
      lancamento_id: z.number().int().positive(),
      cartao_id: z.number().int().positive(),
      mes_caixa: mes,
    }),
    executar(reg, { lancamento_id, cartao_id, mes_caixa }, tx) {
      const l = lancamentoOuFalhar(tx, lancamento_id);
      reg.atualizar('lancamento', lancamento_id, { forma_pagamento: 'cartao', cartao_id, mes_caixa });
      return {
        descricao: `Compra no cartão: ${String(l['descricao'])} (${formatarReais(
          Number(l['valor_centavos']),
        )}) pesa na fatura de ${mes_caixa}`,
        resultado: null,
      };
    },
  };

const comandoPedirCadastro: Comando<{ conta_banco_id: number; nome: string; mes: string }, null> = {
  nome: 'pedir_cadastro_do_cartao',
  esquema: z.object({
    conta_banco_id: z.number().int().positive(),
    nome: z.string(),
    mes,
  }),
  executar(reg, { conta_banco_id, nome, mes }) {
    reg.inserir('pergunta', {
      tipo: 'aviso',
      texto: `Cadastre o cartão ${nome} para as compras caírem no mês certo.`,
      opcoes_json: JSON.stringify(['Ok']),
      chave: chaveDoCadastro(conta_banco_id),
      mes,
      criada_por: 'busca',
    });
    return { descricao: `Pediu o cadastro do cartão ${nome}`, resultado: null };
  },
};

const chaveDoCadastro = (contaBancoId: number) => `cartao_sem_cadastro:${contaBancoId}`;

function mesDaCompra(compra: NovoDoBanco, cartao: CartaoConhecido): string {
  return compra.fatura_vencimento ? mesDe(compra.fatura_vencimento) : mesDaFatura(compra.data, cartao);
}

export function passarNoCartao(
  db: Banco,
  brutosNovos: number[],
  conhecidos: Conhecidos,
  execucaoId: number,
): void {
  const compras = lerNovos(db, brutosNovos).filter(
    (n) =>
      n.tipo_conta === 'cartao' && n.sentido === 'sai' && n.estado === 'interpretado' && n.cartao_id === null,
  );
  const jaPediu = db.$client.prepare('SELECT 1 FROM pergunta WHERE chave = ?');
  const pedidos = new Set<number>();

  for (const compra of compras) {
    const cartao = conhecidos.cartaoDaConta.get(compra.conta_banco_id);
    if (cartao) {
      executarComando(
        db,
        comandoCompraNoCartao,
        { lancamento_id: compra.id, cartao_id: cartao.id, mes_caixa: mesDaCompra(compra, cartao) },
        daBusca(execucaoId, 'cartao', compra.id),
      );
    } else if (!pedidos.has(compra.conta_banco_id)) {
      pedidos.add(compra.conta_banco_id);
      if (jaPediu.get(chaveDoCadastro(compra.conta_banco_id))) continue;
      executarComando(
        db,
        comandoPedirCadastro,
        { conta_banco_id: compra.conta_banco_id, nome: compra.nome_conta, mes: compra.mes_caixa },
        daBusca(execucaoId, 'cadastro_do_cartao', compra.conta_banco_id),
      );
    }
  }
}
