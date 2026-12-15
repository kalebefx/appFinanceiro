// As cinco rotas de cadastro (docs/api.md, bloco 5), iguais para entradas, contas fixas e categorias.
// Toda mudança passa pela camada de comandos e devolve `{ operacao_id, item }`.
import { hojeEmSaoPaulo, mesDe } from '@appfinanceiro/core';
import { Hono } from 'hono';
import { z } from 'zod';
import {
  comandoCriar,
  comandoEditar,
  comandoExcluir,
  itemAtivo,
  itemParaApi,
  listar,
  type DefinicaoCadastro,
  type Momento,
} from '../comandos/cadastro';
import { executarComando } from '../comandos/executar';
import type { Banco } from '../db/abrir';
import { lerChave, lerCorpo, lerId } from './corpo';

/** O carimbo de agora, o dia e o mês de hoje, no dia de São Paulo. */
export function momentoDe(relogio: () => Date): Momento {
  const agora = relogio();
  const hoje = hojeEmSaoPaulo(agora);
  return { agora: agora.toISOString(), hoje, mes: mesDe(hoje) };
}

export function rotasDeCadastro<T extends object>(
  db: Banco,
  relogio: () => Date,
  def: DefinicaoCadastro<T>,
): Hono {
  const rotas = new Hono();
  const pessoa = (chave: string) => ({ chave, quem: 'pessoa' as const });

  rotas.get('/', (c) => c.json(listar(def, db)));

  rotas.get('/:id', (c) => c.json(itemParaApi(def, db, itemAtivo(db, def.tabela, lerId(c, 'id')))));

  rotas.post('/', async (c) => {
    const chave = lerChave(c);
    const corpo = await lerCorpo(c, z.unknown());
    const r = executarComando(db, comandoCriar(def, momentoDe(relogio)), corpo, pessoa(chave));
    return c.json({ operacao_id: r.operacao_id, item: r.resultado }, 201);
  });

  rotas.patch('/:id', async (c) => {
    const id = lerId(c, 'id');
    const chave = lerChave(c);
    const corpo = await lerCorpo(c, z.unknown());
    const r = executarComando(db, comandoEditar(def, id, momentoDe(relogio)), corpo, pessoa(chave));
    return c.json({ operacao_id: r.operacao_id, item: r.resultado });
  });

  rotas.delete('/:id', (c) => {
    const id = lerId(c, 'id');
    const chave = lerChave(c);
    const r = executarComando(db, comandoExcluir(def, id, momentoDe(relogio)), {}, pessoa(chave));
    return c.json({ operacao_id: r.operacao_id, item: r.resultado });
  });

  return rotas;
}
