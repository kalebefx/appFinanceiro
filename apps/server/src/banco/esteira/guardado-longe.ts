// RN17: quando o Guardado se afasta mais de R$ 100 do saldo real das contas, a revisão avisa uma vez. Pode faltar
// lançamento, ou o valor inicial estava errado. Mudar o valor inicial em Ajustes libera um aviso novo.
import { formatarReais, type Data } from '@appfinanceiro/core';
import type { Banco } from '../../db/abrir';
import { lerGuardado } from '../../sobra/guardado';
import { perguntarUmaVez } from './pergunta';

const LONGE_CENTAVOS = 10000;

export function avisarGuardadoLonge(db: Banco, hoje: Data, execucaoId: number): void {
  const g = lerGuardado(db, hoje);
  if (g.diferenca_saldo_centavos === null || Math.abs(g.diferenca_saldo_centavos) <= LONGE_CENTAVOS) return;
  const { diferenca_saldo_centavos: diferenca } = g;
  perguntarUmaVez(
    db,
    {
      tipo: 'aviso',
      texto: `O banco mostra ${formatarReais(Math.abs(diferenca))} a ${
        diferenca > 0 ? 'mais' : 'menos'
      } que o Guardado do app. Dá para acertar o valor em Ajustes.`,
      opcoes: ['Ok'],
      chave: `guardado_longe:${g.mes_inicio}:${g.inicial_centavos}`,
    },
    execucaoId,
  );
}
