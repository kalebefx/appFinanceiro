// Comandos de cadastro (docs/api.md, bloco 5): criar, editar e excluir, iguais para entradas,
// contas fixas e categorias. Cada recurso diz só o que é dele: a tabela, os esquemas e os extras.
import { z } from 'zod';
import type { Banco } from '../db/abrir';
import { ErroApi, erroDeValidacao } from '../erros';
import type { Comando, Linha, NomeTabela, Registro } from './executar';

// ---- Pedaços dos esquemas, com a mensagem escrita para a pessoa ----

/**
 * O maior valor de um item: R$ 10 milhões. Com o teto, a soma de um mês (e o buraco que passa adiante)
 * nunca sai do inteiro seguro do JavaScript, onde a conta começaria a errar calada e a tela quebraria.
 */
export const MAXIMO_CENTAVOS = 1_000_000_000;
const ACIMA_DO_MAXIMO = 'use no máximo R$ 10 milhões';

/** Dinheiro em centavos inteiros (RN01): R$ 19,90 chega como 1990. */
export const centavos = z
  .number({ error: 'informe o valor em centavos (R$ 19,90 = 1990)' })
  .int('use centavos inteiros (R$ 19,90 = 1990)')
  .positive('precisa ser maior que zero')
  .max(MAXIMO_CENTAVOS, ACIMA_DO_MAXIMO);

export const centavosOuZero = z
  .number({ error: 'informe o valor em centavos (R$ 19,90 = 1990)' })
  .int('use centavos inteiros (R$ 19,90 = 1990)')
  .nonnegative('não pode ser negativo')
  .max(MAXIMO_CENTAVOS, ACIMA_DO_MAXIMO);

export const dia = z
  .number({ error: 'informe um dia de 1 a 31' })
  .int('informe um dia de 1 a 31')
  .min(1, 'informe um dia de 1 a 31')
  .max(31, 'informe um dia de 1 a 31');

export const mes = z
  .string({ error: 'informe o mês como AAAA-MM' })
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'informe o mês como AAAA-MM');

export const data = z.iso.date({ error: 'informe uma data que existe, como AAAA-MM-DD' });

export const texto = z
  .string({ error: 'escreva um texto' })
  .trim()
  .min(1, 'não pode ficar vazio')
  .max(200, 'use no máximo 200 letras');

export const simNao = z.union([z.literal(0), z.literal(1)], { error: 'use 1 para sim e 0 para não' });

export const soDigitos = z
  .string({ error: 'escreva só os números' })
  .regex(/^\d+$/, 'escreva só os números, sem ponto nem traço');

export function umDe<const T extends readonly [string, ...string[]]>(valores: T) {
  return z.enum(valores, { error: `escolha um de: ${valores.join(', ')}` });
}

// ---- A definição de um cadastro ----

/** Contexto de cada pedido: o carimbo de agora e o mês de hoje em São Paulo. */
export interface Momento {
  agora: string;
  mes: string;
}

/** Os campos de uma edição: qualquer um pode faltar. */
export type Edicao<T> = { [K in keyof T]?: T[K] | undefined };

export interface DefinicaoCadastro<T extends object> {
  /** O recurso na rota e no nome do comando: `entradas`, `contas-fixas`, `categorias`. */
  recurso: string;
  tabela: NomeTabela;
  /** Como a operação aparece no registro: "Cadastrou a entrada Salário". */
  oQue: string;
  /** O item inteiro, com as travas que envolvem mais de um campo. Vale ao criar e, somado ao que já está gravado, ao editar. */
  esquemaCriar: z.ZodType<T>;
  /** Os campos que podem mudar, todos opcionais. */
  esquemaEditar: z.ZodType<Edicao<T>>;
  /** A coluna do lançamento que aponta para este cadastro: com lançamento ligado, excluir só marca `excluido_em`. */
  colunaNoLancamento: 'entrada_id' | 'conta_fixa_id' | 'categoria_id';
  /** Itens que nunca são apagados de vez, mesmo sem lançamento (ex.: as categorias de começo, com `codigo`). */
  soMarcarExcluido?: (linha: Linha) => boolean;
  /** A ordem da lista. */
  ordem: string;
  /** Completa a linha antes de gravar (valores padrão que dependem do banco). */
  completar?: (linha: T, tx: Banco) => Linha;
  /** Confere o que só o banco sabe (ex.: nome repetido); `id` é o do próprio item ao editar. */
  conferir?: (linha: Linha, tx: Banco, id: number | null) => void;
  /** O que mais nasce junto, no mesmo comando (ex.: o status da conta fixa). */
  aoCriar?: (reg: Registro, id: number, momento: Momento) => void;
  /** O item como a API devolve (ex.: a entrada com as exceções). */
  paraApi?: (linha: Linha, tx: Banco) => Linha;
}

