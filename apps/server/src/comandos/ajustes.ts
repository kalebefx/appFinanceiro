// Dia a dia e folga (RF63 à mão, RN04, RN13). Uma linha a cada mudança: a nova vale do mês de hoje
// em diante, e os meses passados continuam com o valor que valia neles (modelo de dados, bloco 4, item 3).
import { z } from 'zod';
import type { Banco } from '../db/abrir';
import { ErroApi } from '../erros';
import { centavosOuZero } from './cadastro';
import type { Comando } from './executar';

// Os padrões da tabela `ajuste_sobra` (5% e R$ 50), enquanto nada foi definido.
const FOLGA_PCT_PADRAO = 500;
const FOLGA_MINIMA_PADRAO = 5000;

export interface Ajustes {
  desde_mes: string | null;
  dia_a_dia_centavos: number | null;
  folga_pct_centesimos: number;
  folga_minima_centavos: number;
  /** A sugestão pela média do banco (RF63) chega na S02, com o banco ligado. */
  sugestao_dia_a_dia_centavos: number | null;
}

interface LinhaAjuste {
  id: number;
  desde_mes: string;
  dia_a_dia_centavos: number;
  folga_pct_centesimos: number;
  folga_minima_centavos: number;
}

function vigente(tx: Banco, mes: string): LinhaAjuste | undefined {
  return tx.$client
    .prepare('SELECT * FROM ajuste_sobra WHERE desde_mes <= ? ORDER BY desde_mes DESC LIMIT 1')
    .get(mes) as LinhaAjuste | undefined;
}

/** Os ajustes que valem no mês: a linha com o maior `desde_mes` até ele. */
export function lerAjustes(tx: Banco, mes: string): Ajustes {
  const linha = vigente(tx, mes);
  return {
    desde_mes: linha?.desde_mes ?? null,
    dia_a_dia_centavos: linha?.dia_a_dia_centavos ?? null,
    folga_pct_centesimos: linha?.folga_pct_centesimos ?? FOLGA_PCT_PADRAO,
    folga_minima_centavos: linha?.folga_minima_centavos ?? FOLGA_MINIMA_PADRAO,
    sugestao_dia_a_dia_centavos: null,
  };
}

// Folga em centésimos de ponto percentual: 5% = 500.
const porcentagem = z
  .number({ error: 'informe a folga em centésimos (5% = 500)' })
  .int('informe a folga em centésimos (5% = 500)')
  .nonnegative('não pode ser negativa')
  .max(10000, 'use no máximo 100% (10000)');

const mudanca = z.object({
  dia_a_dia_centavos: centavosOuZero.optional(),
  folga_pct_centesimos: porcentagem.optional(),
  folga_minima_centavos: centavosOuZero.optional(),
});

export type MudancaAjustes = z.infer<typeof mudanca>;

export function comandoMudarAjustes(mes: string): Comando<MudancaAjustes, Ajustes> {
  return {
    nome: 'mudar_ajustes',
    esquema: mudanca,
    executar(reg, m, tx) {
      if (
        m.dia_a_dia_centavos === undefined &&
        m.folga_pct_centesimos === undefined &&
        m.folga_minima_centavos === undefined
      ) {
        throw new ErroApi('VALIDACAO', 'Nada para mudar. Mande ao menos um campo.');
      }
      const atual = vigente(tx, mes);
      const diaADia = m.dia_a_dia_centavos ?? atual?.dia_a_dia_centavos;
      if (diaADia === undefined) {
        throw new ErroApi('VALIDACAO', 'Informe primeiro o valor do dia a dia.', {
          dia_a_dia_centavos: 'informe o valor do dia a dia',
        });
      }
      const linha = {
        dia_a_dia_centavos: diaADia,
        folga_pct_centesimos: m.folga_pct_centesimos ?? atual?.folga_pct_centesimos ?? FOLGA_PCT_PADRAO,
        folga_minima_centavos: m.folga_minima_centavos ?? atual?.folga_minima_centavos ?? FOLGA_MINIMA_PADRAO,
      };
      // Já mudou neste mês: atualiza a linha do mês, sem criar outra (desde_mes é único).
      if (atual?.desde_mes === mes) reg.atualizar('ajuste_sobra', atual.id, linha);
      else reg.inserir('ajuste_sobra', { desde_mes: mes, ...linha });

      return { descricao: `Mudou o dia a dia e a folga desde ${mes}`, resultado: lerAjustes(tx, mes) };
    },
  };
}
