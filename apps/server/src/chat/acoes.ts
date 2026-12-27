// As ferramentas do chat que mudam dado (RF12, RNF05, RN28; docs/api.md, bloco 7). Cada uma chama o mesmo comando
// da rota, pela porta única: Zod, transação, chave e Desfazer. A chave é `mensagem:{id}:{n}`, com `n` contando as
// ações da mensagem. Apagar é a exceção: aqui só se pergunta, e quem apaga é o toque da pessoa.
import { formatarReais, mesDe, type Data } from '@appfinanceiro/core';
import { tool } from 'ai';
import { z } from 'zod';
import { somarDias } from '../banco/esteira/datas';
import { comandoDarBaixa } from '../comandos/baixas';
import {
  centavos,
  comandoCriar,
  data,
  dia,
  itemAtivo,
  mes,
  texto,
  umDe,
  type Momento,
} from '../comandos/cadastro';
import { cadastroComprasParceladas } from '../comandos/compras-parceladas';
import { cadastroContasFixas } from '../comandos/contas-fixas';
import { cadastroContasFuturas } from '../comandos/contas-futuras';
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
import { nomeFoiDito, valorFoiDito } from './ditos';
import type { Emitir, EventoDoChat } from './eventos';
import { categoriaCorrigida, categoriaDita, diaFoiDito, diaProvavel } from './fala';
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

// ---- O que a pessoa não disse (RNF03) ----
//
// O valor vem da IA, e ela erra ou inventa: só é gravado se a pessoa o escreveu na conversa (`ditos.ts`). Se não, nada
// é gravado e o código pergunta. A opção tocada vira a próxima mensagem da pessoa, com o valor dentro: aí ele foi
// dito, e o mesmo pedido passa. O dia segue a mesma regra (`fala.ts`). O valor que já está gravado (a conta prevista,
// o lançamento de agora) não precisa disso.

const NAO = 'Não';

/** A pergunta com um sim só, escrita pelo código. */
function confirmar(texto: string, sim: string): EventoDoChat {
  return { tipo: 'pergunta', texto, opcoes: [sim, NAO] };
}

/** "Mercado", "Mercado e Ônibus", "Mercado, Ônibus e Lanche". */
function emLista(partes: string[]): string {
  return [partes.slice(0, -1).join(', '), partes.at(-1)].filter(Boolean).join(' e ');
}

const MUDANCAS_POR_MENSAGEM = 5;

/**
 * No máximo 5 mudanças por mensagem, somando as chamadas: um modelo enganado não enche a conta de lançamentos. O que
 * fica de fora é dito pelo nome, nunca calado. As chamadas rodam uma de cada vez, então a conta do banco está certa.
 */
