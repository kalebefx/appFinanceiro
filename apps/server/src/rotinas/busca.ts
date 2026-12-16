// A busca no banco fora da esteira: a conferência de hora em hora do agendador e o "Atualizar agora"
// (RF44, RF59, RF66; design, seção 5.7). A esteira em si é o `buscarNoBanco`.
import { hojeEmSaoPaulo, mesDe } from '@appfinanceiro/core';
import { ErroPluggy, type ClientePluggy, type ContaPluggy, type ItemPluggy } from '../banco/cliente';
import { comecarBusca, ultimaBuscaOk } from '../banco/esteira/buscar';
import { perguntarUmaVez } from '../banco/esteira/pergunta';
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
  const conexoes = db.$client
    .prepare(
      'SELECT id, item_id_pluggy, banco_nome FROM conexao_pluggy WHERE excluido_em IS NULL ORDER BY id',
    )
    .all() as Conexao[];

  let atualizou = false;
  const contasNovas: { conexao: Conexao; conta: ContaPluggy }[] = [];
  for (const conexao of conexoes) {
    const item = await daPluggy(conexao, () => cfg.pluggy.item(conexao.item_id_pluggy));
    if (!item) continue;
    gravarItem(db, conexao.id, item);
    const nova = item.ultima_atualizacao_em;
    // Lida a cada conexão, depois de esperar a Pluggy: um "Atualizar agora" que terminou nesse meio conta.
    const ultimaOk = ultimaBuscaOk(db);
    if (nova === null || (ultimaOk !== null && nova <= ultimaOk)) continue;
    atualizou = true;
    const contas = await daPluggy(conexao, () => cfg.pluggy.contas(conexao.item_id_pluggy));
    for (const conta of contas ?? []) contasNovas.push({ conexao, conta });
  }
  if (!atualizou) return;

  let busca: ReturnType<typeof rodarBusca>;
  try {
    busca = rodarBusca(db, cfg, agora, 'agenda');
  } catch (erro) {
    // A pessoa tocou em "Atualizar agora" um pouco antes: essa busca já traz o que a Pluggy tem.
    if (erro instanceof ErroApi && erro.codigo === 'CONFLITO') return;
    throw erro;
  }
  avisarContasNovas(db, contasNovas, busca.execucao_id, agora);
  await busca.terminou;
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
 * o que a põe para dentro. A revisão avisa uma vez por conta, antes de a busca terminar e a revisão rodar.
 */
function avisarContasNovas(
  db: Banco,
  contas: { conexao: Conexao; conta: ContaPluggy }[],
  execucaoId: number,
  agora: Date,
): void {
  const conhecida = db.$client.prepare('SELECT 1 FROM conta_banco WHERE conta_id_pluggy = ?');
  for (const { conexao, conta } of contas) {
    if (conhecida.get(conta.id)) continue;
    perguntarUmaVez(
      db,
      {
        tipo: 'aviso',
        texto: `O ${conexao.banco_nome} mandou uma conta nova, ${conta.nome}. Para ela entrar, desligue e ligue o banco de novo.`,
        opcoes: ['Ok'],
        chave: `conta_nova:${conta.id}`,
        mes: mesDe(hojeEmSaoPaulo(agora)),
      },
      execucaoId,
    );
  }
}
