import type { Context } from 'hono';
import type { z } from 'zod';
import { ErroApi, erroDeValidacao } from '../erros';

/** Lê o corpo JSON do pedido e confere com o Zod. Corpo que não é JSON ou dado errado: `VALIDACAO`. */
export async function lerCorpo<T>(c: Context, esquema: z.ZodType<T>): Promise<T> {
  let corpo: unknown;
  try {
    corpo = await c.req.json();
  } catch {
    throw new ErroApi('VALIDACAO', 'O pedido chegou sem um JSON válido.');
  }
  const lido = esquema.safeParse(corpo);
  if (!lido.success) throw erroDeValidacao(lido.error);
  return lido.data;
}
