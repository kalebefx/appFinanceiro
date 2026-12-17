// Rotas de operação (docs/api.md, bloco 8): o que foi feito, e por quem (RN28), e o Desfazer.
import { Hono } from 'hono';
import { z } from 'zod';
import { data } from '../comandos/cadastro';
import { desfazer } from '../comandos/desfazer';
import { limitesDoDia } from '../comandos/revisao';
import type { Banco } from '../db/abrir';
import { QUEM } from '../db/schema';
import { ErroApi } from '../erros';
import { lerConsulta } from './corpo';

const POR_PAGINA = 50;

const filtro = z.object({
  quem: z.enum(QUEM, { error: 'use pessoa, ia ou busca' }).optional(),
  dia: data.optional(),
  cursor: z.coerce.number({ error: 'cursor inválido' }).int().positive('cursor inválido').optional(),
});

export function rotasOperacoes(db: Banco): Hono {
  const rotas = new Hono();
  // As mais novas primeiro; o cursor é o id da última da página anterior. Filtro vazio vira `NULL` e não filtra.
  const listar = db.$client.prepare(
    `SELECT id, criado_em, comando, quem, descricao, desfaz_operacao_id FROM operacao
      WHERE (:quem IS NULL OR quem = :quem)
        AND (:inicio IS NULL OR (criado_em >= :inicio AND criado_em < :fim))
        AND (:cursor IS NULL OR id < :cursor)
      ORDER BY id DESC LIMIT :limite`,
  );

  rotas.get('/', (c) => {
    const { quem, dia, cursor } = lerConsulta(c, filtro);
    const [inicio, fim] = dia ? limitesDoDia(dia) : [null, null];
    const linhas = listar.all({
      quem: quem ?? null,
      inicio,
      fim,
      cursor: cursor ?? null,
      limite: POR_PAGINA + 1,
    }) as { id: number }[];
    const itens = linhas.slice(0, POR_PAGINA);
    const proximo = linhas.length > POR_PAGINA ? (itens.at(-1)?.id ?? null) : null;
    return c.json({ itens, proximo_cursor: proximo === null ? null : String(proximo) });
  });

  rotas.post('/:id/desfazer', (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) {
      throw new ErroApi('NAO_ENCONTRADO', 'Não achei essa mudança.');
    }
    const chave = c.req.header('Chave-Comando');
    if (!chave) {
      throw new ErroApi('VALIDACAO', 'Faltou a chave do comando.', { 'Chave-Comando': 'obrigatória' });
    }
    return c.json(desfazer(db, id, { chave, quem: 'pessoa' }));
  });

  return rotas;
}
