// O "cabe?" no servidor (RF22–RF24, RF29, RN13–RN15; docs/api.md, blocos 3 e 5). Só lê: carrega os dados, tira
// o desejo que está sendo reavaliado e chama o `cabe` (ou o `ondeCabe`) do packages/core, que faz toda a conta.
// A rota e a ferramenta do chat usam as mesmas funções.
import {
  cabe,
  formatarReais,
  mesDaFatura,
  mesDe,
  ondeCabe,
  situacaoDosDesejos,
  type Centavos,
  type DadosSobra,
  type Data,
  type Mes,
  type RespostaCabe,
  type ReservaNecessaria,
  type ResultadoCabe,
} from '@appfinanceiro/core';
import { z } from 'zod';
import { cartaoDe } from '../comandos/cartoes';
import { centavos, foraDoAlcance, itemAtivo, lerItem, mes } from '../comandos/cadastro';
import { INVALIDO, parcelas } from '../comandos/dividas';
import { idDe } from '../comandos/lancamentos';
import type { Linha } from '../comandos/executar';
import type { Banco } from '../db/abrir';
import { ErroApi } from '../erros';
import { carregarDadosSobra } from './carregar';

/** O corpo do POST /cabe, como no docs/api.md, bloco 3. */
export const pedidoCabe = z.object({
  numero_parcelas: parcelas,
  valor_parcela_centavos: centavos,
  primeira_parcela_centavos: centavos.optional(),
  mes: mes.optional(),
  cartao_id: idDe('o cartão').optional(),
  desejo_id: idDe('o desejo').optional(),
});

export type PedidoCabe = z.infer<typeof pedidoCabe>;

/** Com `cabe_com_guardado`, quanto usar dele ao todo (RN16); nas outras respostas, `null`. */
export type RespostaCabeApi = ResultadoCabe & { guardado_necessario_centavos: Centavos | null };

/** A soma do que falta em cada mês; `null` quando não falta nada, ou o Guardado não cobre. */
function totalNecessario(reservas: readonly ReservaNecessaria[]): Centavos | null {
  return reservas.length === 0 ? null : reservas.reduce((soma, r) => soma + r.valor_centavos, 0);
}

function invalido(campo: string, mensagem: string): ErroApi {
  return new ErroApi('VALIDACAO', INVALIDO, { [campo]: mensagem });
}

/** Os dados da sobra sem o desejo `id` e sem o que está reservado para ele: reavaliar não pode contar duas vezes. */
function semODesejo(dados: DadosSobra, id: number | undefined): DadosSobra {
  if (id === undefined) return dados;
  return {
    ...dados,
    desejos: dados.desejos.filter((d) => d.id !== id),
    reservas: dados.reservas.filter((r) => r.desejo_id !== id),
  };
}

/**
 * Responde "cabe?" sem gravar nada. Sem `mes`, vale o mês de hoje; com `cartao_id`, o mês da fatura de uma
 * compra feita hoje (RN08). Mês que já passou dá `VALIDACAO`, nunca um erro interno do core.
 */
export function responderCabe(db: Banco, pedido: PedidoCabe, hoje: Data): RespostaCabeApi {
  const primeira = pedido.primeira_parcela_centavos ?? pedido.valor_parcela_centavos;
  if (pedido.numero_parcelas === 1 && primeira !== pedido.valor_parcela_centavos) {
    throw invalido('primeira_parcela_centavos', 'à vista tem um valor só');
  }
  let mesDaCompra: Mes;
  if (pedido.cartao_id !== undefined) {
    if (pedido.mes !== undefined) throw invalido('mes', 'com cartão, o mês sai da fatura de uma compra hoje');
    mesDaCompra = mesDaFatura(hoje, cartaoDe(db, pedido.cartao_id));
  } else {
    mesDaCompra = pedido.mes ?? mesDe(hoje);
  }
  if (mesDaCompra < mesDe(hoje)) throw invalido('mes', 'escolha o mês de hoje em diante');
  if (foraDoAlcance(mesDaCompra, hoje)) throw invalido('mes', 'use um mês até 10 anos depois de hoje');
  if (pedido.desejo_id !== undefined) {
    const desejo = lerItem(db, 'desejo', pedido.desejo_id);
    if (!desejo || desejo['excluido_em'] !== null) throw invalido('desejo_id', 'esse desejo não existe');
  }

  const dados = semODesejo(carregarDadosSobra(db, hoje), pedido.desejo_id);
  const resultado = cabe(dados, {
    numero_parcelas: pedido.numero_parcelas,
    valor_parcela_centavos: pedido.valor_parcela_centavos,
    primeira_parcela_centavos: primeira,
    mes: mesDaCompra,
  });
  return { ...resultado, guardado_necessario_centavos: totalNecessario(resultado.reservas_necessarias) };
}

