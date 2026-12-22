// Horário da notificação e tema (docs/api.md, bloco 8; RF66). A `configuracao` ainda tem as colunas da senha antiga:
// o comando muda só estas duas colunas, e o registro de operações só guarda elas (`executar.ts`).
import { z } from 'zod';
import type { Banco } from '../db/abrir';
import { TEMAS } from '../db/schema';
import { umDe } from './cadastro';
import type { Comando } from './executar';

export interface Configuracao {
  horario_notificacao: string;
  tema: (typeof TEMAS)[number];
}

const esquema = z
  .object({
    horario_notificacao: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'use um horário como 08:00')
      .optional(),
    tema: umDe(TEMAS).optional(),
  })
  .strict()
  .refine((c) => c.horario_notificacao !== undefined || c.tema !== undefined, 'mande o horário ou o tema');

export function lerConfiguracao(tx: Banco): Configuracao {
  return tx.$client
    .prepare('SELECT horario_notificacao, tema FROM configuracao WHERE id = 1')
    .get() as Configuracao;
}

export const comandoMudarConfiguracao: Comando<z.infer<typeof esquema>, Configuracao> = {
  nome: 'mudar_configuracao',
  esquema,
  executar(reg, mudanca, tx) {
    reg.atualizar('configuracao', 1, mudanca);
    const depois = lerConfiguracao(tx);
    return { descricao: 'Mudou o horário da notificação ou o tema', resultado: depois };
  },
};
