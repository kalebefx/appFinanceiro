// Lançamentos (docs/api.md, bloco 4): lançar à mão, ler, corrigir e tirar da conta. Toda mudança passa
// pela camada de comandos e devolve `{ operacao_id, item }`.
import { hojeEmSaoPaulo } from '@appfinanceiro/core';
import { Hono } from 'hono';
import { z } from 'zod';
import { mes } from '../comandos/cadastro';
import { executarComando } from '../comandos/executar';
import {
  comandoConferirLancamento,
  comandoCriarLancamento,
  comandoEditarLancamento,
  comandoExcluirLancamento,
  lerLancamento,
} from '../comandos/lancamentos';
import { comandoJuntar } from '../comandos/revisao';
import type { Banco } from '../db/abrir';
import { ErroApi } from '../erros';
import { lerChave, lerConsulta, lerCorpo, lerId } from './corpo';

// Na S01 a lista vem inteira, sem cursor: um mês de lançamentos à mão cabe folgado em 500.
const LIMITE_DA_LISTA = 500;

export function rotasLancamentos(db: Banco, relogio: () => Date): Hono {
  const rotas = new Hono();
  const pessoa = (chave: string) => ({ chave, quem: 'pessoa' as const });
  const hoje = () => hojeEmSaoPaulo(relogio());

  rotas.get('/', (c) => {
    const filtro = lerConsulta(c, z.object({ mes: mes.optional() }));
    // Pede um a mais para saber se passou do limite: a lista nunca é cortada calada.
    const itens = filtro.mes
      ? db.$client
          .prepare('SELECT * FROM lancamento WHERE mes_caixa = ? ORDER BY data DESC, id DESC LIMIT ?')
          .all(filtro.mes, LIMITE_DA_LISTA + 1)
      : db.$client
          .prepare('SELECT * FROM lancamento ORDER BY data DESC, id DESC LIMIT ?')
          .all(LIMITE_DA_LISTA + 1);
    if (itens.length > LIMITE_DA_LISTA) {
      throw new ErroApi('VALIDACAO', 'A lista ficou grande demais. Escolha um mês.', {
        mes: `escolha um mês: são mais de ${LIMITE_DA_LISTA} lançamentos`,
      });
    }
    return c.json({ itens, proximo_cursor: null });
  });

  // O bruto do banco chega na S02, com a Pluggy; o feito à mão não tem bruto.
  rotas.get('/:id', (c) => c.json({ ...lerLancamento(db, lerId(c, 'id')), bruto: null }));

  rotas.post('/', async (c) => {
    const chave = lerChave(c);
    const corpo = await lerCorpo(c, z.unknown());
    const r = executarComando(db, comandoCriarLancamento(hoje()), corpo, pessoa(chave));
    return c.json({ operacao_id: r.operacao_id, item: r.resultado }, 201);
  });

  rotas.patch('/:id', async (c) => {
    const id = lerId(c, 'id');
    const chave = lerChave(c);
    const corpo = await lerCorpo(c, z.unknown());
    const r = executarComando(db, comandoEditarLancamento(id, hoje()), corpo, pessoa(chave));
    return c.json({ operacao_id: r.operacao_id, item: r.resultado });
  });

  rotas.post('/:id/conferir', (c) => {
    const id = lerId(c, 'id');
    const chave = lerChave(c);
    const r = executarComando(db, comandoConferirLancamento(id), {}, pessoa(chave));
      return c.json({ operacao_id: r.operacao_id, item: r.resultado });
    });

  // RF43, RN21: o lançado à mão e o do banco são o mesmo. Responde com o do banco, que fica valendo.
  rotas.post('/:id/juntar', async (c) => {
    const id = lerId(c, 'id');
    const chave = lerChave(c);
    const corpo = await lerCorpo(c, z.unknown());
    const r = executarComando(db, comandoJuntar(id), corpo, pessoa(chave));
    return c.json({ operacao_id: r.operacao_id, item: r.resultado });
  });

  rotas.delete('/:id', (c) => {
    const id = lerId(c, 'id');
    const chave = lerChave(c);
    const r = executarComando(db, comandoExcluirLancamento(id), {}, pessoa(chave));
    return c.json({ operacao_id: r.operacao_id, item: r.resultado });
  });

  return rotas;
}