const NOMES_DOS_MESES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

/** "março", ou "março de 2028" quando não é o ano de hoje. */
function nomeDoMes(m: Mes, hoje: Data): string {
  const nome = NOMES_DOS_MESES[Number(m.slice(5, 7)) - 1] ?? m;
  return m.slice(0, 4) === hoje.slice(0, 4) ? nome : `${nome} de ${m.slice(0, 4)}`;
}

/** Por que não cabe, em poucas palavras: `null` quando cabe. */
function motivo(
  resposta: RespostaCabe,
  mesQueAperta: Mes | null,
  reservas: readonly ReservaNecessaria[],
  cobrirAntes: Mes | null,
  hoje: Data,
): string | null {
  const usar = totalNecessario(reservas);
  if (usar !== null) return `usando ${formatarReais(usar)} do Guardado`;
  if (cobrirAntes !== null) return `cubra ${nomeDoMes(cobrirAntes, hoje)} com o Guardado primeiro`;
  if (resposta === 'cabe' || mesQueAperta === null) return null;
  const nome = nomeDoMes(mesQueAperta, hoje);
  return resposta === 'apertado'
    ? `fica apertado em ${nome}`
    : `${nome.charAt(0).toUpperCase()}${nome.slice(1)} não aguenta`;
}

export interface MesOndeCabe {
  mes: Mes;
  resposta: RespostaCabe;
  motivo: string | null;
}

/** "Mudar de mês" (RF24, RN15): a resposta de começar o desejo em cada um dos 12 meses, sem contar ele duas vezes. */
export function responderOndeCabe(db: Banco, desejoId: number, hoje: Data): MesOndeCabe[] {
  const desejo = itemAtivo(db, 'desejo', desejoId);
  if (desejo['situacao'] !== 'planejado') {
    throw new ErroApi('CONFLITO', 'Esse desejo não está mais planejado.');
  }
  const dados = semODesejo(carregarDadosSobra(db, hoje), desejoId);
  return ondeCabe(dados, {
    numero_parcelas: desejo['numero_parcelas'] as number,
    valor_parcela_centavos: desejo['valor_parcela_centavos'] as Centavos,
    primeira_parcela_centavos: desejo['primeira_parcela_centavos'] as Centavos,
  }).map((m) => ({
    mes: m.mes,
    resposta: m.resposta,
    motivo: motivo(m.resposta, m.mes_que_aperta, m.reservas_necessarias, m.cobrir_antes, hoje),
  }));
}

/** Quanto falta reservar para o desejo caber no mês dele (RN16): vazio quando cabe, ou o Guardado não cobre. */
export function reservasParaODesejo(db: Banco, id: number, hoje: Data): ReservaNecessaria[] {
  const situacao = situacaoDosDesejos(carregarDadosSobra(db, hoje)).find((d) => d.id === id);
  return situacao?.reservas_necessarias ?? [];
}

/** Se o desejo cabe no mês dele, para o selo da lista. O `motivo` é o mesmo do "Mudar de mês". */
export interface CabeNoMes {
  resposta: RespostaCabe;
  mes_que_aperta: Mes | null;
  motivo: string | null;
  /** Com `cabe_com_guardado`, quanto usar dele ao todo (RN16); senão, `null`. */
  guardado_necessario_centavos: Centavos | null;
}

/**
 * Os desejos com a resposta de cada um no mês dele (RF22, RF23): `cabe` só no planejado de hoje em diante, e
 * `mes_passou` no planejado que ficou num mês que já passou, fora da conta até a pessoa escolher outro (decisão 3
 * da S03). A sobra é calculada uma vez para a lista inteira.
 */
export function comCabeNoMes(db: Banco, desejos: Linha[], hoje: Data): Linha[] {
  const planejado = (d: Linha) => d['situacao'] === 'planejado';
  const passou = (d: Linha) => planejado(d) && String(d['mes']) < mesDe(hoje);
  const respostas = new Map<unknown, CabeNoMes>();
  if (desejos.some((d) => planejado(d) && !passou(d))) {
    for (const d of situacaoDosDesejos(carregarDadosSobra(db, hoje))) {
      const { id, resposta, mes_que_aperta, reservas_necessarias, cobrir_antes } = d;
      respostas.set(id, {
        resposta,
        mes_que_aperta,
        motivo: motivo(resposta, mes_que_aperta, reservas_necessarias, cobrir_antes, hoje),
        guardado_necessario_centavos: totalNecessario(reservas_necessarias),
      });
    }
  }
  return desejos.map((d) => ({ ...d, mes_passou: passou(d), cabe: respostas.get(d['id']) ?? null }));
}