export function lerItem(tx: Banco, tabela: NomeTabela, id: number): Linha | undefined {
  return tx.$client.prepare(`SELECT * FROM "${tabela}" WHERE id = ?`).get(id) as Linha | undefined;
}

/** O item que a pessoa vê: some quando não existe ou já foi excluído. */
export function itemAtivo(tx: Banco, tabela: NomeTabela, id: number): Linha {
  const linha = lerItem(tx, tabela, id);
  if (!linha || linha['excluido_em'] !== null) {
    throw new ErroApi('NAO_ENCONTRADO', 'Não achei esse item. Ele pode ter sido excluído.');
  }
  return linha;
}

export function itemParaApi<T extends object>(def: DefinicaoCadastro<T>, tx: Banco, linha: Linha): Linha {
  return def.paraApi ? def.paraApi(linha, tx) : linha;
}

export function listar<T extends object>(def: DefinicaoCadastro<T>, tx: Banco): Linha[] {
  const linhas = tx.$client
    .prepare(`SELECT * FROM "${def.tabela}" WHERE excluido_em IS NULL ORDER BY ${def.ordem}`)
    .all() as Linha[];
  return linhas.map((l) => itemParaApi(def, tx, l));
}

function nomeDe(linha: Linha): string {
  return typeof linha['nome'] === 'string' ? linha['nome'] : '';
}

// ---- Os três comandos ----

export function comandoCriar<T extends object>(
  def: DefinicaoCadastro<T>,
  momento: Momento,
): Comando<T, Linha> {
  return {
    nome: `criar_${def.tabela}`,
    esquema: def.esquemaCriar,
    executar(reg, entrada, tx) {
      const linha = def.completar ? def.completar(entrada, tx) : (entrada as Linha);
      def.conferir?.(linha, tx, null);
      const id = reg.inserir(def.tabela, linha);
      def.aoCriar?.(reg, id, momento);
      const item = itemParaApi(def, tx, itemAtivo(tx, def.tabela, id));
      return { descricao: `Cadastrou ${def.oQue} ${nomeDe(item)}`, resultado: item };
    },
  };
}

export function comandoEditar<T extends object>(
  def: DefinicaoCadastro<T>,
  id: number,
): Comando<Edicao<T>, Linha> {
  return {
    nome: `editar_${def.tabela}`,
    esquema: def.esquemaEditar,
    executar(reg, campos, tx) {
      const mudancas = Object.fromEntries(Object.entries(campos).filter(([, v]) => v !== undefined));
      if (Object.keys(mudancas).length === 0) {
        throw new ErroApi('VALIDACAO', 'Nada para mudar. Mande ao menos um campo.');
      }
      const atual = itemAtivo(tx, def.tabela, id);
      // O item inteiro, como vai ficar, passa pelas mesmas travas do cadastro (ex.: a janela).
      const inteiro = def.esquemaCriar.safeParse({ ...atual, ...mudancas });
      if (!inteiro.success) throw erroDeValidacao(inteiro.error);
      def.conferir?.({ ...atual, ...mudancas }, tx, id);

      reg.atualizar(def.tabela, id, mudancas);
      const item = itemParaApi(def, tx, itemAtivo(tx, def.tabela, id));
      return { descricao: `Editou ${def.oQue} ${nomeDe(item)}`, resultado: item };
    },
  };
}

/**
 * Excluir (modelo de dados, bloco 1, item 4): com lançamento ligado, o item ganha `excluido_em` e sai
 * das telas e da conta; sem, é apagado com o que depende dele (o Registro anota tudo para o Desfazer).
 */
export function comandoExcluir<T extends object>(
  def: DefinicaoCadastro<T>,
  id: number,
  momento: Momento,
): Comando<Record<string, never>, Linha | null> {
  return {
    nome: `excluir_${def.tabela}`,
    esquema: z.object({}),
    executar(reg, _entrada, tx) {
      const atual = lerItem(tx, def.tabela, id);
      if (!atual) throw new ErroApi('NAO_ENCONTRADO', 'Não achei esse item. Ele pode ter sido apagado.');
      if (atual['excluido_em'] !== null) throw new ErroApi('CONFLITO', 'Esse item já foi excluído.');

      const ligado = tx.$client
        .prepare(`SELECT 1 FROM lancamento WHERE "${def.colunaNoLancamento}" = ? LIMIT 1`)
        .get(id);
      const descricao = `Excluiu ${def.oQue} ${nomeDe(atual)}`;
      if (ligado || def.soMarcarExcluido?.(atual)) {
        reg.atualizar(def.tabela, id, { excluido_em: momento.agora });
        return { descricao, resultado: itemParaApi(def, tx, lerItem(tx, def.tabela, id) ?? atual) };
      }
      reg.apagar(def.tabela, id);
      return { descricao, resultado: null };
    },
  };
}
