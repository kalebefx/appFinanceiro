// Rotas do banco (docs/api.md, bloco 6; RF44, RF45, RF59, RF65). Sem as chaves da Pluggy no .env, o banco fica
// desligado e toda rota daqui diz isso; o resto do app segue no manual (RNF08).
import { hojeEmSaoPaulo } from '@appfinanceiro/core';
import { Hono } from 'hono';
import { ErroPluggy, type ClientePluggy } from '../banco/cliente';
import {
  comandoDesligarBanco,
  comandoLigarBanco,
  conexaoAtiva,
  conexaoPeloItem,
  dataDeInicio,
  esquemaLigar,
  listarConexoes,
  type DadosDoItem,
} from '../comandos/banco';
import { executarComando, respostaRepetida } from '../comandos/executar';
import type { Banco } from '../db/abrir';
import { ErroApi } from '../erros';
import { momentoDe } from './cadastros';
import { rodarBusca, type ConfigBusca } from '../rotinas/busca';
import { lerChave, lerCorpo, lerId } from './corpo';

export const NAO_CONFIGURADO = 'O banco não está configurado neste servidor.';
export const PLUGGY_FORA = 'O Meu Pluggy não respondeu. Tente de novo em alguns minutos.';
const ITEM_NAO_ACHADO = 'Não achei esse banco no Meu Pluggy. Confira o id copiado.';

/** Até o endereço certo ser conferido com a conta do Meu Pluggy (docs/api.md, pontos decididos, item 3). */
const ENDERECO_RENOVAR = 'https://meu.pluggy.ai';

export function rotasBanco(
  db: Banco,
  relogio: () => Date,
  pluggy: ClientePluggy | null,
  aoTerminarBusca?: ConfigBusca['aoTerminarBusca'],
): Hono {
  const rotas = new Hono();

  if (!pluggy) {
    rotas.all('*', () => {
      throw new ErroApi('BANCO_FORA', NAO_CONFIGURADO);
    });
    return rotas;
  }

  rotas.get('/', (c) => c.json(listarConexoes(db)));

  rotas.post('/conexoes', async (c) => {
    const chave = lerChave(c);
    const pedido = await lerCorpo(c, esquemaLigar);
    const agora = relogio();
    const hoje = hojeEmSaoPaulo(agora);

    // O pedido repetido devolve a primeira resposta sem perguntar de novo à Pluggy.
    const repetida = respostaRepetida(db, { nome: 'ligar_banco' }, pedido, chave);
    if (repetida) return c.json(itemDaResposta(repetida), 201);

    // Antes de ir à Pluggy: a data e o "já ligado". O comando confere tudo de novo na transação.
    dataDeInicio(pedido, hoje);
    if (conexaoPeloItem(db, pedido.item_id_pluggy)?.['excluido_em'] === null) {
      throw new ErroApi('CONFLITO', 'Esse banco já está ligado.');
    }

    const dados = await lerDaPluggy(pluggy, pedido.item_id_pluggy);
    const r = executarComando(
      db,
      comandoLigarBanco(
        dados,
        hoje,
        momentoDe(() => agora),
      ),
      pedido,
      {
        chave,
        quem: 'pessoa',
      },
    );
    return c.json(itemDaResposta(r), 201);
  });

  rotas.delete('/conexoes/:id', (c) => {
    const id = lerId(c, 'id');
    const chave = lerChave(c);
    const r = executarComando(
      db,
      comandoDesligarBanco(id, momentoDe(relogio)),
      {},
      { chave, quem: 'pessoa' },
    );
    return c.json({ operacao_id: r.operacao_id });
  });

  // RF66, "Atualizar agora": responde na hora, e o app acompanha a busca pelo GET /estado. Com uma busca
  // rodando (a do agendador ou outro toque), `CONFLITO` com a mensagem pronta para a tela.
  rotas.post('/atualizar', (c) => {
    const cfg = { pluggy, ...(aoTerminarBusca ? { aoTerminarBusca } : {}) };
    const { execucao_id } = rodarBusca(db, cfg, relogio(), 'pessoa');
    return c.json({ execucao_id }, 202);
  });

  rotas.get('/conexoes/:id/renovar', (c) => {
    conexaoAtiva(db, lerId(c, 'id'));
    return c.json({ url: ENDERECO_RENOVAR });
  });

  return rotas;
}

function itemDaResposta(r: { operacao_id: number; resultado: unknown }) {
  return { operacao_id: r.operacao_id, item: r.resultado };
}

/** O item, as contas e o documento do titular. Pluggy fora ou chave errada: `BANCO_FORA`, e nada é gravado. */
async function lerDaPluggy(pluggy: ClientePluggy, itemId: string): Promise<DadosDoItem> {
  try {
    const item = await pluggy.item(itemId);
    const [contas, documento] = await Promise.all([pluggy.contas(itemId), pluggy.documentoDoTitular(itemId)]);
    return { item, contas, documento };
  } catch (erro) {
    if (erro instanceof ErroPluggy) {
      // Só o motivo vai para o log: nada de chave, valor ou descrição (docs/seguranca-e-operacao.md, bloco 4).
      console.error(`Pluggy ao ligar o banco: ${erro.motivo}`);
      if (erro.motivo === 'nao_encontrado') throw new ErroApi('NAO_ENCONTRADO', ITEM_NAO_ACHADO);
      throw new ErroApi('BANCO_FORA', PLUGGY_FORA);
    }
    throw erro;
  }
}
