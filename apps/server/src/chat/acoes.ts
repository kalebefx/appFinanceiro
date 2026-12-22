// As ferramentas do chat que mudam dado (RF12, RNF05, RN28; docs/api.md, bloco 7). Cada uma chama o mesmo comando
// da rota, pela porta única: Zod, transação, chave e Desfazer. A chave é `mensagem:{id}:{n}`, com `n` contando as
// ações da mensagem. Apagar é a exceção: aqui só se pergunta, e quem apaga é o toque da pessoa.
import { formatarReais, mesDe, type Data } from '@appfinanceiro/core';
import { tool } from 'ai';
import { z } from 'zod';
import { somarDias } from '../banco/esteira/datas';
import { comandoDarBaixa } from '../comandos/baixas';
import { centavos, comandoCriar, dia, mes, texto, umDe, type Momento } from '../comandos/cadastro';
import { cadastroComprasParceladas } from '../comandos/compras-parceladas';
import { cadastroContasFixas } from '../comandos/contas-fixas';
import { cadastroDesejos } from '../comandos/desejos';
import { cadastroDividas, INVALIDO, parcelas, valoresDasParcelas } from '../comandos/dividas';
import { cadastroEntradas } from '../comandos/entradas';
import { executarComando, type Comando, type Linha } from '../comandos/executar';
import {
  comandoCriarLancamento,
  comandoEditarLancamento,
  idDe,
  lerLancamento,
} from '../comandos/lancamentos';
import type { Banco } from '../db/abrir';
import { CERTEZAS, FORMAS_PAGAMENTO, SENTIDOS, TIPOS_CONTA_FIXA, TIPOS_ENTRADA } from '../db/schema';
import { ErroApi } from '../erros';
import type { Emitir, EventoDoChat } from './eventos';
import type { ContextoDasFerramentas } from './ferramentas';

/** O que toda ferramenta que muda dado usa: o contexto e a porta dos comandos, com a chave de cada ação. */
export interface Acoes extends ContextoDasFerramentas {
  /** Roda o comando e devolve o id da operação. */
  rodar: <E, R>(comando: Comando<E, R>, entrada: unknown) => number;
}

export function criarAcoes(ctx: ContextoDasFerramentas): Acoes {
  let n = 0;
  return {
    ...ctx,
    rodar: (comando, entrada) =>
      executarComando(ctx.db, comando, entrada, {
        chave: `mensagem:${ctx.mensagemId}:${++n}`,
        quem: 'ia',
        mensagemId: ctx.mensagemId,
      }).operacao_id,
  };
}

/** O evento de uma operação: a descrição é a do registro, com o valor formatado pelo código. */
export function eventoDaOperacao(db: Banco, operacao_id: number): EventoDoChat {
  const { descricao, lancamento_id } = db.$client
    .prepare(
      `SELECT o.descricao, (SELECT i.registro_id FROM operacao_item i
                             WHERE i.operacao_id = o.id AND i.tabela = 'lancamento'
                             ORDER BY i.id LIMIT 1) AS lancamento_id
         FROM operacao o WHERE o.id = ?`,
    )
    .get(operacao_id) as { descricao: string; lancamento_id: number | null };
  return { tipo: 'operacao', operacao_id, descricao, ...(lancamento_id === null ? {} : { lancamento_id }) };
}

/** O modelo manda `null` no que a pessoa não disse: para o comando, é o mesmo que não mandar. */
export type SemNulos<T> = { [K in keyof T]?: Exclude<T[K], null> };
export function semNulos<T extends object>(entrada: T): SemNulos<T> {
  return Object.fromEntries(
    Object.entries(entrada).filter(([, v]) => v !== null && v !== undefined),
  ) as SemNulos<T>;
}

// ---- As datas que a pessoa fala ----

const DIAS_ATRAS: Record<string, number> = { hoje: 0, ontem: 1, anteontem: 2 };

export const dataDita = z
  .string({ error: 'informe a data' })
  .nullish()
  .describe('AAAA-MM-DD, ou "hoje", "ontem", "anteontem". Só se a pessoa disser; sem ela, vale hoje.');

/** "Ontem" vira data no código, a partir do dia da mensagem em São Paulo: a IA não faz conta de calendário. */
function dataDe(dita: string, hoje: Data): string {
  const atras = DIAS_ATRAS[dita.trim().toLowerCase()];
  return atras === undefined ? dita : somarDias(hoje, -atras);
}

