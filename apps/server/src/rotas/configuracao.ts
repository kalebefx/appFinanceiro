// GET e PATCH /api/v1/configuracao (docs/api.md, bloco 8; RF66): horário da notificação e tema, em "Mais".
import { Hono } from 'hono';
import { z } from 'zod';
import { comandoMudarConfiguracao, lerConfiguracao } from '../comandos/configuracao';
import { executarComando } from '../comandos/executar';
import type { Banco } from '../db/abrir';
import { lerChave, lerCorpo } from './corpo';

export function rotasConfiguracao(db: Banco): Hono {
  const rotas = new Hono();

  rotas.get('/', (c) => c.json(lerConfiguracao(db)));

  rotas.patch('/', async (c) => {
    const chave = lerChave(c);
    const corpo = await lerCorpo(c, z.unknown());
    const r = executarComando(db, comandoMudarConfiguracao, corpo, { chave, quem: 'pessoa' });
    return c.json({ operacao_id: r.operacao_id, item: r.resultado });
  });

  return rotas;
}
