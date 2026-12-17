// A revisão do dia (docs/api.md, bloco 6; RF27): o que a busca e a IA fizeram, as perguntas e "Está tudo certo".
import { hojeEmSaoPaulo } from '@appfinanceiro/core';
import { Hono } from 'hono';
import { z } from 'zod';
import { data } from '../comandos/cadastro';
import { executarComando } from '../comandos/executar';
import { comandoTudoCerto } from '../comandos/revisao';
import type { Banco } from '../db/abrir';
import { montarRevisao } from '../revisao/montar';
import { lerChave, lerConsulta, lerCorpo } from './corpo';

export function rotasRevisao(db: Banco, relogio: () => Date): Hono {
  const rotas = new Hono();

  rotas.get('/', (c) => {
    const { dia } = lerConsulta(c, z.object({ dia: data.optional() }));
    return c.json(montarRevisao(db, dia ?? hojeEmSaoPaulo(relogio())));
  });

  rotas.post('/tudo-certo', async (c) => {
    const chave = lerChave(c);
    const corpo = await lerCorpo(c, z.unknown());
    const r = executarComando(db, comandoTudoCerto, corpo, { chave, quem: 'pessoa' });
    return c.json({ operacao_id: r.operacao_id, item: r.resultado });
  });

  return rotas;
}
