// RF63: a média do dia a dia dos últimos meses fechados que o app acompanhou inteiros. O gasto de cada mês é o da conta
// da sobra (RN04), que já deixa de fora conta fixa, parcela, dívida, desejo e transferência.
import { calcularMeses, mediaDoDiaADia, mesDe, somarMeses, type Data } from '@appfinanceiro/core';
import type { Banco } from '../db/abrir';
import { carregarDadosSobra } from './carregar';

export function mediaAcompanhada(db: Banco, hoje: Data): ReturnType<typeof mediaDoDiaADia> {
  // Desde o primeiro gasto que a pessoa anotou ou o banco trouxe.
  const desde = db.$client
    .prepare("SELECT min(data) FROM lancamento WHERE sentido = 'sai' AND estado = 'interpretado'")
    .pluck()
    .get() as Data | null;
  if (desde === null || mesDe(desde) >= mesDe(hoje)) return null;
  const atual = mesDe(hoje);
  const gastos = new Map(
    calcularMeses(carregarDadosSobra(db, hoje), somarMeses(atual, -3), somarMeses(atual, -1)).map((m) => [
      m.mes,
      m.dia_a_dia_centavos,
    ]),
  );
  return mediaDoDiaADia((m) => gastos.get(m) ?? 0, desde, hoje);
}
