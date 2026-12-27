// O "cabe?" (RN13, RN14, RN15): não é conta nova. É a mesma sobra do mês, calculada com e sem a compra,
// que entra como um desejo a mais. Reavaliar um desejo que já existe é tirar ele de `dados.desejos` antes.
import type { Centavos } from './dinheiro';
import { type Mes, listaMeses, mesDe, somarMeses } from './datas';
import { guardadoDisponivel } from './guardado';
import { calcularMeses } from './sobra/calcular';
import { desejosDoMes } from './sobra/parcelas';
import type { DadosSobra, ResumoMes, Situacao } from './sobra/tipos';

export type RespostaCabe = 'cabe' | 'apertado' | 'cabe_com_guardado' | 'nao_cabe';

/** O que falta para o livre do mês chegar a zero (RN16). */
export interface ReservaNecessaria {
  mes: Mes;
  valor_centavos: Centavos;
}

export interface CompraPensada {
  numero_parcelas: number;
  valor_parcela_centavos: Centavos;
  primeira_parcela_centavos: Centavos;
  // O mês da compra; no parcelado, o da 1ª parcela.
  mes: Mes;
}

export interface ResultadoCabe {
  resposta: RespostaCabe;
  /** O primeiro mês com a pior resposta; `null` quando cabe. */
  mes_que_aperta: Mes | null;
  /** O primeiro mês de início, do `mes` pedido até 11 meses depois de hoje, em que cabe sem usar o Guardado. */
  primeiro_mes_que_cabe: Mes | null;
  /** Só no `cabe_com_guardado`: quanto reservar em cada mês. Nada é reservado sem a pessoa confirmar (RN16). */
  reservas_necessarias: ReservaNecessaria[];
  /** Só no `nao_cabe` que o Guardado resolve: o mês anterior, já negativo sem a compra, a cobrir primeiro (RN16). */
  cobrir_antes: Mes | null;
  meses: { mes: Mes; livre_antes_centavos: Centavos; livre_depois_centavos: Centavos; situacao: Situacao }[];
}

const RESPOSTA: Record<Situacao, RespostaCabe> = { cabe: 'cabe', apertado: 'apertado', negativo: 'nao_cabe' };
const PESO: Record<RespostaCabe, number> = { cabe: 0, apertado: 1, cabe_com_guardado: 2, nao_cabe: 3 };

interface Falta {
  reservas: ReservaNecessaria[];
  cobrir_antes: Mes | null;
  /** Tudo o que o Guardado teria de cobrir, com a falta que já vinha de antes. */
  total: Centavos;
}

/** O livre do mês sozinho, sem a falta que chega do anterior (RN14). */
const sozinho = (m: ResumoMes): Centavos => m.livre_centavos - m.buraco_anterior_centavos;

/**
 * RN16: quanto falta em cada mês que a compra deixou pior e abaixo de zero. Coberto um mês, o negativo dele não
 * passa mais adiante (RN14), então o mesmo buraco não é cobrado duas vezes. A falta que chega de um mês negativo sem
 * relação com a compra não é dela: reservada aqui, sairia do Guardado de novo quando aquele mês fechasse (RN18). Por
 * isso ela se cobre antes, no primeiro mês em que começou. `semCompra` é o livre de cada mês sozinho, sem a compra.
 */
function quantoFalta(meses: ResumoMes[], semCompra: Centavos[]): Falta {
  const reservas: ReservaNecessaria[] = [];
  let cobrirAntes: Mes | null = null;
  let total = 0;
  // Os meses negativos seguidos que ninguém cobriu: onde começaram, o que passa adiante e a falta própria de cada um.
  let inicio: Mes | null = null;
  let buraco = 0;
  let deAntes = 0;
  for (const [i, m] of meses.entries()) {
    const proprio = sozinho(m);
    const livre = proprio + buraco;
    const falta = Math.max(-proprio, 0);
    if (livre < 0 && proprio < (semCompra[i] ?? 0)) {
      cobrirAntes ??= inicio;
      total += deAntes + falta;
      if (falta > 0) reservas.push({ mes: m.mes, valor_centavos: falta });
    } else if (livre < 0) {
      inicio ??= m.mes;
      buraco = livre;
      deAntes += falta;
      continue;
    }
    inicio = null;
    buraco = 0;
    deAntes = 0;
  }
  return { reservas, cobrir_antes: cobrirAntes, total };
}

