// As ferramentas da IA (docs/api.md, bloco 7): a única forma de ela agir. Cada uma chama o mesmo comando ou a mesma
// consulta da rota, com o mesmo esquema Zod, e mostra o resultado num evento montado pelo código. A lista é fechada:
// nenhuma apaga, paga, move dinheiro nem lê configuração (docs/seguranca-e-operacao.md, bloco 5, item 2).
import type { Data } from '@appfinanceiro/core';
import { tool, type ToolSet } from 'ai';
import { z } from 'zod';
import { centavos, mes, texto } from '../comandos/cadastro';
import { INVALIDO, parcelas, valoresDasParcelas } from '../comandos/dividas';
import { idDe } from '../comandos/lancamentos';
import type { Banco } from '../db/abrir';
import { ErroApi } from '../erros';
import { responderCabe, type PedidoCabe } from '../sobra/cabe';
import type { Emitir } from './eventos';

export interface ContextoDasFerramentas {
  db: Banco;
  hoje: Data;
  /** A mensagem da pessoa: dela sai a chave de cada ação (`mensagem:{id}:{n}`), para refazer não repetir nada. */
  mensagemId: number;
  emitir: Emitir;
}

/** As que já respondem com cartão, pergunta ou operação: depois delas, o modelo não é chamado de novo. */
export const ENCERRAM: ReadonlySet<string> = new Set(['cabe']);

// O modelo manda `null` no que a pessoa não disse: vale o mesmo que não mandar.
const entradaCabe = z.object({
  descricao: texto.describe('O que a pessoa quer comprar, em poucas palavras. Ex.: "Tênis".'),
  numero_parcelas: parcelas.nullish().describe('Em quantas vezes. À vista: 1.'),
  total_centavos: centavos
    .nullish()
    .describe('O preço total, em centavos. Use este quando a pessoa diz o preço, mesmo parcelado.'),
  valor_parcela_centavos: centavos
    .nullish()
    .describe('O valor de cada parcela, em centavos. Só quando a pessoa diz a parcela, não o total.'),
  mes: mes.nullish().describe('O mês da compra, AAAA-MM. Sem ele, o mês de hoje. Não mande com cartao_id.'),
  cartao_id: idDe('o cartão').nullish().describe('O id do cartão, só se a pessoa disser qual cartão.'),
  desejo_id: idDe('o desejo')
    .nullish()
    .describe('O id do desejo, quando a pergunta é sobre um já cadastrado.'),
});

/** RF29: responde "cabe?" com o cartão do packages/core, pela mesma função do POST /cabe. Não grava nada. */
function ferramentaCabe({ db, hoje, emitir }: ContextoDasFerramentas) {
  return tool({
    description:
      'Diz se uma compra cabe nos meses da pessoa, à vista ou parcelada. Só simula: não grava nada.',
    inputSchema: entradaCabe,
    execute: async (e) => {
      const numero_parcelas = e.numero_parcelas ?? 1;
      const erros: Record<string, string> = {};
      // Quem divide o preço em parcelas é o código (RN09), não a IA.
      const valores = valoresDasParcelas(
        {
          total_centavos: e.total_centavos ?? undefined,
          valor_parcela_centavos: e.valor_parcela_centavos ?? undefined,
        },
        numero_parcelas,
        erros,
      );
      if (!valores) throw new ErroApi('VALIDACAO', INVALIDO, erros);
      const pedido: PedidoCabe = {
        numero_parcelas,
        valor_parcela_centavos: valores.valor_parcela_centavos,
        primeira_parcela_centavos: valores.primeira_parcela_centavos,
        ...(e.mes ? { mes: e.mes } : {}),
        ...(e.cartao_id ? { cartao_id: e.cartao_id } : {}),
        ...(e.desejo_id ? { desejo_id: e.desejo_id } : {}),
      };
      const resultado = responderCabe(db, pedido, hoje);
      await emitir({ tipo: 'cartao', cartao: { tipo: 'cabe', descricao: e.descricao, pedido, resultado } });
      return { resposta: resultado.resposta };
    },
  });
}

export function criarFerramentas(ctx: ContextoDasFerramentas): ToolSet {
  return { cabe: ferramentaCabe(ctx) };
}
