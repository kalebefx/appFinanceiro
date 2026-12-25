// Seu começo (RF64): as sugestões saem do histórico do banco pelas contas do packages/core; a pessoa confirma cada
// uma, e só o que ela confirmou vira cadastro, tudo num comando com um Desfazer só.
import { mediaDoDiaADia, mesDe, repetidos, type Data } from '@appfinanceiro/core';
import { z } from 'zod';
import type { Historico } from '../banco/historico';
import { contaFixaDo, ehParcelaCadastrada, fixaCadastrada } from '../banco/esteira/fixa-nova';
import type { Banco } from '../db/abrir';
import { ErroApi } from '../erros';
import { saldoNoComecoDoMes } from '../sobra/guardado';
import { comandoMudarAjustes, lerAjustes } from './ajustes';
import {
  centavos,
  centavosOuZero,
  comandoCriar,
  dia,
  MAXIMO_CENTAVOS,
  simNao,
  soDigitos,
  texto,
  umDe,
  type Momento,
} from './cadastro';
import { cadastroContasFixas } from './contas-fixas';
import { TIPOS_CONTA_FIXA } from '../db/schema';
import { cadastroEntradas } from './entradas';
import type { Comando } from './executar';
import { comandoDefinirGuardadoInicial } from './guardado';
import { ligarSoltoDoMes } from './ligar-soltos';

const quemPaga = { documento: soDigitos.nullable(), nome_extrato: texto.nullable() };

const salario = z.object({
  nome: texto,
  valor_centavos: centavos,
  dia_inicio: dia,
  dia_fim: dia,
  ...quemPaga,
});
const contaFixa = z.object({
  nome: texto,
  tipo: umDe(TIPOS_CONTA_FIXA),
  valor_centavos: centavos,
  valor_varia: simNao,
  dia_vencimento: dia,
  ...quemPaga,
});

export interface Sugestoes {
  /** De quantos meses inteiros saiu a média do dia a dia. */
  dia_a_dia_meses: number;
  dia_a_dia_centavos: number | null;
  salario: z.infer<typeof salario> | null;
  contas_fixas: z.infer<typeof contaFixa>[];
  guardado_inicial_centavos: number | null;
}

/** O que já está cadastrado não é sugerido: confirmar de novo contaria em dobro. */
export function sugestoesDoComeco(db: Banco, historico: Historico, hoje: Data): Sugestoes {
  const saidas = repetidos(historico.saidas, hoje);
  const temSalario = db.$client
    .prepare("SELECT 1 FROM entrada WHERE tipo = 'salario' AND excluido_em IS NULL LIMIT 1")
    .get();
  const maior = temSalario
    ? undefined
    : repetidos(historico.entradas, hoje).sort((a, b) => b.valor_centavos - a.valor_centavos)[0];
  const diaDoUltimo = maior && Number(maior.ultimo.data.slice(8, 10));

  // O que se repete é conta fixa, sugerida ou já cadastrada: não entra na média do dia a dia.
  const queSeRepetem = new Set(saidas.map((r) => r.ultimo.chave));
  const gastos = new Map<string, number>();
  for (const s of historico.saidas) {
    if (queSeRepetem.has(s.chave)) continue;
    gastos.set(mesDe(s.data), (gastos.get(mesDe(s.data)) ?? 0) + s.valor_centavos);
  }
  const media =
    historico.desde === null ? null : mediaDoDiaADia((m) => gastos.get(m) ?? 0, historico.desde, hoje);
  const temDiaADia = lerAjustes(db, mesDe(hoje)).dia_a_dia_centavos !== null;
  const temGuardado = db.$client.prepare('SELECT 1 FROM guardado_inicial').get() !== undefined;

  return {
    salario:
      maior && diaDoUltimo
        ? {
            nome: maior.ultimo.nome,
            valor_centavos: maior.valor_centavos,
            dia_inicio: Math.min(maior.dia, diaDoUltimo),
            dia_fim: Math.max(maior.dia, diaDoUltimo),
            documento: maior.ultimo.documento,
            nome_extrato: maior.ultimo.nome_extrato,
          }
        : null,
    dia_a_dia_centavos: temDiaADia ? null : media?.valor_centavos || null,
    dia_a_dia_meses: media?.meses ?? 0,
    contas_fixas: saidas
      .filter((r) => !fixaCadastrada(db, r) && !ehParcelaCadastrada(db, r.valor_centavos))
      .map(contaFixaDo)
      .sort((a, b) => a.dia_vencimento - b.dia_vencimento),
    guardado_inicial_centavos: temGuardado ? null : saldoNoComecoDoMes(db, hoje),
  };
}

