// As ferramentas da IA (docs/api.md, bloco 7): a única forma de ela agir. Aqui ficam a lista e as que só leem ou
// perguntam; as que mudam dado estão em `acoes.ts`. Cada uma chama o mesmo comando ou a mesma
// consulta da rota, com o mesmo esquema Zod, e mostra o resultado num evento montado pelo código. A lista é fechada:
// nenhuma apaga, paga, move dinheiro nem lê configuração (docs/seguranca-e-operacao.md, bloco 5, item 2).
import { mesDe, type Data } from '@appfinanceiro/core';
import { tool, type ToolSet } from 'ai';
import { z } from 'zod';
import { centavos, data, itemAtivo, mes, texto, umDe } from '../comandos/cadastro';
import { INVALIDO, parcelas, valoresDasParcelas } from '../comandos/dividas';
import { idDe } from '../comandos/lancamentos';
import { buscarLancamentos, somarLancamentos } from '../consultas/lancamentos';
import { mesesDoPeriodo } from '../consultas/meses';
import type { Banco } from '../db/abrir';
import { ErroApi } from '../erros';
import { embalar, jsonDeDados } from '../ia/embalar';
import { responderCabe, type PedidoCabe } from '../sobra/cabe';
import {
  criarAcoes,
  ferramentaApagar,
  ferramentaCadastrar,
  ferramentaCorrigir,
  ferramentaDarBaixa,
  ferramentaLancar,
  semNulos,
  type SemNulos,
} from './acoes';
import { barrar } from './barreira';
import type { Ditos } from './ditos';
import type { Fala } from './fala';
import { esquemaEnxuto } from './esquema';
import type { Emitir, EventoDoChat } from './eventos';

export interface ContextoDasFerramentas {
  db: Banco;
  hoje: Data;
  /** A mensagem da pessoa: dela sai a chave de cada ação (`mensagem:{id}:{n}`), para refazer não repetir nada. */
  mensagemId: number;
  /** O que a pessoa escreveu nesta mensagem e nas anteriores do pedido: é o que confere os valores da IA. */
  ditos: Ditos;
  /** Os dias e a mensagem de agora: conferem a data e a categoria. */
  fala: Fala;
  emitir: Emitir;
}

/**
 * As que já respondem com cartão, pergunta ou operação: depois delas, o modelo não é chamado de novo. Só a busca
 * fica de fora, porque dela sai o `id` para corrigir ou apagar.
 */
export const ENCERRAM: ReadonlySet<string> = new Set([
  'lancar',
  'corrigir_lancamento',
  'apagar_lancamento',
  'somar',
  'ver_meses',
  'cabe',
  'cadastrar',
  'dar_baixa',
  'perguntar',
]);

/** As que respondem com um número do código. O que a IA escreveu antes de ver o resultado pode dizer o contrário. */
export const RESPONDEM_COM_NUMERO: ReadonlySet<string> = new Set(['cabe', 'somar', 'ver_meses']);

// O modelo manda `null` no que a pessoa não disse: vale o mesmo que não mandar.
const entradaCabe = z.strictObject({
  descricao: texto.describe('O que a pessoa quer comprar, em poucas palavras. Ex.: "Tênis".'),
  numero_parcelas: parcelas.nullish().describe('Em quantas vezes. À vista: 1.'),
  total_centavos: centavos
    .nullish()
    .describe('O preço total, em centavos. Use este quando a pessoa diz o preço, mesmo parcelado.'),
  valor_parcela_centavos: centavos
    .nullish()
    .describe('O valor de cada parcela, em centavos. Só quando a pessoa diz a parcela, não o total.'),
  mes: mes
    .nullish()
    .describe('O mês da compra, AAAA-MM. Sem ele, o do desejo ou o de hoje. Não mande com cartao_id.'),
  cartao_id: idDe('o cartão')
    .nullish()
    .describe('O id do cartão, só se a pessoa disser que compra hoje, e em qual cartão.'),
  desejo_id: idDe('o desejo')
    .nullish()
    .describe(
      'O id do desejo, quando a pergunta é sobre um já cadastrado. O app já sabe o mês, o preço e as parcelas dele: mande só o que a pessoa quer mudar.',
    ),
});

type Pergunta = SemNulos<z.infer<typeof entradaCabe>>;

/**
 * A pergunta sobre um desejo cadastrado parte do que está gravado, como o selo da lista (RF22): a IA só troca o que a
 * pessoa quer mudar. A parcela repetida igual à gravada não é mudança; assim "e em 6x?" mantém o preço.
 */
