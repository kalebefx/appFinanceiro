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

/** O maior tamanho da `Chave-Comando`. A tela manda um UUID (36 letras). */
export const TAMANHO_MAXIMO_CHAVE = 128;

/** A `Chave-Comando` de quem muda dado (docs/api.md, bloco 1, item 4). Sem ela, nada muda. */
export function lerChave(c: Context): string {
  const chave = c.req.header('Chave-Comando');
  if (!chave) {
    throw new ErroApi('VALIDACAO', 'Faltou a chave do comando.', { 'Chave-Comando': 'obrigatória' });
  }
  if (chave.length > TAMANHO_MAXIMO_CHAVE) {
    throw new ErroApi('VALIDACAO', 'A chave do comando é comprida demais.', {
      'Chave-Comando': `use no máximo ${TAMANHO_MAXIMO_CHAVE} caracteres`,
    });
  }
  return chave;
}

/** O id do caminho. Um id que não é número inteiro positivo não existe. */
export function lerId(c: Context, nome: string): number {
  const id = Number(c.req.param(nome));
  if (!Number.isInteger(id) || id <= 0) {
    throw new ErroApi('NAO_ENCONTRADO', 'Não achei esse item.');
  }
  return id;
}

/** Lê os parâmetros da consulta (`?mes=`) e confere com o Zod. Dado errado: `VALIDACAO` no campo. */
export function lerConsulta<T>(c: Context, esquema: z.ZodType<T>): T {
  const lido = esquema.safeParse(c.req.query());
  if (!lido.success) throw erroDeValidacao(lido.error);
  return lido.data;
}
