import { randomUUID } from 'node:crypto';
import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { z } from 'zod';

// As mensagens padrão do Zod (quando o esquema não traz a sua) saem em português, nunca em inglês:
// elas chegam à pessoa em `campos` (ex.: um corpo `null` ou um texto que veio como número).
z.config(z.locales.pt());

// Códigos fixos de erro da API (docs/api.md, bloco 1, item 3).
export type CodigoErro =
  | 'NAO_AUTENTICADO'
  | 'ORIGEM_RECUSADA'
  | 'VALIDACAO'
  | 'NAO_ENCONTRADO'
  | 'CONFLITO'
  | 'BANCO_FORA'
  | 'ERRO_INTERNO';

const STATUS: Record<CodigoErro, ContentfulStatusCode> = {
  NAO_AUTENTICADO: 401,
  ORIGEM_RECUSADA: 403,
  VALIDACAO: 400,
  NAO_ENCONTRADO: 404,
  CONFLITO: 409,
  BANCO_FORA: 502,
  ERRO_INTERNO: 500,
};

/** Erro que a pessoa vê. A `mensagem` já vem escrita para ela; `campos` diz o que corrigir. */
export class ErroApi extends Error {
  readonly codigo: CodigoErro;
  readonly campos: Record<string, string> | undefined;

  constructor(codigo: CodigoErro, mensagem: string, campos?: Record<string, string>) {
    super(mensagem);
    this.name = 'ErroApi';
    this.codigo = codigo;
    this.campos = campos;
  }

  get status(): ContentfulStatusCode {
    return STATUS[this.codigo];
  }

  paraJson(): { erro: { codigo: CodigoErro; mensagem: string; campos?: Record<string, string> } } {
    return {
      erro: {
        codigo: this.codigo,
        mensagem: this.message,
        ...(this.campos ? { campos: this.campos } : {}),
      },
    };
  }
}

/**
 * Tratador de erro do Hono: `ErroApi` vira o seu código; qualquer outro, `500 ERRO_INTERNO`.
 */
export function tratarErro(erro: Error, c: Context): Response {
  if (erro instanceof ErroApi) return c.json(erro.paraJson(), erro.status);
  // Código curto: aparece para a pessoa e no log (journalctl), para achar o erro sem expor detalhes.
  const codigo = randomUUID().slice(0, 8);
  console.error(`Erro interno ${codigo}`, erro);
  const interno = new ErroApi(
    'ERRO_INTERNO',
    `Algo deu errado do nosso lado. Tente de novo. (código ${codigo})`,
  );
  return c.json(interno.paraJson(), interno.status);
}

/** Problemas do Zod viram `VALIDACAO`, com cada campo (pelo caminho) e o que corrigir. */
export function erroDeValidacao(erro: z.ZodError): ErroApi {
  const campos: Record<string, string> = {};
  for (const problema of erro.issues) {
    const campo = problema.path.map(String).join('.') || 'entrada';
    campos[campo] ??= problema.message;
  }
  return new ErroApi('VALIDACAO', 'Algum dado não está certo. Confira os campos.', campos);
}