function comODesejo(db: Banco, id: number, e: Pergunta, hoje: Data): Pergunta {
  const desejo = itemAtivo(db, 'desejo', id);
  if (desejo['situacao'] !== 'planejado') {
    throw new ErroApi('CONFLITO', 'Esse desejo não está mais planejado.');
  }
  const parcela = desejo['valor_parcela_centavos'] as number;
  const n = desejo['numero_parcelas'] as number;
  const total = (desejo['primeira_parcela_centavos'] as number) + parcela * (n - 1);
  const { valor_parcela_centavos, total_centavos, ...resto } = e;
  const novaParcela = valor_parcela_centavos === parcela ? undefined : valor_parcela_centavos;
  // Com o cartão, o mês sai da fatura de uma compra hoje (RN08).
  const mesDoDesejo = e.cartao_id === undefined ? (e.mes ?? String(desejo['mes'])) : e.mes;
  if (e.mes === undefined && mesDoDesejo !== undefined && mesDoDesejo < mesDe(hoje)) {
    throw new ErroApi('VALIDACAO', INVALIDO, {
      mes: 'o mês desse desejo já passou: pergunte para qual mês a pessoa quer',
    });
  }
  return {
    ...resto,
    descricao: String(desejo['descricao']),
    numero_parcelas: e.numero_parcelas ?? n,
    mes: mesDoDesejo,
    ...(novaParcela !== undefined && total_centavos === undefined
      ? { valor_parcela_centavos: novaParcela }
      : { total_centavos: total_centavos ?? total }),
  };
}

/**
 * Sem nenhuma entrada certa, a conta só tem o que sai: "não cabe" ou "sobra R$ 0" pareceria uma resposta, e é falta de
 * cadastro. O exemplo diz "de salário" porque o cadastro precisa do nome e de saber se o dinheiro é certo.
 */
const FALTA_O_QUE_ENTRA: EventoDoChat = {
  tipo: 'texto',
  texto:
    'Para responder, preciso saber o que entra. Cadastre o salário e as contas fixas em Novo, ou me conte aqui: "recebo 3000 de salário todo dia 5".',
};
const temEntradaCerta = (db: Banco) =>
  db.$client
    .prepare("SELECT 1 FROM entrada WHERE certeza = 'certa' AND excluido_em IS NULL LIMIT 1")
    .get() !== undefined;

/** RF29: responde "cabe?" com o cartão do packages/core, pela mesma função do POST /cabe. Não grava nada. */
function ferramentaCabe({ db, hoje, emitir }: ContextoDasFerramentas) {
  return tool({
    description:
      'Diz se uma compra cabe nos meses da pessoa, à vista ou parcelada. Só simula: não grava nada.',
    inputSchema: entradaCabe,
    execute: async (entrada) => {
      if (!temEntradaCerta(db)) {
        await emitir(FALTA_O_QUE_ENTRA);
        return { mostrado: true };
      }
      const e = entrada.desejo_id
        ? comODesejo(db, entrada.desejo_id, semNulos(entrada), hoje)
        : semNulos(entrada);
      const numero_parcelas = e.numero_parcelas ?? 1;
      const erros: Record<string, string> = {};
      // Quem divide o preço em parcelas é o código (RN09), não a IA.
      const valores = valoresDasParcelas(e, numero_parcelas, erros);
      if (!valores) throw new ErroApi('VALIDACAO', INVALIDO, erros);
      const pedido: PedidoCabe = {
        numero_parcelas,
        valor_parcela_centavos: valores.valor_parcela_centavos,
        primeira_parcela_centavos: valores.primeira_parcela_centavos,
        ...(e.mes ? { mes: e.mes } : {}),
        ...(e.cartao_id ? { cartao_id: e.cartao_id } : {}),
        ...(e.desejo_id ? { desejo_id: e.desejo_id } : {}),
      };
      const resultado = responderCabe(db, pedido, hoje);
      await emitir({
        tipo: 'cartao',
        cartao: {
          tipo: 'cabe',
          descricao: e.descricao ?? entrada.descricao,
          pedido,
          total_centavos: valores.total_centavos,
          resultado,
        },
      });
      return { resposta: resultado.resposta };
    },
  });
}

const MAXIMO_DA_BUSCA = 20;

/** Mostra o cartão à pessoa e devolve os mesmos itens ao modelo, embalados, com o `id` de cada um. */
function ferramentaBuscar({ db, emitir }: ContextoDasFerramentas) {
  return tool({
    description:
      'Procura lançamentos e mostra num cartão. Use também para achar o id antes de corrigir ou apagar algo que não está no resumo.',
    inputSchema: z.strictObject({
      texto: z
        .string({ error: 'escreva o que buscar' })
        .trim()
        .max(100, 'use no máximo 100 letras')
        .nullish()
        .describe('Um pedaço da descrição. Ex.: "uber".'),
      mes: mes.nullish().describe('Um mês inteiro, AAAA-MM.'),
      de: data.nullish(),
      ate: data.nullish(),
      categoria_id: idDe('a categoria').nullish(),
    }),
    execute: async (entrada) => {
      const { texto: busca, ...filtro } = semNulos(entrada);
      conferirPeriodo(filtro);
      const { itens, proximo_cursor } = buscarLancamentos(db, { ...filtro, busca, limite: MAXIMO_DA_BUSCA });
      const ha_mais = proximo_cursor !== null;
      if (itens.length > 0) {
        await emitir({ tipo: 'cartao', cartao: { tipo: 'lancamentos', itens, ha_mais } });
      }
      const paraOModelo = itens.map((l) => ({
        id: l['id'],
        data: l['data'],
        sentido: l['sentido'],
        descricao: embalar(String(l['descricao'])),
        valor_centavos: l['valor_centavos'],
        ...(l['estado'] === 'interpretado' ? {} : { fora_da_conta: true }),
      }));
      return `<dados>${jsonDeDados({ itens: paraOModelo, ha_mais })}</dados>`;
    },
  });
}

