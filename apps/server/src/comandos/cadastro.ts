// Comandos de cadastro (docs/api.md, bloco 5): criar, editar e excluir, iguais para entradas,
// contas fixas e categorias. Cada recurso diz só o que é dele: a tabela, os esquemas e os extras.
import { type Data, mesDe } from '@appfinanceiro/core';
import { z } from 'zod';
import type { Banco } from '../db/abrir';
import { ErroApi, erroDeValidacao } from '../erros';
import { mascararCartao, temInvisivel } from '../texto';
import type { Comando, Linha, NomeTabela, Registro } from './executar';

// ---- Pedaços dos esquemas, com a mensagem escrita para a pessoa ----

/**
 * O maior valor de um item: R$ 90 bilhões. Não é teto de produto (decisão de 14/12/2026: sem teto de
 * valor), é o limite técnico: com ele, a soma de um mês só sai do inteiro exato do JavaScript com mais
 * de mil itens nesse tamanho. Se sair, o packages/core dá erro, nunca um número errado.
 */
export const MAXIMO_CENTAVOS = 9_000_000_000_000;
const ACIMA_DO_MAXIMO = 'use no máximo R$ 90 bilhões';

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

/** O tamanho de um nome ou de uma descrição. */
export const MAXIMO_DE_LETRAS = 200;

/**
 * O texto livre de todo comando: descrição, nome, apelido. O número de cartão digitado ali vira `****` antes de
 * gravar (RF16), como no chat; vem depois do `refine`, para o que não aparece ser recusado, e não tirado calado.
 */
export const texto = z
  .string({ error: 'escreva um texto' })
  .trim()
  .min(1, 'não pode ficar vazio')
  .max(MAXIMO_DE_LETRAS, 'use no máximo 200 letras')
  .refine((t) => !temInvisivel(t), 'tire os caracteres invisíveis, como a quebra de linha')
  .overwrite(mascararCartao);

/** Até onde uma data ou um mês pode ir: 10 anos antes ou depois de hoje, o mesmo alcance do GET /meses. */
export const ALCANCE_EM_MESES = 120;

function numeroDoMes(m: string): number {
  return Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1;
}

/** O mês (ou o mês da data) fica a mais de 10 anos de hoje? */
export function foraDoAlcance(dataOuMes: string, hoje: Data): boolean {
  return Math.abs(numeroDoMes(dataOuMes) - numeroDoMes(mesDe(hoje))) > ALCANCE_EM_MESES;
}

/** `VALIDACAO` no campo quando a data (ou o mês) fica a mais de 10 anos de hoje: 0000-01-01, 9999-12-31. */
export function conferirAlcance(campo: string, dataOuMes: string | undefined, hoje: Data): void {
  if (dataOuMes !== undefined && foraDoAlcance(dataOuMes, hoje)) {
    throw new ErroApi('VALIDACAO', 'Algum dado não está certo. Confira os campos.', {
      [campo]: 'use uma data até 10 anos antes ou depois de hoje',
    });
  }
}

/** "03/2027", para as mensagens. */
export function mesEscrito(m: string): string {
  const [ano, numero] = m.split('-');
  return `${numero ?? ''}/${ano ?? ''}`;
}

export const simNao = z.union([z.literal(0), z.literal(1)], { error: 'use 1 para sim e 0 para não' });

export const soDigitos = z
  .string({ error: 'escreva só os números' })
  .regex(/^\d+$/, 'escreva só os números, sem ponto nem traço');

/**
 * O número do cartão (e de conta) nunca é aceito nem gravado (RF16; restrições da S02). Um campo com
 * "numero" ou "number" no nome dá `VALIDACAO`, em vez de ser jogado fora calado; `permitidos` são os
 * campos de verdade, como o `numero_parcelas`.
 */
