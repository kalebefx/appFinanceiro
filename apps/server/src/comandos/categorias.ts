// Categorias (RF10, RNF12): as 8 de começo vêm da migração, com `codigo`; a pessoa pode criar mais.
// O `codigo` é só das 8 de começo (tradução da Pluggy), então não entra pela API.
import { z } from 'zod';
import type { Banco } from '../db/abrir';
import { TIPOS_CATEGORIA } from '../db/schema';
import { ErroApi } from '../erros';
import { texto, umDe, type DefinicaoCadastro } from './cadastro';

const ordem = z
  .number({ error: 'informe a posição na lista' })
  .int('informe a posição na lista')
  .nonnegative('informe a posição na lista');

const campos = z.object({
  nome: texto,
  tipo: umDe(TIPOS_CATEGORIA),
  ordem: ordem.optional(),
});

export type Categoria = z.infer<typeof campos>;

function proximaOrdem(tx: Banco): number {
  const { maior } = tx.$client.prepare('SELECT max(ordem) AS maior FROM categoria').get() as {
    maior: number | null;
  };
  return maior === null ? 0 : maior + 1;
}

export const cadastroCategorias: DefinicaoCadastro<Categoria> = {
  recurso: 'categorias',
  tabela: 'categoria',
  oQue: 'a categoria',
  esquemaCriar: campos,
  // O tipo não muda depois de criada: os gastos já lançados nela continuam gastos.
  esquemaEditar: campos.pick({ nome: true, ordem: true }).partial(),
  colunaNoLancamento: 'categoria_id',
  ordem: 'ordem, id',
  // As 8 de começo guardam o `codigo` da tradução da Pluggy: excluídas, só saem da lista.
  soMarcarExcluido: (linha) => linha['codigo'] !== null,
  completar: (c, tx) => ({ ...c, ordem: c.ordem ?? proximaOrdem(tx) }),
  conferir(linha, tx, id) {
    // O banco também trava (índice único entre as não excluídas); aqui o erro sai com o campo.
    const repetida = tx.$client
      .prepare('SELECT id FROM categoria WHERE nome = ? AND excluido_em IS NULL AND id IS NOT ?')
      .get(linha['nome'], id);
    if (repetida) {
      throw new ErroApi('VALIDACAO', 'Já existe uma categoria com esse nome.', {
        nome: 'já existe uma categoria com esse nome',
      });
    }
  },
};
