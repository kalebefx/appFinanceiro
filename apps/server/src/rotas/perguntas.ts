// POST /api/v1/perguntas/{id}/responder (docs/api.md, bloco 6; RF28): o botão da revisão aplica a resposta.
import { hojeEmSaoPaulo } from '@appfinanceiro/core';
import { Hono } from 'hono';
import { z } from 'zod';
import { executarComando } from '../comandos/executar';
import { comandoResponderPergunta } from '../comandos/perguntas';
import type { Banco } from '../db/abrir';
import { lerChave, lerCorpo, lerId } from './corpo';

export function rotasPerguntas(db: Banco, relogio: () => Date): Hono {
  const rotas = new Hono();

  rotas.post('/:id/responder', async (c) => {
    const id = lerId(c, 'id');
    const chave = lerChave(c);
    const corpo = await lerCorpo(c, z.unknown());
    const r = executarComando(db, comandoResponderPergunta(id, hojeEmSaoPaulo(relogio())), corpo, {
      chave,
      quem: 'pessoa',
    });
    return c.json({ operacao_id: r.operacao_id, item: r.resultado });
  });

  return rotas;
}
