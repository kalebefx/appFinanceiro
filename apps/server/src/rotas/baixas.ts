// POST /api/v1/baixas (docs/api.md, bloco 4; RF03, RN06): dar baixa à mão numa entrada ou conta fixa.
// Responde 201 quando cria o lançamento e 200 quando liga um que já existia.
import { hojeEmSaoPaulo } from '@appfinanceiro/core';
import { Hono } from 'hono';
import { z } from 'zod';
import { comandoDarBaixa } from '../comandos/baixas';
import { executarComando } from '../comandos/executar';
import type { Banco } from '../db/abrir';
import { lerChave, lerCorpo } from './corpo';

export function rotasBaixas(db: Banco, relogio: () => Date): Hono {
  const rotas = new Hono();

  rotas.post('/', async (c) => {
    const chave = lerChave(c);
    const corpo = await lerCorpo(c, z.unknown());
    const r = executarComando(db, comandoDarBaixa(hojeEmSaoPaulo(relogio())), corpo, {
      chave,
      quem: 'pessoa',
    });
    return c.json({ operacao_id: r.operacao_id, item: r.resultado.item }, r.resultado.criado ? 201 : 200);
  });

  return rotas;
}
