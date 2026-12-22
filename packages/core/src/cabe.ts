// O "cabe?" (RN13, RN14, RN15): não é conta nova. É a mesma sobra do mês, calculada com e sem a compra,
// que entra como um desejo a mais. Reavaliar um desejo que já existe é tirar ele de `dados.desejos` antes.
import type { Centavos } from './dinheiro';
import { type Mes, listaMeses, mesDe, somarMeses } from './datas';
import { calcularMeses } from './sobra/calcular';
import { desejosDoMes } from './sobra/parcelas';
import type { DadosSobra, ResumoMes, Situacao } from './sobra/tipos';

export type RespostaCabe = 'cabe' | 'apertado' | 'nao_cabe';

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
  /** O primeiro mês de início, do `mes` pedido até 11 meses depois de hoje, em que nada dá "não cabe". */
  primeiro_mes_que_cabe: Mes | null;
  meses: { mes: Mes; livre_antes_centavos: Centavos; livre_depois_centavos: Centavos; situacao: Situacao }[];
}

const RESPOSTA: Record<Situacao, RespostaCabe> = { cabe: 'cabe', apertado: 'apertado', negativo: 'nao_cabe' };
const PESO: Record<RespostaCabe, number> = { cabe: 0, apertado: 1, nao_cabe: 2 };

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
  return { resposta, mes_que_aperta: mesQueAperta, meses };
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
  const resultado = avaliar(dados, antes, compra);
  // RN15: quando não cabe, o primeiro mês de início em que todas as parcelas cabem, mesmo apertado.
  const primeiro =
    resultado.resposta !== 'nao_cabe'
      ? compra.mes
      : (listaMeses(compra.mes, horizonte).find(
          (mes) => avaliar(dados, antes, { ...compra, mes }).resposta !== 'nao_cabe',
        ) ?? null);
  return { ...resultado, primeiro_mes_que_cabe: primeiro };
}

// RF24: a resposta de começar a compra em cada um dos 12 meses, do mês de hoje em diante.
export function ondeCabe(
  dados: DadosSobra,
  compra: Omit<CompraPensada, 'mes'>,
): { mes: Mes; resposta: RespostaCabe; mes_que_aperta: Mes | null }[] {
  const horizonte = somarMeses(mesDe(dados.hoje), 11);
  const antes = sobraSemCompra(dados, compra, horizonte);
  return listaMeses(mesDe(dados.hoje), horizonte).map((mes) => {
    const { resposta, mes_que_aperta } = avaliar(dados, antes, { ...compra, mes });
    return { mes, resposta, mes_que_aperta };
  });
}

export interface SituacaoDoDesejo {
  id: number;
  resposta: RespostaCabe;
  /** O primeiro mês com a pior resposta; `null` quando cabe. */
  mes_que_aperta: Mes | null;
}

/**
 * Se cada desejo planejado cabe no mês dele, com os outros desejos na conta: a mesma resposta do `cabe` sem o
 * próprio desejo. A sobra é calculada uma vez só. O livre sem um desejo sai dela, devolvendo a parcela de cada mês
 * e refazendo o negativo que passa adiante (RN14), porque o desejo só entra na conta por esses dois lugares.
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

  return planejados.map(({ id }) => {
    let resposta: RespostaCabe = 'cabe';
    let mesQueAperta: Mes | null = null;
    let buracoSem = 0;
    for (const m of meses) {
      const livreSem = m.livre_centavos - m.buraco_anterior_centavos + (m.parcelas.get(id) ?? 0) + buracoSem;
      buracoSem = Math.min(livreSem, 0);
      // Como no `avaliar`: só pesa o mês que o desejo mexeu.
      if (livreSem === m.livre_centavos) continue;
      const r = RESPOSTA[m.situacao];
      if (PESO[r] > PESO[resposta]) {
        resposta = r;
        mesQueAperta = m.mes;
      }
    }
    return { id, resposta, mes_que_aperta: mesQueAperta };
  });
}