function comData<T extends { data?: string | undefined }>(campos: T, hoje: Data): T {
  return campos.data === undefined ? campos : { ...campos, data: dataDe(campos.data, hoje) };
}

// ---- O cartão que a pessoa não disse ----

const SEM_CARTAO = 'Você ainda não cadastrou um cartão. Cadastre em Ajustes, em Cartões, e me conte de novo.';
const SO_NO_CARTAO =
  'Compra parcelada, por enquanto, eu só anoto no cartão. Carnê e boleto dá para guardar como dívida.';

/** Um só cadastrado: é ele. Nenhum ou vários: o evento a mostrar no lugar de anotar. */
function cartaoOuPergunta(db: Banco, oQue: string, falta: string): number | EventoDoChat {
  const cartoes = db.$client
    .prepare('SELECT id, apelido FROM cartao WHERE excluido_em IS NULL ORDER BY id')
    .all() as { id: number; apelido: string }[];
  const [primeiro, ...outros] = cartoes;
  if (!primeiro) return { tipo: 'texto', texto: SEM_CARTAO };
  if (outros.length === 0) return primeiro.id;
  return {
    tipo: 'pergunta',
    texto: `Em qual cartão foi ${oQue}? ${falta}`,
    opcoes: cartoes.map((c) => c.apelido),
  };
}

// ---- lancar ----

const MAXIMO_DE_ITENS = 5;

const itemDoLancar = z.strictObject({
  sentido: umDe(SENTIDOS).describe('"sai" para gasto, "entra" para dinheiro recebido.'),
  descricao: texto.describe('Curta. Ex.: "Mercado".'),
  valor_centavos: centavos.nullish().describe('O valor total, em centavos (R$ 30 = 3000).'),
  valor_parcela_centavos: centavos
    .nullish()
    .describe('Só quando a pessoa diz o valor da parcela, não o total.'),
  data: dataDita,
  categoria_id: idDe('a categoria').nullish().describe('Do resumo, do tipo certo. Na dúvida, não mande.'),
  forma_pagamento: umDe(FORMAS_PAGAMENTO)
    .nullish()
    .describe('Só se a pessoa disser. "No crédito" é "cartao".'),
  cartao_id: idDe('o cartão').nullish().describe('Só se a pessoa disser qual cartão.'),
  numero_parcelas: parcelas.nullish().describe('Em quantas vezes, se a compra foi parcelada.'),
});
type ItemDoLancar = z.infer<typeof itemDoLancar>;

/** Um item conferido, pronto para virar operação. */
type Pronto = { rodar: () => number };

/** O comando de um item, ou o evento a mostrar quando falta saber o cartão. */
function prepararItem(
  item: ItemDoLancar,
  falta: string,
  ctx: Acoes,
  momento: Momento,
): Pronto | EventoDoChat {
  const i = semNulos(item);
  const n = i.numero_parcelas ?? 1;
  const parcelado = n > 1;
  if (parcelado && i.sentido === 'entra') {
    throw new ErroApi('VALIDACAO', INVALIDO, { numero_parcelas: 'parcelado só vale para gasto' });
  }
  const erros: Record<string, string> = {};
  const valores = valoresDasParcelas(
    { total_centavos: i.valor_centavos, valor_parcela_centavos: i.valor_parcela_centavos },
    n,
    erros,
  );
  if (!valores) throw new ErroApi('VALIDACAO', INVALIDO, erros);

  const naoDisse = i.forma_pagamento === undefined || i.forma_pagamento === 'outro';
  if (parcelado && !naoDisse && i.forma_pagamento !== 'cartao') {
    return { tipo: 'texto', texto: SO_NO_CARTAO };
  }
  let cartao = i.cartao_id;
  if (cartao === undefined && (parcelado || i.forma_pagamento === 'cartao')) {
    const achado = cartaoOuPergunta(ctx.db, `"${item.descricao}"`, falta);
    if (typeof achado !== 'number') return achado;
    cartao = achado;
  }
  const data = dataDe(i.data ?? 'hoje', ctx.hoje);
  const comum = {
    descricao: i.descricao,
    ...(i.categoria_id === undefined ? {} : { categoria_id: i.categoria_id }),
    ...(cartao === undefined ? {} : { cartao_id: cartao }),
  };
  if (parcelado) {
    const corpo = {
      ...comum,
      numero_parcelas: n,
      data_compra: data,
      ...(i.valor_centavos === undefined
        ? { valor_parcela_centavos: valores.valor_parcela_centavos }
        : { total_centavos: valores.total_centavos }),
    };
    return { rodar: () => ctx.rodar(comandoCriar(cadastroComprasParceladas, momento), corpo) };
  }
  // Sem a forma na frase, "outro" (o gasto sempre tem uma). Com o cartão dito, a forma só pode ser ele.
  const forma =
    naoDisse && cartao !== undefined
      ? 'cartao'
      : (i.forma_pagamento ?? (i.sentido === 'sai' ? 'outro' : null));
  const corpo = {
    ...comum,
    sentido: i.sentido,
    valor_centavos: valores.total_centavos,
    data,
    ...(forma === null ? {} : { forma_pagamento: forma }),
  };
  return { rodar: () => ctx.rodar(comandoCriarLancamento(ctx.hoje, 'chat'), corpo) };
}

