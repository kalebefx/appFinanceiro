// Ligar e desligar um banco do Meu Pluggy (docs/api.md, bloco 6; RF45, RF65). O que a Pluggy diz é lido
// pela rota antes do comando; o comando grava a conexão e as contas de uma vez, com Desfazer.
import type { Data } from '@appfinanceiro/core';
import { z } from 'zod';
import type { ContaPluggy, ItemPluggy } from '../banco/cliente';
import type { Banco } from '../db/abrir';
import { ErroApi } from '../erros';
import { conferirAlcance, data, type Momento } from './cadastro';
import type { Comando, Linha } from './executar';

/** O que a Pluggy mandou sobre o item, lido antes do comando. */
export interface DadosDoItem {
  item: ItemPluggy;
  contas: ContaPluggy[];
  documento: string | null;
}

export const esquemaLigar = z.object({
  item_id_pluggy: z
    .string({ error: 'cole o id do banco copiado do Meu Pluggy' })
    .trim()
    .min(1, 'cole o id do banco copiado do Meu Pluggy')
    .max(100, 'use no máximo 100 letras')
    .regex(/^[A-Za-z0-9-]+$/, 'cole só o id, com letras, números e traços'),
  data_inicio: data.optional(),
});

export type PedidoLigar = z.infer<typeof esquemaLigar>;

/** RF45: sem data, os lançamentos entram desde o dia 1 do mês de hoje. Data depois de hoje não vale. */
export function dataDeInicio(pedido: PedidoLigar, hoje: Data): Data {
  const escolhida = pedido.data_inicio;
  if (escolhida === undefined) return `${hoje.slice(0, 7)}-01`;
  conferirAlcance('data_inicio', escolhida, hoje);
  if (escolhida > hoje) {
    throw new ErroApi('VALIDACAO', 'Algum dado não está certo. Confira os campos.', {
      data_inicio: 'use uma data até hoje',
    });
  }
  return escolhida;
}

const JA_LIGADO = 'Esse banco já está ligado.';

/** A conexão ativa com este id do item, se houver. */
export function conexaoPeloItem(tx: Banco, itemId: string): Linha | undefined {
  return tx.$client.prepare('SELECT * FROM conexao_pluggy WHERE item_id_pluggy = ?').get(itemId) as
    Linha | undefined;
}

export function comandoLigarBanco(
  dados: DadosDoItem,
  hoje: Data,
  momento: Momento,
): Comando<PedidoLigar, Linha> {
  return {
    nome: 'ligar_banco',
    esquema: esquemaLigar,
    executar(reg, pedido, tx) {
      const campos = {
        item_id_pluggy: pedido.item_id_pluggy,
        banco_nome: dados.item.banco_nome,
        status_pluggy: dados.item.status,
        ultima_atualizacao_pluggy_em: dados.item.ultima_atualizacao_em,
        autorizacao_vence_em: dados.item.autorizacao_vence_em,
        data_inicio: dataDeInicio(pedido, hoje),
        documento_titular: dados.documento,
      };

      // Conferido de novo aqui dentro: dois pedidos ao mesmo tempo não ligam o mesmo banco duas vezes.
      const existente = conexaoPeloItem(tx, pedido.item_id_pluggy);
      if (existente && existente['excluido_em'] === null) throw new ErroApi('CONFLITO', JA_LIGADO);

      // Religar um banco desligado volta a mesma conexão: o bruto de antes continua ligado a ela.
      let conexaoId: number;
      if (existente) {
        conexaoId = Number(existente['id']);
        reg.atualizar('conexao_pluggy', conexaoId, { ...campos, excluido_em: null });
      } else {
        conexaoId = reg.inserir('conexao_pluggy', { criado_em: momento.agora, ...campos });
      }

      for (const conta of dados.contas) {
        const daConta = {
          conexao_id: conexaoId,
          tipo: conta.tipo,
          nome: conta.nome,
          saldo_centavos: conta.saldo_centavos,
          saldo_em: momento.agora,
          // Religada, a conta relê desde a data de início nova: a primeira busca refaz o saldo inicial.
          saldo_inicial_centavos: null,
        };
        const jaTinha = tx.$client
          .prepare('SELECT id, conexao_id, excluido_em FROM conta_banco WHERE conta_id_pluggy = ?')
          .get(conta.id) as { id: number; conexao_id: number; excluido_em: string | null } | undefined;
        // Uma conta só tem um banco: a de outra conexão ligada não muda de dono calada.
        if (jaTinha && jaTinha.conexao_id !== conexaoId && jaTinha.excluido_em === null) {
          throw new ErroApi('CONFLITO', 'Uma conta desse banco já está ligada por outra conexão.');
        }
        if (jaTinha) {
          reg.atualizar('conta_banco', jaTinha.id, { ...daConta, excluido_em: null });
        } else {
          reg.inserir('conta_banco', { criado_em: momento.agora, conta_id_pluggy: conta.id, ...daConta });
        }
      }

      return {
        descricao: `Ligou o banco ${dados.item.banco_nome}`,
        resultado: conexaoParaApi(tx, conexaoId),
      };
    },
  };
}