/** O fim antes do começo não acha nada: é engano do modelo, e ele corrige. */
function conferirPeriodo(p: { de?: string | undefined; ate?: string | undefined }): void {
  if (p.de !== undefined && p.ate !== undefined && p.ate < p.de) {
    throw new ErroApi('VALIDACAO', INVALIDO, { ate: 'use uma data depois do começo' });
  }
}

function ferramentaSomar({ db, emitir }: ContextoDasFerramentas) {
  return tool({
    description: 'Mostra num cartão quanto a pessoa gastou num período, por categoria ou por mês.',
    inputSchema: z.strictObject({
      de: data.describe('AAAA-MM-DD.'),
      ate: data.describe('AAAA-MM-DD.'),
      agrupar: umDe(['categoria', 'mes']),
    }),
    execute: async (periodo) => {
      conferirPeriodo(periodo);
      const grupos = somarLancamentos(db, periodo).map(({ rotulo, total_centavos }) => ({
        rotulo,
        total_centavos,
      }));
      await emitir(
        grupos.length === 0
          ? { tipo: 'texto', texto: 'Não achei gastos nesse período.' }
          : { tipo: 'cartao', cartao: { tipo: 'somas', agrupar: periodo.agrupar, grupos } },
      );
      return { mostrado: true };
    },
  });
}

function ferramentaVerMeses({ db, hoje, emitir }: ContextoDasFerramentas) {
  return tool({
    description:
      'Mostra num cartão quanto sobra em cada mês. Use sempre que a pessoa perguntar da sobra ou de como fica um mês.',
    inputSchema: z.strictObject({
      de: mes.nullish().describe('O primeiro mês, AAAA-MM. Sem ele, o de hoje.'),
      ate: mes.nullish().describe('O último mês. Para um mês só, igual ao "de". Sem ele, 12 meses.'),
    }),
    execute: async (periodo) => {
      const meses = mesesDoPeriodo(db, hoje, semNulos(periodo));
      const zerado = meses.every((m) => m.livre_centavos === 0);
      await emitir(
        zerado && !temEntradaCerta(db)
          ? FALTA_O_QUE_ENTRA
          : { tipo: 'cartao', cartao: { tipo: 'meses', meses } },
      );
      return { mostrado: true };
    },
  });
}

/** O texto da pergunta e as opções são da IA: passam pela mesma barreira do texto livre. */
const semValor = (t: string) => barrar(t, false) === null;
const SEM_VALOR = 'sem valor em dinheiro, sem dizer se cabe e sem dizer que fez algo';

/** Não grava nada: a opção tocada vira a próxima mensagem da pessoa (decisão 2 do plano da S03). */
function ferramentaPerguntar({ emitir }: ContextoDasFerramentas) {
  return tool({
    description:
      'Faz uma pergunta curta, com opções de toque. Só quando falta algo que a pessoa não disse e não dá para saber.',
    inputSchema: z.strictObject({
      texto: texto.refine(semValor, SEM_VALOR),
      opcoes: z
        .array(texto.max(40, 'use no máximo 40 letras').refine(semValor, SEM_VALOR))
        .min(2)
        .max(5)
        .describe('De 2 a 5 respostas prontas.'),
    }),
    execute: async (pergunta) => {
      await emitir({ tipo: 'pergunta', ...pergunta });
      return { mostrado: true };
    },
  });
}

export function criarFerramentas(ctx: ContextoDasFerramentas): ToolSet {
  const acoes = criarAcoes(ctx);
  const ferramentas: ToolSet = {
    lancar: ferramentaLancar(acoes),
    corrigir_lancamento: ferramentaCorrigir(acoes),
    apagar_lancamento: ferramentaApagar(ctx),
    buscar_lancamentos: ferramentaBuscar(ctx),
    somar: ferramentaSomar(ctx),
    ver_meses: ferramentaVerMeses(ctx),
    cabe: ferramentaCabe(ctx),
    cadastrar: ferramentaCadastrar(acoes),
    dar_baixa: ferramentaDarBaixa(acoes),
    perguntar: ferramentaPerguntar(ctx),
  };
  return Object.fromEntries(
    Object.entries(ferramentas).map(([nome, f]) => [
      nome,
      { ...f, inputSchema: esquemaEnxuto(f.inputSchema as z.ZodType) },
    ]),
  );
}
