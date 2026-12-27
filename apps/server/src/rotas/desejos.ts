// Desejos: as cinco rotas de cadastro (as leituras dizem se cada um cabe no mês dele), "Mudar de mês", "Comprei" e
// "Desisti" (docs/api.md, bloco 5; RF22–RF25).
import { hojeEmSaoPaulo } from '@appfinanceiro/core';
import { Hono } from 'hono';
import { z } from 'zod';
import { itemAtivo, listar } from '../comandos/cadastro';
import {
  cadastroDesejos,
  comandoComprarDesejo,
  comandoDesistirDoDesejo,
  comandoUsarGuardadoNoDesejo,
} from '../comandos/desejos';
import { executarComando } from '../comandos/executar';
import type { Banco } from '../db/abrir';
import { comCabeNoMes, responderOndeCabe } from '../sobra/cabe';
import { momentoDe, rotasDeCadastro } from './cadastros';
import { lerChave, lerCorpo, lerId } from './corpo';

export function rotasDesejos(db: Banco, relogio: () => Date): Hono {
  const rotas = new Hono();
  const pessoa = (chave: string) => ({ chave, quem: 'pessoa' as const });

  // Vêm antes das do cadastro: a lista e o desejo sozinho ganham `cabe` e `mes_passou`.
  rotas.get('/', (c) => c.json(comCabeNoMes(db, listar(cadastroDesejos, db), hojeEmSaoPaulo(relogio()))));
  rotas.get('/:id', (c) => {
    const [desejo] = comCabeNoMes(db, [itemAtivo(db, 'desejo', lerId(c, 'id'))], hojeEmSaoPaulo(relogio()));
    return c.json(desejo);
  });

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

  rotas.post('/:id/usar-guardado', async (c) => {
    const comando = comandoUsarGuardadoNoDesejo(lerId(c, 'id'), momentoDe(relogio));
    const chave = lerChave(c);
    const r = executarComando(db, comando, await lerCorpo(c, z.unknown()), pessoa(chave));
    return c.json({ operacao_id: r.operacao_id, item: r.resultado });
  });

  rotas.route('/', rotasDeCadastro(db, relogio, cadastroDesejos));
  return rotas;
}
