// O Guardado (docs/api.md, bloco 3; RF47, RF64, RN16–RN18).
import { hojeEmSaoPaulo } from '@appfinanceiro/core';
import { Hono } from 'hono';
import { z } from 'zod';
import { executarComando } from '../comandos/executar';
import { comandoDefinirGuardadoInicial, comandoReservar, comandoTirarReserva } from '../comandos/guardado';
import type { Banco } from '../db/abrir';
import { lerGuardado } from '../sobra/guardado';
import { lerChave, lerCorpo, lerId } from './corpo';

export function rotasGuardado(db: Banco, relogio: () => Date): Hono {
  const rotas = new Hono();
  const hoje = () => hojeEmSaoPaulo(relogio());

  rotas.get('/guardado', (c) => c.json(lerGuardado(db, hoje())));

  rotas.put('/guardado-inicial', async (c) => {
    const chave = lerChave(c);
    const corpo = await lerCorpo(c, z.unknown());
    const r = executarComando(db, comandoDefinirGuardadoInicial(hoje()), corpo, { chave, quem: 'pessoa' });
    return c.json({ operacao_id: r.operacao_id, item: r.resultado });
  });

  rotas.post('/reservas', async (c) => {
    const chave = lerChave(c);
    const corpo = await lerCorpo(c, z.unknown());
    const r = executarComando(db, comandoReservar(hoje()), corpo, { chave, quem: 'pessoa' });
    return c.json({ operacao_id: r.operacao_id, item: r.resultado }, 201);
  });

  rotas.delete('/reservas/:id', (c) => {
    const id = lerId(c, 'id');
    const r = executarComando(db, comandoTirarReserva(id), {}, { chave: lerChave(c), quem: 'pessoa' });
    return c.json({ operacao_id: r.operacao_id, item: r.resultado });
  });

  return rotas;
}