/** Desligar (RF65, RNF08): a conexão e as contas ganham `excluido_em`; o bruto e os lançamentos ficam. */
export function comandoDesligarBanco(id: number, momento: Momento): Comando<Record<string, never>, null> {
  return {
    nome: 'desligar_banco',
    alvo: id,
    esquema: z.object({}),
    executar(reg, _entrada, tx) {
      const conexao = conexaoAtiva(tx, id);
      reg.atualizar('conexao_pluggy', id, { excluido_em: momento.agora });
      const contas = tx.$client
        .prepare('SELECT id FROM conta_banco WHERE conexao_id = ? AND excluido_em IS NULL ORDER BY id')
        .all(id) as { id: number }[];
      for (const conta of contas) reg.atualizar('conta_banco', conta.id, { excluido_em: momento.agora });
      return { descricao: `Desligou o banco ${String(conexao['banco_nome'])}`, resultado: null };
    },
  };
}

/** A conexão ligada (não desligada) com esse id; senão, `NAO_ENCONTRADO`. */
export function conexaoAtiva(tx: Banco, id: number): Linha {
  const linha = tx.$client
    .prepare('SELECT * FROM conexao_pluggy WHERE id = ? AND excluido_em IS NULL')
    .get(id) as Linha | undefined;
  if (!linha) throw new ErroApi('NAO_ENCONTRADO', 'Não achei esse banco.');
  return linha;
}

/**
 * A conexão como a API mostra (GET /banco): sem o documento do titular, com as contas ligadas
 * e a última busca. A `execucao` não é por conexão: a última busca vale para todos os bancos.
 */
export function conexaoParaApi(tx: Banco, id: number): Linha {
  const c = conexaoAtiva(tx, id);
  const contas = tx.$client
    .prepare(
      `SELECT id, tipo, nome, saldo_centavos, saldo_em FROM conta_banco
       WHERE conexao_id = ? AND excluido_em IS NULL ORDER BY id`,
    )
    .all(id);
  const ultimaBusca =
    (tx.$client
      .prepare(
        `SELECT inicio_em, resultado, erro FROM execucao WHERE rotina = 'busca'
         ORDER BY inicio_em DESC, id DESC LIMIT 1`,
      )
      .get() as Linha | undefined) ?? null;
  return {
    id: c['id'],
    banco_nome: c['banco_nome'],
    status_pluggy: c['status_pluggy'],
    ultima_atualizacao_pluggy_em: c['ultima_atualizacao_pluggy_em'],
    autorizacao_vence_em: c['autorizacao_vence_em'],
    data_inicio: c['data_inicio'],
    contas,
    ultima_busca: ultimaBusca,
  };
}

export function listarConexoes(tx: Banco): Linha[] {
  const ids = tx.$client
    .prepare('SELECT id FROM conexao_pluggy WHERE excluido_em IS NULL ORDER BY id')
    .all() as { id: number }[];
  return ids.map(({ id }) => conexaoParaApi(tx, id));
}
