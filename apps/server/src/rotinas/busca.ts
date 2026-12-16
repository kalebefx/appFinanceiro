// A busca no banco fora da esteira: a conferência de hora em hora do agendador e o "Atualizar agora"
// (RF44, RF59, RF66; design, seção 5.7). A esteira em si é o `buscarNoBanco`.
import { hojeEmSaoPaulo, mesDe } from '@appfinanceiro/core';
import { z } from 'zod';
import { ErroPluggy, type ClientePluggy, type ItemPluggy } from '../banco/cliente';
import { comecarBusca, ultimaBuscaOk } from '../banco/esteira/buscar';
import { mes } from '../comandos/cadastro';
import { executarComando, type Comando } from '../comandos/executar';
import type { Banco } from '../db/abrir';
import { ErroApi } from '../erros';

export interface ConfigBusca {
  pluggy: ClientePluggy;
  /** Roda depois de cada busca, com ou sem erro: é onde a revisão do dia entra (Tarefa 10). */
  aoTerminarBusca?: () => Promise<void>;
}

interface Conexao {
  id: number;
  item_id_pluggy: string;
  banco_nome: string;
}

/**
 * Abre a busca agora (ou dá `CONFLITO`, se já houver uma rodando) e devolve o `execucao_id`; a busca e o
 * `aoTerminarBusca` seguem por trás. O `terminou` nunca rejeita: o erro da busca fica na `execucao`, o do
 * gancho, no log.
 */
export function rodarBusca(
  db: Banco,
  cfg: ConfigBusca,
  agora: Date,
  gatilho: 'agenda' | 'pessoa',
): { execucao_id: number; terminou: Promise<void> } {
  const busca = comecarBusca(db, cfg.pluggy, agora, gatilho);
  const terminou = busca.terminou
    .then(() => cfg.aoTerminarBusca?.())
    .catch((erro: unknown) => console.error(`Depois da busca ${busca.execucao_id}: ${String(erro)}`));
  return { execucao_id: busca.execucao_id, terminou };
}

/**
 * De hora em hora (RF66): lê o item de cada conexão e grava o que a Pluggy diz dele (status, última
 * atualização, vencimento da autorização). Se alguma atualizou depois da última busca que deu certo, busca.
 * A Pluggy fora aqui só vai para o log: sem busca boa, o aviso de 30 horas aparece no app (RNF11).
 */
export async function conferirBanco(db: Banco, cfg: ConfigBusca, agora: Date): Promise<void> {
  const ultimaOk = ultimaBuscaOk(db);
  const conexoes = db.$client
    .prepare(
      'SELECT id, item_id_pluggy, banco_nome FROM conexao_pluggy WHERE excluido_em IS NULL ORDER BY id',
    )
    .all() as Conexao[];

  let atualizou = false;
  for (const conexao of conexoes) {
    const item = await daPluggy(conexao, () => cfg.pluggy.item(conexao.item_id_pluggy));
    if (!item) continue;
    gravarItem(db, conexao.id, item);
    const nova = item.ultima_atualizacao_em;
    if (nova === null || (ultimaOk !== null && nova <= ultimaOk)) continue;
    atualizou = true;
    await avisarContasNovas(db, cfg.pluggy, conexao, agora);
  }
  if (!atualizou) return;

  try {
    await rodarBusca(db, cfg, agora, 'agenda').terminou;
  } catch (erro) {
    // A pessoa tocou em "Atualizar agora" um pouco antes: essa busca já traz o que a Pluggy tem.
    if (erro instanceof ErroApi && erro.codigo === 'CONFLITO') return;
    throw erro;
  }
}

/** O dado da Pluggy sobre o item, não da pessoa: gravado direto, como o saldo, sem operação a cada hora. */
function gravarItem(db: Banco, conexaoId: number, item: ItemPluggy): void {
  db.$client
    .prepare(
      `UPDATE conexao_pluggy SET status_pluggy = ?, ultima_atualizacao_pluggy_em = ?, autorizacao_vence_em = ?
       WHERE id = ?`,
    )
    .run(item.status, item.ultima_atualizacao_em, item.autorizacao_vence_em, conexaoId);
}

/** Só o motivo vai para o log: nada de chave, valor ou descrição (docs/seguranca-e-operacao.md, bloco 4). */
async function daPluggy<T>(conexao: Conexao, pedido: () => Promise<T>): Promise<T | null> {
  try {
    return await pedido();
  } catch (erro) {
    if (!(erro instanceof ErroPluggy)) throw erro;
    console.error(`Conferência do banco ${conexao.id}: Pluggy ${erro.motivo}.`);
    return null;
  }
}

/**
 * Uma conta que a Pluggy passou a mandar depois de o banco ser ligado não é lida pela busca: ligar de novo é
 * o que a põe para dentro. A revisão avisa uma vez por conta.
 */
async function avisarContasNovas(db: Banco, pluggy: ClientePluggy, conexao: Conexao, agora: Date) {
  const contas = await daPluggy(conexao, () => pluggy.contas(conexao.item_id_pluggy));
  if (!contas) return;
  const conhecida = db.$client.prepare('SELECT 1 FROM conta_banco WHERE conta_id_pluggy = ?');
  const jaAvisou = db.$client.prepare('SELECT 1 FROM pergunta WHERE chave = ?');
  for (const conta of contas) {
    if (conhecida.get(conta.id) || jaAvisou.get(chaveDaContaNova(conta.id))) continue;
    executarComando(
      db,
      comandoAvisarContaNova,
      {
        conta_id_pluggy: conta.id,
        banco: conexao.banco_nome,
        nome: conta.nome,
        mes: mesDe(hojeEmSaoPaulo(agora)),
      },
      { chave: `agenda:${chaveDaContaNova(conta.id)}`, quem: 'busca' },
    );
  }
}

const chaveDaContaNova = (contaIdPluggy: string) => `conta_nova:${contaIdPluggy}`;

const comandoAvisarContaNova: Comando<
  { conta_id_pluggy: string; banco: string; nome: string; mes: string },
  null
> = {
  nome: 'avisar_conta_nova',
  esquema: z.object({ conta_id_pluggy: z.string(), banco: z.string(), nome: z.string(), mes }),
  executar(reg, { conta_id_pluggy, banco, nome, mes }) {
    reg.inserir('pergunta', {
      tipo: 'aviso',
      texto: `O ${banco} mandou uma conta nova, ${nome}. Para ela entrar, desligue e ligue o banco de novo.`,
      opcoes_json: JSON.stringify(['Ok']),
      chave: chaveDaContaNova(conta_id_pluggy),
      mes,
      criada_por: 'busca',
    });
    return { descricao: `Avisou da conta nova ${nome} do ${banco}`, resultado: null };
  },
};