/** Diz ao modelo qual item foi recusado, e que nenhum ficou. */
function noItem<T>(posicao: number, fazer: () => T): T {
  try {
    return fazer();
  } catch (erro) {
    if (!(erro instanceof ErroApi)) throw erro;
    const campos = Object.entries(erro.campos ?? {}).map(([k, v]) => [`itens.${posicao}.${k}`, v]);
    throw new ErroApi(
      erro.codigo,
      `O item ${posicao + 1} foi recusado e nada foi anotado. Corrija e mande todos os itens de novo. ${erro.message}`,
      Object.fromEntries(campos) as Record<string, string>,
    );
  }
}

/**
 * RF12: cada item vira uma operação, com o seu Desfazer, e todas entram na mesma transação: ou ficam todas, ou
 * nenhuma. Anotar só os bons faria o modelo mandar a lista de novo e repetir gasto.
 */
export function ferramentaLancar(ctx: Acoes) {
  return tool({
    description:
      'Anota o que a pessoa gastou, comprou (à vista ou parcelado) ou recebeu. Mande todos os itens da frase juntos, até 5 por chamada; se passar de 5, faça outra chamada na mesma resposta.',
    inputSchema: z.strictObject({
      itens: z
        .array(itemDoLancar)
        .min(1, 'mande pelo menos um item')
        .max(MAXIMO_DE_ITENS, 'mande até 5 itens por chamada, e o resto em outra chamada na mesma resposta'),
    }),
    execute: async ({ itens }) => {
      const momento: Momento = { agora: new Date().toISOString(), hoje: ctx.hoje, mes: mesDe(ctx.hoje) };
      const prontos: Pronto[] = [];
      // A pergunta do cartão segura todos os itens: a pessoa vê quais ainda não estão anotados.
      const falta = `Falta anotar: ${itens.map((i) => i.descricao).join(', ')}.`;
      for (const [posicao, item] of itens.entries()) {
        const pronto = noItem(posicao, () => prepararItem(item, falta, ctx, momento));
        if ('tipo' in pronto) {
          await ctx.emitir(pronto);
          return { feito: false };
        }
        prontos.push(pronto);
      }
      const operacoes = ctx.db.$client.transaction(() =>
        prontos.map(({ rodar }, posicao) => noItem(posicao, rodar)),
      )();
      for (const id of operacoes) await ctx.emitir(eventoDaOperacao(ctx.db, id));
      return { feito: true };
    },
  });
}

// ---- corrigir_lancamento e apagar_lancamento ----

/** O lançamento que a pessoa ainda vê na conta. O juntado, o que sumiu e o tirado não se corrigem pela conversa. */
function lancamentoNaConta(db: Banco, id: number): Linha {
  const l = lerLancamento(db, id);
  if (l['estado'] !== 'interpretado') throw new ErroApi('CONFLITO', 'Esse lançamento já está fora da conta.');
  return l;
}

