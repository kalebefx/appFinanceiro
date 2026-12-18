// Os meses (docs/api.md, bloco 3): o "Seu ano" e o mês em detalhe. Só leitura: carrega os dados e
// chama o packages/core, que faz toda a conta (RN02–RN05, RN13, RN14). Nada aqui calcula sobra.
import {
  calcularMeses,
  detalharMes,
  hojeEmSaoPaulo,
  mesDe,
  somarMeses,
  type DetalheMes,
} from '@appfinanceiro/core';
import { Hono } from 'hono';
import { z } from 'zod';
import { foraDoAlcance, mes } from '../comandos/cadastro';
import type { Banco } from '../db/abrir';
import { ErroApi, erroDeValidacao } from '../erros';
import { carregarDadosSobra } from '../sobra/carregar';
import { lerConsulta } from './corpo';

// Um pedido mostra até 3 anos; e só meses a até 10 anos de hoje, para a conta (que anda mês a mês
// desde hoje, pela RN14) não virar milhares de meses num pedido só.
const MAXIMO_DE_MESES = 36;

function numeroDoMes(m: string): number {
  return Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1;
}

function invalido(campo: string, mensagem: string): ErroApi {
  return new ErroApi('VALIDACAO', 'Algum dado não está certo. Confira os campos.', { [campo]: mensagem });
}

function conferirAlcance(campo: string, m: string, mesDeHoje: string): void {
  if (foraDoAlcance(m, `${mesDeHoje}-01`)) {
    throw invalido(campo, 'escolha um mês até 10 anos antes ou depois de hoje');
  }
}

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
    const hoje = hojeEmSaoPaulo(relogio());
    const de = consulta.de ?? mesDe(hoje);
    const ate = consulta.ate ?? somarMeses(de, 11);
    if (ate < de) throw invalido('ate', 'o fim não pode vir antes do começo');
    if (numeroDoMes(ate) - numeroDoMes(de) + 1 > MAXIMO_DE_MESES) {
      throw invalido('ate', `peça até ${MAXIMO_DE_MESES} meses de uma vez`);
    }
    conferirAlcance('de', de, mesDe(hoje));
    conferirAlcance('ate', ate, mesDe(hoje));
    return c.json(calcularMeses(carregarDadosSobra(db, hoje), de, ate));
  });

  rotas.get('/:mes', (c) => {
    const lido = z.object({ mes }).safeParse({ mes: c.req.param('mes') });
    if (!lido.success) throw erroDeValidacao(lido.error);
    const pedido = lido.data.mes;
    const hoje = hojeEmSaoPaulo(relogio());
    conferirAlcance('mes', pedido, mesDe(hoje));
    return c.json(comNomeDosDesejos(db, detalharMes(carregarDadosSobra(db, hoje), pedido)));
  });

  return rotas;
}
