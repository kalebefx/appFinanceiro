// Contas fixas: as cinco rotas de cadastro, pausar e reativar (docs/api.md, bloco 5; RF68, RN24).
import { Hono } from 'hono';
import { z } from 'zod';
import { cadastroContasFixas, comandoMudarStatus } from '../comandos/contas-fixas';
import { executarComando } from '../comandos/executar';
import type { Banco } from '../db/abrir';
import { momentoDe, rotasDeCadastro } from './cadastros';
import { lerChave, lerCorpo, lerId } from './corpo';

export function rotasContasFixas(db: Banco, relogio: () => Date): Hono {
  const rotas = new Hono();

  for (const [caminho, status] of [
    ['pausar', 'pausada'],
    ['reativar', 'ativa'],
  ] as const) {
    rotas.post(`/:id/${caminho}`, async (c) => {
      const comando = comandoMudarStatus(lerId(c, 'id'), status, momentoDe(relogio).hoje);
      const chave = lerChave(c);
      const r = executarComando(db, comando, await lerCorpo(c, z.unknown()), { chave, quem: 'pessoa' });
      return c.json({ operacao_id: r.operacao_id, item: r.resultado });
    });
  }

  rotas.route('/', rotasDeCadastro(db, relogio, cadastroContasFixas));
  return rotas;
}
