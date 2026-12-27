// O Guardado (RN17, RN18): valor inicial + o resultado real dos meses fechados − o que está reservado nos meses
// abertos. Sai da mesma sobra e nunca é gravado: um gasto que chega atrasado num mês fechado já muda o número.
import { type Mes, mesDe, somarMeses } from './datas';
import type { Centavos } from './dinheiro';
import { calcularMeses } from './sobra/calcular';
import type { DadosSobra } from './sobra/tipos';

export interface Guardado {
  /** O que dá para usar agora; negativo no cheque especial. */
  valor_centavos: Centavos;
  inicial_centavos: Centavos;
  mes_inicio: Mes;
  /** A soma do resultado real de cada mês fechado, do `mes_inicio` ao mês passado. */
  meses_fechados_centavos: Centavos;
  /** O reservado do mês de hoje em diante. A reserva de um mês fechado já não conta (RN18). */
  reservado_centavos: Centavos;
}

/** `null` enquanto a pessoa não disse quanto tinha guardado no começo. */
export function guardado(dados: DadosSobra): Guardado | null {
  const { guardado_inicial: inicial } = dados;
  if (!inicial) return null;
  const mesDeHoje = mesDe(dados.hoje);
  const fechados =
    inicial.mes_inicio < mesDeHoje
      ? calcularMeses(dados, inicial.mes_inicio, somarMeses(mesDeHoje, -1)).reduce(
          (soma, m) => soma + m.livre_centavos,
          0,
        )
      : 0;
  const reservado = dados.reservas
    .filter((r) => r.mes >= mesDeHoje)
    .reduce((soma, r) => soma + r.valor_centavos, 0);
  const valor = inicial.valor_centavos + fechados - reservado;
  if (!Number.isSafeInteger(valor)) {
    throw new Error('A conta do Guardado passou do maior valor que dá para somar sem erro.');
  }
  return {
    valor_centavos: valor,
    inicial_centavos: inicial.valor_centavos,
    mes_inicio: inicial.mes_inicio,
    meses_fechados_centavos: fechados,
    reservado_centavos: reservado,
  };
}

/** O que dá para usar num "cabe?": nada, sem Guardado ou com ele negativo (RN16). */
export function guardadoDisponivel(dados: DadosSobra): Centavos {
  return Math.max(guardado(dados)?.valor_centavos ?? 0, 0);
}