export function ferramentaCorrigir(ctx: Acoes) {
  return tool({
    description: 'Corrige um lançamento que já existe. Mande só os campos que a pessoa pediu para mudar.',
    inputSchema: z.strictObject({
      lancamento_id: idDe('o lançamento').describe('O id do resumo ou da busca. Nunca invente.'),
      valor_centavos: centavos.nullish(),
      data: dataDita,
      descricao: texto.nullish(),
      categoria_id: idDe('a categoria').nullish().describe('Só se a pessoa pedir para trocar a categoria.'),
      forma_pagamento: umDe(FORMAS_PAGAMENTO).nullish(),
      cartao_id: idDe('o cartão').nullish(),
    }),
    execute: async ({ lancamento_id, ...resto }) => {
      const atual = lancamentoNaConta(ctx.db, lancamento_id);
      let campos = comData(semNulos(resto), ctx.hoje);
      if (campos.cartao_id !== undefined && campos.forma_pagamento === undefined) {
        campos = { ...campos, forma_pagamento: 'cartao' };
      }
      if (
        campos.forma_pagamento === 'cartao' &&
        campos.cartao_id === undefined &&
        atual['cartao_id'] === null
      ) {
        const cartao = cartaoOuPergunta(ctx.db, `"${String(atual['descricao'])}"`, 'Falta corrigir.');
        if (typeof cartao !== 'number') {
          await ctx.emitir(cartao);
          return { feito: false };
        }
        campos = { ...campos, cartao_id: cartao };
      }
      const id = ctx.rodar(comandoEditarLancamento(lancamento_id, ctx.hoje), campos);
      await ctx.emitir(eventoDaOperacao(ctx.db, id));
      return { feito: true };
    },
  });
}

const diaMes = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

/** RNF05: só pergunta. A tela chama o DELETE /lancamentos/{id} quando a pessoa toca em Apagar (decisão 2). */
export function ferramentaApagar({ db, emitir }: { db: Banco; emitir: Emitir }) {
  return tool({
    description: 'Pergunta à pessoa se ela quer apagar um lançamento. Não apaga: quem apaga é o toque dela.',
    inputSchema: z.strictObject({
      lancamento_id: idDe('o lançamento').describe('O id do resumo ou da busca. Nunca invente.'),
    }),
    execute: async ({ lancamento_id }) => {
      const l = lancamentoNaConta(db, lancamento_id);
      await emitir({
        tipo: 'pergunta',
        texto: `Apagar ${String(l['descricao'])}, ${formatarReais(Number(l['valor_centavos']))}, de ${diaMes(String(l['data']))}?`,
        opcoes: ['Apagar', 'Manter'],
        apagar_lancamento_id: lancamento_id,
      });
      return { feito: false };
    },
  });
}

// ---- cadastrar ----

const CADASTROS = ['desejo', 'divida', 'conta_fixa', 'entrada'] as const;

// Os campos dos quatro cadastros, com os nomes dos comandos. O comando de cada tipo confere os dele.
const dadosDoCadastro = z.strictObject({
  descricao: texto.nullish().describe('desejo e dívida: o que é.'),
  nome: texto.nullish().describe('conta_fixa e entrada: o nome.'),
  pessoa: texto.nullish().describe('dívida: para quem a pessoa deve.'),
  valor_centavos: centavos.nullish().describe('conta_fixa e entrada: o valor de cada mês.'),
  total_centavos: centavos.nullish().describe('desejo e dívida: o preço ou o total.'),
  valor_parcela_centavos: centavos.nullish().describe('desejo e dívida: só se a pessoa disser a parcela.'),
  numero_parcelas: parcelas.nullish().describe('desejo e dívida: em quantas vezes. Uma só: 1.'),
  mes: mes.nullish().describe('desejo: o mês da compra. entrada que vem uma vez só: o mês dela. AAAA-MM.'),
  primeiro_mes: mes.nullish().describe('dívida: o mês da 1ª parcela, AAAA-MM.'),
  tipo: z
    .enum([...new Set([...TIPOS_CONTA_FIXA, ...TIPOS_ENTRADA])])
    .nullish()
    .describe(`conta_fixa: ${TIPOS_CONTA_FIXA.join(', ')}. entrada: ${TIPOS_ENTRADA.join(', ')}.`),
  dia_vencimento: dia.nullish().describe('conta_fixa: o dia em que vence.'),
  valor_varia: z.boolean().nullish().describe('conta_fixa: true se o valor muda todo mês (luz, água).'),
  certeza: umDe(CERTEZAS)
    .nullish()
    .describe('entrada: "certa" (salário) ou "incerta" (pode não vir). Se não der para saber, pergunte.'),
  dia_inicio: dia.nullish().describe('entrada de todo mês: o dia em que costuma cair.'),
  dia_fim: dia.nullish().describe('entrada de todo mês: o último dia em que pode cair.'),
});

const CAMPOS_DE: Record<(typeof CADASTROS)[number], readonly (keyof z.infer<typeof dadosDoCadastro>)[]> = {
  desejo: ['descricao', 'total_centavos', 'valor_parcela_centavos', 'numero_parcelas', 'mes'],
  divida: [
    'descricao',
    'pessoa',
    'total_centavos',
    'valor_parcela_centavos',
    'numero_parcelas',
    'primeiro_mes',
  ],
  conta_fixa: ['nome', 'tipo', 'valor_centavos', 'valor_varia', 'dia_vencimento'],
  entrada: ['nome', 'tipo', 'valor_centavos', 'certeza', 'mes', 'dia_inicio', 'dia_fim'],
};

