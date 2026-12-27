// Seu começo (docs/api.md, bloco 6; RF63, RF64). As sugestões leem o banco na hora; confirmar não precisa dele.
import { Hono } from 'hono';
import { z } from 'zod';
import { ErroPluggy, type ClientePluggy } from '../banco/cliente';
import { lerHistorico } from '../banco/historico';
import { bancoLigadoDesde } from '../banco/esteira/atrasadas';
import { comandoConfirmarComeco, sugestoesDoComeco } from '../comandos/comeco';
import { executarComando } from '../comandos/executar';
import type { Banco } from '../db/abrir';
import { ErroApi } from '../erros';
import { NAO_CONFIGURADO, PLUGGY_FORA } from './banco';
import { momentoDe } from './cadastros';
import { lerChave, lerCorpo } from './corpo';

export function rotasComeco(db: Banco, relogio: () => Date, pluggy: ClientePluggy | null): Hono {
  const rotas = new Hono();

  rotas.get('/sugestoes', async (c) => {
    if (!pluggy) throw new ErroApi('BANCO_FORA', NAO_CONFIGURADO);
    if (bancoLigadoDesde(db) === null) {
      throw new ErroApi('CONFLITO', 'Ligue um banco primeiro: as sugestões saem do histórico dele.');
    }
    const { hoje } = momentoDe(relogio);
    try {
      return c.json(sugestoesDoComeco(db, await lerHistorico(db, pluggy, hoje), hoje));
    } catch (erro) {
      if (!(erro instanceof ErroPluggy)) throw erro;
      // Só o motivo vai para o log, como ao ligar o banco.
      console.error(`Pluggy no Seu começo: ${erro.motivo}`);
      throw new ErroApi('BANCO_FORA', PLUGGY_FORA);
    }
  });

  rotas.post('/confirmar', async (c) => {
    const chave = lerChave(c);
    const pedido = await lerCorpo(c, z.unknown());
    const r = executarComando(db, comandoConfirmarComeco(momentoDe(relogio)), pedido, {
      chave,
      quem: 'pessoa',
    });
    return c.json({ operacao_id: r.operacao_id, ...r.resultado }, 201);
  });

  return rotas;
}
