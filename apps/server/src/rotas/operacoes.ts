// Rotas de operação (docs/api.md, bloco 8). A montagem em /api/v1/operacoes e a sessão entram na Tarefa 6.
// O GET /api/v1/operacoes fica para a S02, com a revisão.
import { Hono } from 'hono';
import { desfazer } from '../comandos/desfazer';
import type { Banco } from '../db/abrir';
import { ErroApi } from '../erros';

export function rotasOperacoes(db: Banco): Hono {
  const rotas = new Hono();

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