export function semNumeroDeCartao<T>(
  esquema: z.ZodType<T>,
  permitidos: readonly string[] = [],
): z.ZodType<T> {
  return z
    .unknown()
    .superRefine((corpo, ctx) => {
      if (corpo === null || typeof corpo !== 'object' || Array.isArray(corpo)) return;
      for (const campo of Object.keys(corpo)) {
        if (/numero|number/i.test(campo) && !permitidos.includes(campo)) {
          ctx.addIssue({
            code: 'custom',
            path: [campo],
            message: 'o número do cartão nunca é guardado: use só o apelido',
          });
        }
      }
    })
    .pipe(esquema);
}

export function umDe<const T extends readonly [string, ...string[]]>(valores: T) {
  return z.enum(valores, { error: `escolha um de: ${valores.join(', ')}` });
}

// ---- A definição de um cadastro ----

/** Contexto de cada pedido: o carimbo de agora, o dia e o mês de hoje em São Paulo. */
export interface Momento {
  agora: string;
  hoje: Data;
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
  colunaNoLancamento:
    | 'entrada_id'
    | 'conta_fixa_id'
    | 'categoria_id'
    | 'cartao_id'
    | 'compra_parcelada_id'
    | 'divida_id'
    | 'valor_a_receber_id'
    | 'desejo_id'
    | 'conta_futura_id';
  /**
   * Itens que nunca são apagados de vez, mesmo sem lançamento (ex.: as categorias de começo, com `codigo`,
   * ou o cartão com compra parcelada ligada).
   */
  soMarcarExcluido?: (linha: Linha, tx: Banco) => boolean;
  /** O que o item solta ao ser só marcado como excluído (ex.: a conta do banco do cartão). */
  aoMarcarExcluido?: Linha;
  /** A ordem da lista. */
  ordem: string;
  /** Completa a linha antes de gravar (valores padrão que dependem do banco). */
  completar?: (linha: T, tx: Banco, momento: Momento) => Linha;
  /**
   * Edição que não é só copiar os campos (ex.: a compra parcelada, que recalcula as parcelas): recebe o
   * item gravado e os campos que vieram, e devolve as colunas a mudar. Sem ela, vale a edição padrão.
   */
  editar?: (atual: Linha, campos: Edicao<T>, tx: Banco, momento: Momento) => Linha;
  /** O que mais muda junto, no mesmo comando, depois de editar (ex.: o mês dos gastos do cartão). */
  depoisDeEditar?: (reg: Registro, antes: Linha, depois: Linha, tx: Banco) => void;
  /** Confere o que só o banco sabe (ex.: nome repetido); `id` é o do próprio item ao editar. */
  conferir?: (linha: Linha, tx: Banco, id: number | null) => void;
  /**
   * O que mais muda junto ao excluir, no mesmo comando, depois de apagar ou marcar (ex.: o desejo da compra
   * parcelada volta a ser planejado). `antes` é o item como estava.
   */
  depoisDeExcluir?: (reg: Registro, antes: Linha, tx: Banco) => void;
  /** O que mais nasce junto, no mesmo comando (ex.: o status da conta fixa). */
  aoCriar?: (reg: Registro, id: number, momento: Momento, entrada: T, tx: Banco) => void;
  /** Antes de apagar ou marcar: o que aponta para ele e o banco não deixaria órfão. */
  antesDeExcluir?: (reg: Registro, atual: Linha, tx: Banco) => void;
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

/** O nome do item no registro de operações: `nome`, o `apelido` do cartão ou a `descricao` da compra. */
function nomeDe(linha: Linha): string {
  const nome = linha['nome'] ?? linha['apelido'] ?? linha['descricao'];
  return typeof nome === 'string' ? nome : '';
}

/**
 * Excluir uma entrada ou conta fixa citada por uma pergunta da revisão ("R$ 131: é a Luz?"). A respondida é história e
 * aponta para o cadastro, que então só ganha `excluido_em`. A aberta sai junto, no mesmo comando: perguntaria por algo
 * que a pessoa já tirou, e o lançamento dela volta a contar no dia a dia.
 */
export function excluirComPerguntas(
  coluna: 'entrada_id' | 'conta_fixa_id',
): Required<Pick<DefinicaoCadastro<object>, 'soMarcarExcluido' | 'depoisDeExcluir'>> {
  return {
    soMarcarExcluido: (linha, tx) =>
      tx.$client.prepare(`SELECT 1 FROM pergunta WHERE ${coluna} = ? LIMIT 1`).get(linha['id']) !== undefined,
    depoisDeExcluir(reg, antes, tx) {
      const abertas = tx.$client
        .prepare(`SELECT id FROM pergunta WHERE ${coluna} = ? AND resposta IS NULL ORDER BY id`)
        .pluck()
        .all(antes['id']) as number[];
      for (const id of abertas) reg.apagar('pergunta', id);
    },
  };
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
      const linha = def.completar ? def.completar(entrada, tx, momento) : (entrada as Linha);
      def.conferir?.(linha, tx, null);
      const id = reg.inserir(def.tabela, linha);
      def.aoCriar?.(reg, id, momento, entrada, tx);
      const item = itemParaApi(def, tx, itemAtivo(tx, def.tabela, id));
      return { descricao: `Cadastrou ${def.oQue} ${nomeDe(item)}`, resultado: item };
    },
  };
}