/**
 * "Não cabe" vira "cabe usando o Guardado" quando ele cobre tudo o que falta (RN16). Se parte da falta vem de antes,
 * continua "não cabe", com o mês a cobrir primeiro.
 */
function comGuardado(
  resposta: RespostaCabe,
  falta: Falta,
  disponivel: Centavos,
): Pick<ResultadoCabe, 'resposta' | 'reservas_necessarias' | 'cobrir_antes'> {
  if (resposta !== 'nao_cabe' || falta.total === 0 || falta.total > disponivel) {
    return { resposta, reservas_necessarias: [], cobrir_antes: null };
  }
  return falta.cobrir_antes === null
    ? { resposta: 'cabe_com_guardado', reservas_necessarias: falta.reservas, cobrir_antes: null }
    : { resposta, reservas_necessarias: [], cobrir_antes: falta.cobrir_antes };
}

// O último mês olhado: 11 meses à frente de hoje ou a última parcela, o que vier depois.
function ultimoMes(dados: DadosSobra, compra: CompraPensada): Mes {
  const horizonte = somarMeses(mesDe(dados.hoje), 11);
  const ultimaParcela = somarMeses(compra.mes, compra.numero_parcelas - 1);
  return ultimaParcela > horizonte ? ultimaParcela : horizonte;
}

// `antes` é a sobra sem a compra, do mês de hoje até pelo menos o último mês desta compra.
function avaliar(
  dados: DadosSobra,
  antes: ResumoMes[],
  compra: CompraPensada,
  disponivel: Centavos,
): Omit<ResultadoCabe, 'primeiro_mes_que_cabe'> {
  const mesDeHoje = mesDe(dados.hoje);
  if (compra.mes < mesDeHoje) {
    throw new Error(`O "cabe?" olha do mês de hoje em diante; ${compra.mes} já passou.`);
  }
  // id -1: nenhum desejo nem lançamento gravado tem esse id.
  const comCompra: DadosSobra = {
    ...dados,
    desejos: [
      ...dados.desejos,
      {
        id: -1,
        descricao: 'Compra pensada',
        numero_parcelas: compra.numero_parcelas,
        valor_parcela_centavos: compra.valor_parcela_centavos,
        primeira_parcela_centavos: compra.primeira_parcela_centavos,
        mes: compra.mes,
      },
    ],
  };
  const depois = calcularMeses(comCompra, mesDeHoje, ultimoMes(dados, compra));

  const meses: ResultadoCabe['meses'] = [];
  let resposta: RespostaCabe = 'cabe';
  let mesQueAperta: Mes | null = null;
  for (const [i, d] of depois.entries()) {
    const sem = antes[i];
    if (sem?.mes !== d.mes) throw new Error(`Falta a sobra sem a compra de ${d.mes}.`);
    meses.push({
      mes: d.mes,
      livre_antes_centavos: sem.livre_centavos,
      livre_depois_centavos: d.livre_centavos,
      situacao: d.situacao,
    });
    // Só pesa o mês que a compra mexeu, também pelo negativo que passa adiante (RN14).
    if (d.livre_centavos === sem.livre_centavos) continue;
    const r = RESPOSTA[d.situacao];
    if (PESO[r] > PESO[resposta]) {
      resposta = r;
      mesQueAperta = d.mes;
    }
  }
  const falta = quantoFalta(depois, antes.map(sozinho));
  return { ...comGuardado(resposta, falta, disponivel), mes_que_aperta: mesQueAperta, meses };
}

// A sobra sem a compra, longa o bastante para qualquer início até 11 meses à frente.
function sobraSemCompra(
  dados: DadosSobra,
  compra: Omit<CompraPensada, 'mes'>,
  ultimoInicio: Mes,
): ResumoMes[] {
  return calcularMeses(dados, mesDe(dados.hoje), ultimoMes(dados, { ...compra, mes: ultimoInicio }));
}

export function cabe(dados: DadosSobra, compra: CompraPensada): ResultadoCabe {
  const horizonte = somarMeses(mesDe(dados.hoje), 11);
  const antes = sobraSemCompra(dados, compra, compra.mes > horizonte ? compra.mes : horizonte);
  const resultado = avaliar(dados, antes, compra, guardadoDisponivel(dados));
  // RN15: quando não cabe, o primeiro mês de início em que todas as parcelas cabem, mesmo apertado.
  const primeiro =
    PESO[resultado.resposta] < PESO.cabe_com_guardado
      ? compra.mes
      : (listaMeses(compra.mes, horizonte).find(
          (mes) => avaliar(dados, antes, { ...compra, mes }, 0).resposta !== 'nao_cabe',
        ) ?? null);
  return { ...resultado, primeiro_mes_que_cabe: primeiro };
}

