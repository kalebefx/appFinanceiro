// Entradas: as cinco rotas de cadastro e as exceções do mês (docs/api.md, bloco 5; RF06, RN05).
import { Hono } from 'hono';
import { z } from 'zod';
import { comandoMarcarExcecao, comandoTirarExcecao, cadastroEntradas } from '../comandos/entradas';
import { executarComando } from '../comandos/executar';
import type { Banco } from '../db/abrir';
import { rotasDeCadastro } from './cadastros';
import { lerChave, lerCorpo, lerId } from './corpo';

export function rotasEntradas(db: Banco, relogio: () => Date): Hono {
  const rotas = new Hono();

  rotas.post('/:id/excecoes', async (c) => {
    const id = lerId(c, 'id');
    const chave = lerChave(c);
    const corpo = await lerCorpo(c, z.unknown());
    const r = executarComando(db, comandoMarcarExcecao(id), corpo, { chave, quem: 'pessoa' });
    return c.json({ operacao_id: r.operacao_id, item: r.resultado }, 201);
  });

  rotas.delete('/:id/excecoes/:excecao_id', (c) => {
    const id = lerId(c, 'id');
    const excecaoId = lerId(c, 'excecao_id');
    const chave = lerChave(c);
    const r = executarComando(db, comandoTirarExcecao(id, excecaoId), {}, { chave, quem: 'pessoa' });
    return c.json({ operacao_id: r.operacao_id, item: r.resultado });
  });

  rotas.route('/', rotasDeCadastro(db, relogio, cadastroEntradas));
  return rotas;
}
