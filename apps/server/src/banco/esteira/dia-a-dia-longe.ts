// RF63: uma vez por mês, a revisão avisa se o valor reservado para o dia a dia está longe do gasto de verdade. "Longe"
// é mais de 20% e mais de R$ 50 de diferença da média. Só informa: quem muda é a pessoa, em Ajustes.
import { formatarReais, mesDe, type Data } from '@appfinanceiro/core';
import type { Banco } from '../../db/abrir';
import { lerAjustes } from '../../comandos/ajustes';
import { mediaAcompanhada } from '../../sobra/dia-a-dia';
import { perguntarUmaVez } from './pergunta';

const LONGE_EM_PARTES = 5;
const LONGE_CENTAVOS = 5000;

export function avisarDiaADiaLonge(db: Banco, hoje: Data, execucaoId: number): void {
  const reservado = lerAjustes(db, mesDe(hoje)).dia_a_dia_centavos;
  const media = mediaAcompanhada(db, hoje);
  if (reservado === null || media === null) return;
  const diferenca = Math.abs(media.valor_centavos - reservado);
  if (diferenca <= LONGE_CENTAVOS || diferenca * LONGE_EM_PARTES <= reservado) return;
  const periodo = media.meses === 1 ? 'No último mês' : `Nos últimos ${media.meses} meses`;
  perguntarUmaVez(
    db,
    {
      tipo: 'aviso',
      texto: `${periodo}, o dia a dia ficou em ${formatarReais(media.valor_centavos)} por mês, e o reservado é ${formatarReais(reservado)}. Dá para mudar em Ajustes.`,
      opcoes: ['Ok'],
      chave: `dia_a_dia_longe:${mesDe(hoje)}`,
    },
    execucaoId,
  );
}