const corpo = z.object({
  itens: z
    .array(
      z.discriminatedUnion('item', [
        salario.extend({ item: z.literal('salario') }),
        contaFixa.extend({ item: z.literal('conta_fixa') }),
        z.object({ item: z.literal('dia_a_dia'), valor_centavos: centavosOuZero }),
        z.object({
          item: z.literal('guardado'),
          valor_centavos: z
            .number({ error: 'informe o valor em centavos' })
            .int('informe o valor em centavos, sem fração')
            .min(-MAXIMO_CENTAVOS, 'o valor é grande demais')
            .max(MAXIMO_CENTAVOS, 'o valor é grande demais'),
        }),
      ]),
      { error: 'escolha ao menos um item' },
    )
    .min(1, 'escolha ao menos um item')
    .max(100, 'escolha até 100 itens'),
});

/** O item sem o nome do tipo, que é só do pedido. */
function semItem<T extends { item: string }>(i: T): Omit<T, 'item'> {
  const campos: Omit<T, 'item'> & { item?: string } = { ...i };
  delete campos.item;
  return campos;
}

function conferirSeEhNovo(
  tx: Banco,
  tabela: 'entrada' | 'conta_fixa',
  i: { nome: string; documento: string | null; nome_extrato: string | null },
): void {
  const ja = tx.$client
    .prepare(
      `SELECT 1 FROM ${tabela} WHERE excluido_em IS NULL AND (documento = ? OR nome_extrato = ?) LIMIT 1`,
    )
    .get(i.documento, i.nome_extrato);
  if (ja) throw new ErroApi('CONFLITO', `${i.nome} já está cadastrado. Abra as sugestões de novo.`);
}

export function comandoConfirmarComeco(
  momento: Momento,
): Comando<z.infer<typeof corpo>, { confirmados: number }> {
  return {
    nome: 'confirmar_comeco',
    esquema: corpo,
    executar(reg, { itens }, tx) {
      for (const i of itens) {
        if (i.item === 'dia_a_dia') {
          comandoMudarAjustes(momento.mes).executar(reg, { dia_a_dia_centavos: i.valor_centavos }, tx);
        } else if (i.item === 'guardado') {
          comandoDefinirGuardadoInicial(momento.hoje).executar(
            reg,
            { valor_centavos: i.valor_centavos, mes_inicio: momento.mes },
            tx,
          );
        } else if (i.item === 'salario') {
          const campos = semItem(i);
          conferirSeEhNovo(tx, 'entrada', i);
          const { resultado } = comandoCriar(cadastroEntradas, momento).executar(
            reg,
            cadastroEntradas.esquemaCriar.parse({
              ...campos,
              tipo: 'salario',
              certeza: 'certa',
              recorrente: 1,
            }),
            tx,
          );
          ligarSoltoDoMes(reg, tx, 'entrada', resultado['id'] as number, momento.hoje);
        } else {
          const campos = semItem(i);
          conferirSeEhNovo(tx, 'conta_fixa', i);
          const { resultado } = comandoCriar(cadastroContasFixas, momento).executar(reg, campos, tx);
          ligarSoltoDoMes(reg, tx, 'conta_fixa', resultado['id'] as number, momento.hoje);
        }
      }
      return {
        descricao: `Confirmou ${itens.length} ${itens.length === 1 ? 'item' : 'itens'} do Seu começo`,
        resultado: { confirmados: itens.length },
      };
    },
  };
}