// RF24: a resposta de começar a compra em cada um dos 12 meses, do mês de hoje em diante.
export function ondeCabe(
  dados: DadosSobra,
  compra: Omit<CompraPensada, 'mes'>,
): ({ mes: Mes } & Omit<SituacaoDoDesejo, 'id'>)[] {
  const horizonte = somarMeses(mesDe(dados.hoje), 11);
  const antes = sobraSemCompra(dados, compra, horizonte);
  const disponivel = guardadoDisponivel(dados);
  return listaMeses(mesDe(dados.hoje), horizonte).map((mes) => {
    const { resposta, mes_que_aperta, reservas_necessarias, cobrir_antes } = avaliar(
      dados,
      antes,
      { ...compra, mes },
      disponivel,
    );
    return { mes, resposta, mes_que_aperta, reservas_necessarias, cobrir_antes };
  });
}

export interface SituacaoDoDesejo {
  id: number;
  resposta: RespostaCabe;
  /** O primeiro mês com a pior resposta; `null` quando cabe. */
  mes_que_aperta: Mes | null;
  /** Só no `cabe_com_guardado`: quanto reservar em cada mês (RN16). */
  reservas_necessarias: ReservaNecessaria[];
  /** O mês anterior a cobrir primeiro, como no `cabe` (RN16). */
  cobrir_antes: Mes | null;
}

/**
 * Se cada desejo planejado cabe no mês dele, com os outros desejos na conta: a mesma resposta do `cabe` sem o
 * próprio desejo. A sobra é calculada uma vez só. O livre sem um desejo sai dela, devolvendo a parcela de cada mês
 * e refazendo o negativo que passa adiante (RN14), porque o desejo só entra na conta por esses dois lugares. O que
 * já foi reservado do Guardado para ele sai junto: sem o desejo, a reserva também não existiria.
 * O desejo de um mês que já passou não está na conta, então não vem.
 */
export function situacaoDosDesejos(dados: DadosSobra): SituacaoDoDesejo[] {
  const mesDeHoje = mesDe(dados.hoje);
  const planejados = dados.desejos.filter((d) => d.mes >= mesDeHoje);
  if (planejados.length === 0) return [];

  const ate = planejados
    .map((d) => somarMeses(d.mes, d.numero_parcelas - 1))
    .reduce((a, b) => (a > b ? a : b));
  const meses = calcularMeses(dados, mesDeHoje, ate).map((m) => ({
    ...m,
    parcelas: new Map(desejosDoMes(dados, m.mes).map((x) => [x.desejo.id, x.parcela.valor_centavos])),
  }));

  const disponivel = guardadoDisponivel(dados);
  return planejados.map(({ id }) => {
    const reservado = (mes: Mes) =>
      dados.reservas
        .filter((r) => r.desejo_id === id && r.mes === mes)
        .reduce((soma, r) => soma + r.valor_centavos, 0);
    const semDesejo: Centavos[] = [];
    let resposta: RespostaCabe = 'cabe';
    let mesQueAperta: Mes | null = null;
    let buracoSem = 0;
    for (const m of meses) {
      const sozinhoSem = sozinho(m) + (m.parcelas.get(id) ?? 0) - reservado(m.mes);
      semDesejo.push(sozinhoSem);
      const livreSem = sozinhoSem + buracoSem;
      buracoSem = Math.min(livreSem, 0);
      // Só pesa o mês que o desejo piorou. O que a reserva dele melhorou não é motivo para "não cabe" (RN16, RN18);
      // no mês de uma parcela, ainda diz se ficou apertado.
      const piorou = m.livre_centavos < livreSem;
      if (!piorou && (m.livre_centavos < 0 || !m.parcelas.has(id))) continue;
      const r = RESPOSTA[m.situacao];
      if (PESO[r] > PESO[resposta]) {
        resposta = r;
        mesQueAperta = m.mes;
      }
    }
    return {
      id,
      ...comGuardado(resposta, quantoFalta(meses, semDesejo), disponivel),
      mes_que_aperta: mesQueAperta,
    };
  });
}