export function ferramentaCadastrar(ctx: Acoes) {
  return tool({
    description:
      'Cadastra um desejo (compra futura), uma dívida, uma conta fixa ou uma entrada. Só quando a pessoa pede.',
    inputSchema: z.strictObject({ tipo: umDe(CADASTROS), dados: dadosDoCadastro }),
    execute: async ({ tipo, dados }) => {
      const d = semNulos(dados);
      const sobrando = Object.keys(d).filter((k) => !CAMPOS_DE[tipo].some((c) => c === k));
      if (sobrando.length > 0) {
        throw new ErroApi(
          'VALIDACAO',
          INVALIDO,
          Object.fromEntries(sobrando.map((k) => [k, `esse campo não vale para ${tipo}`])),
        );
      }
      const momento: Momento = { agora: new Date().toISOString(), hoje: ctx.hoje, mes: mesDe(ctx.hoje) };
      // O que o código completa é só o que a frase já diz; o que falta de verdade o comando recusa, e a IA pergunta.
      const rodar = () => {
        switch (tipo) {
          case 'desejo':
            return ctx.rodar(comandoCriar(cadastroDesejos, momento), d);
          case 'divida':
            return ctx.rodar(comandoCriar(cadastroDividas, momento), {
              numero_parcelas: 1,
              ...(d.pessoa === undefined ? {} : { descricao: `Dívida com ${d.pessoa}`.slice(0, 200) }),
              ...d,
            });
          case 'conta_fixa':
            return ctx.rodar(comandoCriar(cadastroContasFixas, momento), {
              tipo: 'outro',
              ...d,
              valor_varia: d.valor_varia === true ? 1 : 0,
            });
          case 'entrada':
            return ctx.rodar(comandoCriar(cadastroEntradas, momento), {
              tipo: 'outro',
              ...d,
              recorrente: d.mes === undefined ? 1 : 0,
              // "Todo dia 5" é a janela de um dia só.
              ...(d.dia_inicio !== undefined && d.dia_fim === undefined ? { dia_fim: d.dia_inicio } : {}),
            });
        }
      };
      await ctx.emitir(eventoDaOperacao(ctx.db, rodar()));
      return { feito: true };
    },
  });
}

// ---- dar_baixa ----

export function ferramentaDarBaixa(ctx: Acoes) {
  return tool({
    description:
      'Marca como paga uma conta fixa ou uma parcela de dívida, ou como recebida uma entrada que já está cadastrada.',
    inputSchema: z.strictObject({
      tipo: umDe(['entrada', 'conta_fixa', 'divida']),
      id: idDe('o id').describe('O id do resumo, na lista daquele tipo. Nunca invente.'),
      mes: mes.nullish().describe('entrada e conta_fixa: o mês, se não for o da data. AAAA-MM.'),
      numero_parcela: idDe('o número da parcela')
        .nullish()
        .describe('dívida: qual parcela. Sem ele, a primeira em aberto.'),
      valor_centavos: centavos.nullish().describe('Só se a pessoa disser um valor.'),
      data: dataDita,
      forma_pagamento: umDe(FORMAS_PAGAMENTO).nullish().describe('Só se a pessoa disser.'),
      cartao_id: idDe('o cartão').nullish(),
    }),
    execute: async (entrada) => {
      let corpo = comData(semNulos(entrada), ctx.hoje);
      if (corpo.cartao_id !== undefined && corpo.forma_pagamento === undefined) {
        corpo = { ...corpo, forma_pagamento: 'cartao' };
      }
      if (corpo.forma_pagamento === 'cartao' && corpo.cartao_id === undefined && corpo.tipo !== 'entrada') {
        const cartao = cartaoOuPergunta(ctx.db, 'esse pagamento', 'Falta marcar como pago.');
        if (typeof cartao !== 'number') {
          await ctx.emitir(cartao);
          return { feito: false };
        }
        corpo = { ...corpo, cartao_id: cartao };
      }
      const id = ctx.rodar(comandoDarBaixa(ctx.hoje, 'chat'), corpo);
      await ctx.emitir(eventoDaOperacao(ctx.db, id));
      return { feito: true };
    },
  });
}
