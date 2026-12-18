// Desejos: as cinco rotas de cadastro, "Mudar de mês", "Comprei" e "Desisti" (docs/api.md, bloco 5; RF22–RF25).
import { hojeEmSaoPaulo } from '@appfinanceiro/core';
import { Hono } from 'hono';
import { z } from 'zod';
import { cadastroDesejos, comandoComprarDesejo, comandoDesistirDoDesejo } from '../comandos/desejos';
import { executarComando } from '../comandos/executar';
import type { Banco } from '../db/abrir';
import { responderOndeCabe } from '../sobra/cabe';
import { momentoDe, rotasDeCadastro } from './cadastros';
import { lerChave, lerCorpo, lerId } from './corpo';

export function rotasDesejos(db: Banco, relogio: () => Date): Hono {
  const rotas = new Hono();
  const pessoa = (chave: string) => ({ chave, quem: 'pessoa' as const });

  // Só lê: os 12 meses, com o motivo quando não cabe (RF24, RN15).
  rotas.get('/:id/onde-cabe', (c) =>
    c.json(responderOndeCabe(db, lerId(c, 'id'), hojeEmSaoPaulo(relogio()))),
  );

  rotas.post('/:id/comprar', async (c) => {
    const id = lerId(c, 'id');
    const chave = lerChave(c);
    const corpo = await lerCorpo(c, z.unknown());
    const r = executarComando(db, comandoComprarDesejo(id, momentoDe(relogio)), corpo, pessoa(chave));
    return c.json({ operacao_id: r.operacao_id, ...r.resultado });
  });

  rotas.post('/:id/desistir', (c) => {
    const id = lerId(c, 'id');
    const chave = lerChave(c);
    const r = executarComando(db, comandoDesistirDoDesejo(id, momentoDe(relogio)), {}, pessoa(chave));
    return c.json({ operacao_id: r.operacao_id, item: r.resultado });
  });

  rotas.route('/', rotasDeCadastro(db, relogio, cadastroDesejos));
  return rotas;
}
