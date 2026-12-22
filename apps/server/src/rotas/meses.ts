// Os meses (docs/api.md, bloco 3): o "Seu ano" e o mês em detalhe. Só leitura: carrega os dados e
// chama o packages/core, que faz toda a conta (RN02–RN05, RN13, RN14). Nada aqui calcula sobra.
import { detalharMes, hojeEmSaoPaulo, type DetalheMes } from '@appfinanceiro/core';
import { Hono } from 'hono';
import { z } from 'zod';
import { mes } from '../comandos/cadastro';
import { conferirAlcanceDoMes, mesesDoPeriodo } from '../consultas/meses';
import type { Banco } from '../db/abrir';
import { erroDeValidacao } from '../erros';
import { carregarDadosSobra } from '../sobra/carregar';
import { lerConsulta } from './corpo';

/**
 * O core só recebe os desejos planejados, então a linha do desejo comprado vem como "Desejo comprado": o nome
 * dele sai daqui, do cadastro (mesmo excluído, o gasto continua sendo dele).
 */
function comNomeDosDesejos(db: Banco, detalhe: DetalheMes): DetalheMes {
  const comprados = detalhe.linhas.filter((l) => l.tipo === 'desejo' && l.estado === 'real');
  if (comprados.length === 0) return detalhe;
  const nomes = new Map(
    (
      db.$client
        .prepare('SELECT id, descricao FROM desejo WHERE id IN (SELECT value FROM json_each(?))')
        .all(JSON.stringify(comprados.map((l) => l.ligado_a))) as { id: number; descricao: string }[]
    ).map((d) => [d.id, d.descricao]),
  );
  return {
    ...detalhe,
    linhas: detalhe.linhas.map((l) =>
      comprados.includes(l) ? { ...l, descricao: nomes.get(l.ligado_a ?? 0) ?? l.descricao } : l,
    ),
  };
}

export function rotasMeses(db: Banco, relogio: () => Date): Hono {
  const rotas = new Hono();

  rotas.get('/', (c) => {
    const consulta = lerConsulta(c, z.object({ de: mes.optional(), ate: mes.optional() }));
    return c.json(mesesDoPeriodo(db, hojeEmSaoPaulo(relogio()), consulta));
  });

  rotas.get('/:mes', (c) => {
    const lido = z.object({ mes }).safeParse({ mes: c.req.param('mes') });
    if (!lido.success) throw erroDeValidacao(lido.error);
    const pedido = lido.data.mes;
    const hoje = hojeEmSaoPaulo(relogio());
    conferirAlcanceDoMes('mes', pedido, hoje);
    return c.json(comNomeDosDesejos(db, detalharMes(carregarDadosSobra(db, hoje), pedido)));
  });

  return rotas;
}
