// POST /api/v1/cabe (docs/api.md, bloco 3; RF22, RF23, RF29, RN13–RN15): responde "cabe?" sem gravar nada.
// Não muda dado, então não pede a Chave-Comando nem passa pela camada de comandos.
import { hojeEmSaoPaulo } from '@appfinanceiro/core';
import { Hono } from 'hono';
import type { Banco } from '../db/abrir';
import { pedidoCabe, responderCabe } from '../sobra/cabe';
import { lerCorpo } from './corpo';

export function rotasCabe(db: Banco, relogio: () => Date): Hono {
  const rotas = new Hono();
  rotas.post('/', async (c) => {
    const pedido = await lerCorpo(c, pedidoCabe);
    return c.json(responderCabe(db, pedido, hojeEmSaoPaulo(relogio())));
  });
  return rotas;
}