export function comandoEditar<T extends object>(
  def: DefinicaoCadastro<T>,
  id: number,
  momento: Momento,
): Comando<Edicao<T>, Linha> {
  return {
    nome: `editar_${def.tabela}`,
    alvo: id,
    esquema: def.esquemaEditar,
    executar(reg, campos, tx) {
      const mudancas = Object.fromEntries(Object.entries(campos).filter(([, v]) => v !== undefined));
      if (Object.keys(mudancas).length === 0) {
        throw new ErroApi('VALIDACAO', 'Nada para mudar. Mande ao menos um campo.');
      }
      const atual = itemAtivo(tx, def.tabela, id);
      let colunas: Linha = mudancas;
      if (def.editar) {
        colunas = def.editar(atual, campos, tx, momento);
      } else {
        // O item inteiro, como vai ficar, passa pelas mesmas travas do cadastro (ex.: a janela).
        const inteiro = def.esquemaCriar.safeParse({ ...atual, ...mudancas });
        if (!inteiro.success) throw erroDeValidacao(inteiro.error);
      }
      def.conferir?.({ ...atual, ...colunas }, tx, id);

      reg.atualizar(def.tabela, id, colunas);
      def.depoisDeEditar?.(reg, atual, itemAtivo(tx, def.tabela, id), tx);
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
    alvo: id,
    esquema: z.object({}),
    executar(reg, _entrada, tx) {
      const atual = lerItem(tx, def.tabela, id);
      if (!atual) throw new ErroApi('NAO_ENCONTRADO', 'Não achei esse item. Ele pode ter sido apagado.');
      if (atual['excluido_em'] !== null) throw new ErroApi('CONFLITO', 'Esse item já foi excluído.');

      const ligado = tx.$client
        .prepare(`SELECT 1 FROM lancamento WHERE "${def.colunaNoLancamento}" = ? LIMIT 1`)
        .get(id);
      const descricao = `Excluiu ${def.oQue} ${nomeDe(atual)}`;
      def.antesDeExcluir?.(reg, atual, tx);
      const soMarcar = Boolean(ligado) || (def.soMarcarExcluido?.(atual, tx) ?? false);
      if (soMarcar) reg.atualizar(def.tabela, id, { excluido_em: momento.agora, ...def.aoMarcarExcluido });
      else reg.apagar(def.tabela, id);
      def.depoisDeExcluir?.(reg, atual, tx);
      const depois = soMarcar ? lerItem(tx, def.tabela, id) : undefined;
      return { descricao, resultado: depois ? itemParaApi(def, tx, depois) : null };
    },
  };
}
