// Dia a dia e folga (docs/api.md, bloco 3; RF63 à mão, RN04, RN13).
import { Hono } from 'hono';
import { z } from 'zod';
import { comandoMudarAjustes, lerAjustes, type Ajustes } from '../comandos/ajustes';
import { executarComando } from '../comandos/executar';
import type { Banco } from '../db/abrir';
import { mediaAcompanhada } from '../sobra/dia-a-dia';
import { momentoDe } from './cadastros';
import { lerChave, lerCorpo } from './corpo';

export function rotasAjustes(db: Banco, relogio: () => Date): Hono {
  const rotas = new Hono();

  // RF63: a média do que o app acompanhou, em reais inteiros; `null` sem nenhum mês inteiro.
  const comSugestao = (ajustes: Ajustes) => ({
    ...ajustes,
    sugestao_dia_a_dia_centavos: mediaAcompanhada(db, momentoDe(relogio).hoje)?.valor_centavos ?? null,
  });

  rotas.get('/', (c) => c.json(comSugestao(lerAjustes(db, momentoDe(relogio).mes))));

  rotas.put('/', async (c) => {
    const chave = lerChave(c);
    const corpo = await lerCorpo(c, z.unknown());
    const { mes } = momentoDe(relogio);
    const r = executarComando(db, comandoMudarAjustes(mes), corpo, { chave, quem: 'pessoa' });
    return c.json({ operacao_id: r.operacao_id, item: comSugestao(r.resultado) });
  });

  return rotas;
}
