// GET /api/v1/uso-ia?mes= (docs/api.md, bloco 8): o uso da IA no mês, para Mais → Uso da IA (RNF04).
import { hojeEmSaoPaulo, mesDe } from '@appfinanceiro/core';
import { Hono } from 'hono';
import { z } from 'zod';
import { mes } from '../comandos/cadastro';
import type { Banco } from '../db/abrir';
import { usoDoMes } from '../ia/uso';
import { lerConsulta } from './corpo';

export function rotasUsoIa(db: Banco, relogio: () => Date): Hono {
  const rotas = new Hono();

  rotas.get('/', (c) => {
    const filtro = lerConsulta(c, z.object({ mes: mes.optional() }));
    return c.json(usoDoMes(db, filtro.mes ?? mesDe(hojeEmSaoPaulo(relogio()))));
  });

  return rotas;
}