async function passouDoLimite({ db, mensagemId, emitir }: Acoes, nomes: string[]): Promise<boolean> {
  const feitas = db.$client
    .prepare('SELECT count(*) FROM operacao WHERE mensagem_id = ?')
    .pluck()
    .get(mensagemId) as number;
  if (feitas + nomes.length <= MUDANCAS_POR_MENSAGEM) return false;
  await emitir({
    tipo: 'texto',
    texto: `Eu mudo até ${MUDANCAS_POR_MENSAGEM} coisas por mensagem. Ficou de fora: ${emLista(nomes)}. Mande em outra mensagem.`,
  });
  return true;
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

const diaMes = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

/** "hoje" ou "dia 26/12", com o ano quando não é o de agora: do jeito que o `fala.ts` lê de volta na opção tocada. */
function escreverDia(d: Data, hoje: Data): string {
  if (d === hoje) return 'hoje';
  return `dia ${diaMes(d)}${d.slice(0, 4) === hoje.slice(0, 4) ? '' : `/${d.slice(0, 4)}`}`;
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

const MAXIMO_DE_ITENS = MUDANCAS_POR_MENSAGEM;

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
interface Pronto {
  rodar: () => number;
  /** A pessoa escreveu o valor e o dia dele? */
  dito: boolean;
  /** O dia para a pergunta: o que a pessoa disse, ou o da IA. */
  dia: Data;
  /** "Mercado de R$ 30", para a pergunta. */
  nome: string;
  /** "R$ 30 em Mercado", para a opção. */
  pedido: string;
}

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
  const data = i.data === undefined ? ctx.hoje : dataDe(i.data, ctx.hoje);
  const valor = formatarReais(valores.total_centavos);
  const vezes = parcelado ? ` em ${n}x` : '';
  const diaDito = diaFoiDito(ctx.fala, data, ctx.hoje);
  const conferido = {
    dito: diaDito && valorFoiDito(ctx.ditos, i.valor_centavos ?? valores.valor_parcela_centavos, n),
    dia: diaDito ? data : diaProvavel(ctx.fala, data),
    nome: `${item.descricao} de ${valor}${vezes}`,
    pedido:
      i.sentido === 'entra'
        ? `${valor} que recebi de ${item.descricao}`
        : `${valor}${vezes} em ${item.descricao}`,
  };
  // A que a pessoa disse vale mais que a corrigida antes, e as duas mais que a da IA (RN26).
  const categoria =
    categoriaDita(ctx.db, ctx.fala, item.sentido) ??
    categoriaCorrigida(ctx.db, item.descricao, item.sentido) ??
    i.categoria_id;
  const comum = {
    descricao: i.descricao,
    ...(categoria === undefined ? {} : { categoria_id: categoria }),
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
    return {
      ...conferido,
      rodar: () => ctx.rodar(comandoCriar(cadastroComprasParceladas, momento), corpo),
    };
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
  return { ...conferido, rodar: () => ctx.rodar(comandoCriarLancamento(ctx.hoje, 'chat'), corpo) };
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
      'Anota o que a pessoa gastou, comprou (à vista ou parcelado) ou recebeu. Mande todos os itens da frase juntos, até 5 por chamada; se passar de 5, faça outra chamada na mesma resposta, e o app avisa o que ficou de fora.',
    inputSchema: z.strictObject({
      itens: z
        .array(itemDoLancar)
        .min(1, 'mande pelo menos um item')
        .max(MAXIMO_DE_ITENS, 'mande até 5 itens por chamada, e o resto em outra chamada na mesma resposta'),
    }),
    execute: async ({ itens }) => {
      const momento: Momento = { agora: new Date().toISOString(), hoje: ctx.hoje, mes: mesDe(ctx.hoje) };
      if (
        await passouDoLimite(
          ctx,
          itens.map((i) => i.descricao),
        )
      ) {
        return { feito: false };
      }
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
      // Um valor ou um dia que a pessoa não disse segura todos os itens, como a pergunta do cartão.
      if (prontos.some((p) => !p.dito)) {
        // Com um dia que não é hoje, a opção diz o dia de cada um: nada fica para a IA adivinhar.
        const comDia = prontos.some((p) => p.dia !== ctx.hoje);
        const lista = (parte: 'nome' | 'pedido') =>
          emLista(prontos.map((p) => (comDia ? `${p[parte]}, ${escreverDia(p.dia, ctx.hoje)}` : p[parte])));
        await ctx.emitir(confirmar(`Anotar ${lista('nome')}?`, `Anotar ${lista('pedido')}`));
        return { feito: false };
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

/** O valor, o nome e o dia novos que a pessoa não escreveu. Iguais aos de agora não são mudança. */
function mudancasNaoDitas(
  { ditos, fala, hoje }: Acoes,
  atual: Linha,
  novo: {
    valor_centavos?: number | undefined;
    descricao?: string | undefined;
    data?: Data | undefined;
  },
): string[] {
  const { valor_centavos: valor, descricao, data: dia } = novo;
  return [
    ...(valor && valor !== atual['valor_centavos'] && !valorFoiDito(ditos, valor)
      ? [formatarReais(valor)]
      : []),
    ...(descricao && descricao !== atual['descricao'] && !nomeFoiDito(ditos, descricao)
      ? [`"${descricao}"`]
      : []),
    // Aqui nem "hoje" vale sem ser dito: ninguém pediu para mudar o dia.
    ...(dia && dia !== atual['data'] && !fala.dias.has(dia)
      ? [escreverDia(diaProvavel(fala, dia), hoje)]
      : []),
  ];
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
      const nome = String(atual['descricao']);
      if (await passouDoLimite(ctx, [nome])) return { feito: false };
      let campos = comData(semNulos(resto), ctx.hoje);
      const naoDitos = mudancasNaoDitas(ctx, atual, campos);
      if (naoDitos.length > 0) {
        await ctx.emitir(
          confirmar(
            `Mudar ${nome} para ${naoDitos.join(', ')}?`,
            `Mudar ${nome} para ${naoDitos.join(', ')}`,
          ),
        );
        return { feito: false };
      }
      const dita = categoriaDita(ctx.db, ctx.fala, String(atual['sentido']));
      if (dita !== undefined) campos = { ...campos, categoria_id: dita };
      if (campos.cartao_id !== undefined && campos.forma_pagamento === undefined) {
        campos = { ...campos, forma_pagamento: 'cartao' };
      }
      if (
        campos.forma_pagamento === 'cartao' &&
        campos.cartao_id === undefined &&
        atual['cartao_id'] === null
      ) {
        const cartao = cartaoOuPergunta(ctx.db, `"${nome}"`, 'Falta corrigir.');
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

const CADASTROS = ['desejo', 'divida', 'conta_fixa', 'conta_futura', 'entrada'] as const;
const NOME_DO_CADASTRO: Record<(typeof CADASTROS)[number], string> = {
  desejo: 'o desejo',
  divida: 'a dívida',
  conta_fixa: 'a conta fixa',
  conta_futura: 'a conta futura',
  entrada: 'a entrada',
};

// Os campos dos cinco cadastros, com os nomes dos comandos. O comando de cada tipo confere os dele.
const dadosDoCadastro = z.strictObject({
  descricao: texto.nullish().describe('desejo, dívida e conta_futura: o que é.'),
  nome: texto.nullish().describe('conta_fixa e entrada: o nome.'),
  pessoa: texto.nullish().describe('dívida: para quem a pessoa deve.'),
  valor_centavos: centavos
    .nullish()
    .describe('conta_fixa e entrada: o valor de cada mês. conta_futura: o valor.'),
  total_centavos: centavos.nullish().describe('desejo e dívida: o preço ou o total.'),
  valor_parcela_centavos: centavos.nullish().describe('desejo e dívida: só se a pessoa disser a parcela.'),
  numero_parcelas: parcelas.nullish().describe('desejo e dívida: em quantas vezes. Uma só: 1.'),
  mes: mes.nullish().describe('desejo: o mês da compra. entrada que vem uma vez só: o mês dela. AAAA-MM.'),
  primeiro_mes: mes.nullish().describe('dívida: o mês da 1ª parcela, AAAA-MM.'),
  tipo: z
    .enum([...new Set([...TIPOS_CONTA_FIXA, ...TIPOS_ENTRADA])])
    .nullish()
    .describe(`conta_fixa: ${TIPOS_CONTA_FIXA.join(', ')}. entrada: ${TIPOS_ENTRADA.join(', ')}.`),
  vencimento: data
    .nullish()
    .describe('conta_futura: o dia em que vence, AAAA-MM-DD. Só o mês: use o último dia dele.'),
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
  conta_futura: ['descricao', 'valor_centavos', 'vencimento'],
  entrada: ['nome', 'tipo', 'valor_centavos', 'certeza', 'mes', 'dia_inicio', 'dia_fim'],
};

export function ferramentaCadastrar(ctx: Acoes) {
  return tool({
    description:
      'Cadastra um desejo (compra futura), uma dívida, uma conta fixa (todo mês), uma conta futura (uma vez só, com data: IPVA, matrícula) ou uma entrada. Só quando a pessoa pede.',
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
      const nome = d.descricao ?? d.nome ?? d.pessoa ?? '';
      if (await passouDoLimite(ctx, [nome])) return { feito: false };
      const n = d.numero_parcelas ?? 1;
      const valor = d.valor_centavos ?? d.total_centavos ?? d.valor_parcela_centavos;
      if (valor !== undefined && !valorFoiDito(ctx.ditos, valor, n)) {
        const parcela = d.valor_centavos === undefined && d.total_centavos === undefined;
        const quanto = `${parcela && n > 1 ? `${n}x de ` : ''}${formatarReais(valor)}${!parcela && n > 1 ? ` em ${n}x` : ''}`;
        const oQue = `${NOME_DO_CADASTRO[tipo]} ${nome}, de ${quanto}`;
        await ctx.emitir(confirmar(`Cadastrar ${oQue}?`, `Cadastrar ${oQue}`));
        return { feito: false };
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
          case 'conta_futura':
            return ctx.rodar(comandoCriar(cadastroContasFuturas, momento), d);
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
      'Marca como pago ou recebido o que já está cadastrado: uma conta, uma entrada ou uma parcela.',
    inputSchema: z.strictObject({
      tipo: umDe(['entrada', 'conta_fixa', 'conta_futura', 'compra_parcelada', 'divida', 'valor_a_receber']),
      id: idDe('o id').describe('O id do resumo, na lista daquele tipo. Nunca invente.'),
      mes: mes.nullish().describe('entrada e conta_fixa: o mês, se não for o da data. AAAA-MM.'),
      numero_parcela: idDe('o número da parcela')
        .nullish()
        .describe('Qual parcela. Sem ele, a primeira em aberto.'),
      valor_centavos: centavos.nullish().describe('Só se a pessoa disser um valor.'),
      data: dataDita,
      forma_pagamento: umDe(FORMAS_PAGAMENTO).nullish().describe('Só se a pessoa disser.'),
      cartao_id: idDe('o cartão').nullish(),
    }),
    execute: async (entrada) => {
      let corpo = comData(semNulos(entrada), ctx.hoje);
      const previsto = itemAtivo(ctx.db, entrada.tipo, entrada.id);
      const nome = String(previsto['nome'] ?? previsto['descricao']);
      if (await passouDoLimite(ctx, [nome])) return { feito: false };
      const valor = corpo.valor_centavos;
      // O valor da conta ou da parcela, repetido pela IA, já está gravado.
      const gravado = ['valor_centavos', 'valor_parcela_centavos', 'primeira_parcela_centavos'].some(
        (c) => previsto[c] === valor,
      );
      const valorDito = valor === undefined || gravado || valorFoiDito(ctx.ditos, valor);
      const dia = corpo.data ?? ctx.hoje;
      const diaDito = diaFoiDito(ctx.fala, dia, ctx.hoje);
      if (!valorDito || !diaDito) {
        const recebeu = entrada.tipo === 'entrada' || entrada.tipo === 'valor_a_receber';
        const verbo = recebeu ? 'Recebi' : 'Paguei';
        const certo = diaDito ? dia : diaProvavel(ctx.fala, dia);
        const quando = certo === ctx.hoje && diaDito ? '' : `, ${escreverDia(certo, ctx.hoje)}`;
        const quanto = `${valor === undefined ? '' : `${formatarReais(valor)} de `}${nome}${quando}`;
        await ctx.emitir(
          confirmar(`Marcar ${quanto} como ${recebeu ? 'recebido' : 'pago'}?`, `${verbo} ${quanto}`),
        );
        return { feito: false };
      }
      if (corpo.cartao_id !== undefined && corpo.forma_pagamento === undefined) {
        corpo = { ...corpo, forma_pagamento: 'cartao' };
      }
      if (
        corpo.forma_pagamento === 'cartao' &&
        corpo.cartao_id === undefined &&
        corpo.tipo !== 'entrada' &&
        corpo.tipo !== 'valor_a_receber'
      ) {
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
