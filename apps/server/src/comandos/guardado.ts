// O Guardado (RF47, RF64, RN16–RN18; docs/api.md, bloco 3): o valor inicial e as reservas são gravados; quanto há
// guardado sai sempre do packages/core, na hora.
import {
  formatarReais,
  guardado,
  mesDe,
  type Data,
  type Mes,
  type ReservaNecessaria,
} from '@appfinanceiro/core';
import { z } from 'zod';
import type { Banco } from '../db/abrir';
import { ErroApi } from '../erros';
import { reservasParaODesejo } from '../sobra/cabe';
import { lerGuardado, type GuardadoApi } from '../sobra/guardado';
import { carregarDadosSobra } from '../sobra/carregar';
import {
  centavos,
  conferirAlcance,
  foraDoAlcance,
  itemAtivo,
  MAXIMO_CENTAVOS,
  mes,
  mesEscrito,
} from './cadastro';
import { INVALIDO } from './dividas';
import type { Comando, Registro } from './executar';
import { idDe } from './lancamentos';

const corpoInicial = z.object({
  // Pode ser negativo: a conta no cheque especial (RN17).
  valor_centavos: z
    .number({ error: 'informe o valor em centavos' })
    .int('informe o valor em centavos, sem fração')
    .min(-MAXIMO_CENTAVOS, 'o valor é grande demais')
    .max(MAXIMO_CENTAVOS, 'o valor é grande demais'),
  mes_inicio: mes,
});

export function comandoDefinirGuardadoInicial(
  hoje: Data,
): Comando<z.infer<typeof corpoInicial>, GuardadoApi> {
  return {
    nome: 'definir_guardado_inicial',
    esquema: corpoInicial,
    executar(reg, linha, tx) {
      conferirAlcance('mes_inicio', linha.mes_inicio, hoje);
      if (linha.mes_inicio > mesDe(hoje)) {
        throw new ErroApi('VALIDACAO', INVALIDO, { mes_inicio: 'use o mês de hoje ou um que já passou' });
      }
      const existe = tx.$client.prepare('SELECT 1 FROM guardado_inicial WHERE id = 1').get() !== undefined;
      if (existe) reg.atualizar('guardado_inicial', 1, linha);
      else reg.inserir('guardado_inicial', { id: 1, ...linha });
      return {
        descricao: `Definiu o Guardado em ${formatarReais(linha.valor_centavos)} no começo de ${mesEscrito(linha.mes_inicio)}`,
        resultado: lerGuardado(tx, hoje),
      };
    },
  };
}

/** Reserva sem passar do que há: o que falta vira `CONFLITO`, nunca um Guardado negativo calado (RN16, RN18). */
function reservar(
  reg: Registro,
  tx: Banco,
  reservas: readonly ReservaNecessaria[],
  desejoId: number | null,
  hoje: Data,
): number[] {
  const total = reservas.reduce((soma, r) => soma + r.valor_centavos, 0);
  const atual = guardado(carregarDadosSobra(tx, hoje));
  if (!atual) throw new ErroApi('CONFLITO', 'Diga primeiro quanto você tem guardado, em Ajustes.');
  if (total > atual.valor_centavos) {
    throw new ErroApi('CONFLITO', `O Guardado não cobre: há ${formatarReais(atual.valor_centavos)}.`);
  }
  return reservas.map((r) => reg.inserir('reserva_guardado', { ...r, desejo_id: desejoId }));
}

/**
 * A pessoa confirmou "usar R$ 200 do Guardado" junto com o desejo: reserva em cada mês o que falta. O valor é
 * calculado de novo aqui; se já não é o que ela viu, nada é gravado.
 */
export function reservarParaODesejo(
  reg: Registro,
  tx: Banco,
  desejoId: number,
  confirmado: number,
  hoje: Data,
): void {
  const necessarias = reservasParaODesejo(tx, desejoId, hoje);
  const total = necessarias.reduce((soma, r) => soma + r.valor_centavos, 0);
  if (total !== confirmado) {
    throw new ErroApi('CONFLITO', 'A conta mudou desde essa resposta. Pergunte "cabe?" de novo.');
  }
  reservar(reg, tx, necessarias, desejoId, hoje);
}

/** O desejo que mudou de mês ou de valor, saiu ou foi desistido solta o que estava reservado para ele. */
export function soltarReservasDoDesejo(reg: Registro, tx: Banco, desejoId: number): void {
  const ids = tx.$client
    .prepare('SELECT id FROM reserva_guardado WHERE desejo_id = ? ORDER BY id')
    .pluck()
    .all(desejoId) as number[];
  for (const id of ids) reg.apagar('reserva_guardado', id);
}

const corpoReserva = z.object({ mes, valor_centavos: centavos, desejo_id: idDe('o desejo').optional() });

export interface Reserva {
  id: number;
  mes: Mes;
  valor_centavos: number;
  desejo_id: number | null;
}

export function comandoReservar(hoje: Data): Comando<z.infer<typeof corpoReserva>, Reserva> {
  return {
    nome: 'reservar_guardado',
    esquema: corpoReserva,
    executar(reg, { desejo_id, ...reserva }, tx) {
      if (reserva.mes < mesDe(hoje)) {
        throw new ErroApi('VALIDACAO', INVALIDO, { mes: 'escolha o mês de hoje em diante' });
      }
      if (foraDoAlcance(reserva.mes, hoje)) {
        throw new ErroApi('VALIDACAO', INVALIDO, { mes: 'use um mês até 10 anos depois de hoje' });
      }
      if (desejo_id !== undefined && itemAtivo(tx, 'desejo', desejo_id)['situacao'] !== 'planejado') {
        throw new ErroApi('CONFLITO', 'Esse desejo não está mais planejado.');
      }
      const [id] = reservar(reg, tx, [reserva], desejo_id ?? null, hoje);
      return {
        descricao: `Usou ${formatarReais(reserva.valor_centavos)} do Guardado em ${mesEscrito(reserva.mes)}`,
        resultado: { id: id as number, ...reserva, desejo_id: desejo_id ?? null },
      };
    },
  };
}

export function comandoTirarReserva(id: number): Comando<Record<string, never>, null> {
  return {
    nome: 'tirar_reserva',
    alvo: id,
    esquema: z.object({}),
    executar(reg, _entrada, tx) {
      const reserva = tx.$client.prepare('SELECT * FROM reserva_guardado WHERE id = ?').get(id) as
        Reserva | undefined;
      if (!reserva) throw new ErroApi('NAO_ENCONTRADO', 'Não achei essa reserva. Ela pode já ter saído.');
      reg.apagar('reserva_guardado', id);
      return {
        descricao: `Devolveu ${formatarReais(reserva.valor_centavos)} ao Guardado`,
        resultado: null,
      };
    },
  };
}
