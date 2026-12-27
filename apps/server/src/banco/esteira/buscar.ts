// A busca no banco (design, seção 5.7): lê tudo da Pluggy primeiro, fora da transação, e depois roda os passos
// de cada lançamento numa transação só. Ou tudo entra, ou nada entra. Cada decisão é um comando com
// quem = busca, que roda dentro da transação da busca como savepoint: um comando que falha volta a busca inteira.
// A busca nunca derruba o servidor e nunca falha calada: o erro fica na `execucao` (`falhou`), que vira aviso.
import { hojeEmSaoPaulo, type Data } from '@appfinanceiro/core';
import type { ClientePluggy, ContaPluggy, LancamentoPluggy } from '../cliente';
import type { Banco } from '../../db/abrir';
import { ErroApi } from '../../erros';
import { atualizarSaldo, gravarBrutos, type ContaDaBusca } from './bruto';
import { inicioDaFaturaAberta, maiorData, menorData, somarDias } from './datas';
import { comprasQueEsperavam, passarNoCartao } from './cartao';
import { carregarConhecidos } from './conhecidos';
import { ligarPagamentosDeFatura } from './fatura';
import { interpretar } from './interpretar';
import { ligarParcelas } from './parcelas';
import { perguntarEntradasAtrasadas } from './atrasadas';
import { perguntarContasSumidas } from './sumidas';
import { avisarPulados } from './pulados';
import { avisarCertoQueNaoVeio, reconhecerQuemPagou } from './a-receber';
import { avisarDiaADiaLonge } from './dia-a-dia-longe';
import { perguntarContasNovas } from './fixa-nova';
import { avisarGuardadoLonge } from './guardado-longe';
import { juntarRepetidos } from './repetidos';
import { aplicarRegras } from './regras';
import { conferirSaldo } from './saldo';
import { marcarSumidos } from './sumiu';
import { separarTransferencias } from './transferencia';
import { corrigirValores, trazerDeVolta } from './voltou';

/** RN22: a busca relê pelo menos os últimos 7 dias. */
const DIAS_RELIDOS = 7;

// O erro guardado na execução e no log. Nunca leva valor nem descrição de lançamento (seguranca-e-operacao, bloco 4).
const TAMANHO_DO_ERRO = 500;

const JA_RODANDO = 'Já tem uma busca no banco rodando. Espere ela terminar.';

interface ContaLida {
  conta: ContaDaBusca;
  saldo: number | null;
  desde: Data;
  janela: Data;
  lancamentos: LancamentoPluggy[];
}

export async function buscarNoBanco(
  db: Banco,
  pluggy: ClientePluggy,
  agora: Date,
  gatilho: 'agenda' | 'pessoa',
): Promise<{ execucao_id: number; novos: number }> {
  const busca = comecarBusca(db, pluggy, agora, gatilho);
  return { execucao_id: busca.execucao_id, novos: await busca.terminou };
}

/**
 * Abre a execução na hora (ou dá `CONFLITO`, se já houver uma busca rodando) e devolve a busca andando:
 * o "Atualizar agora" responde com o `execucao_id` sem esperar a Pluggy. O `terminou` nunca rejeita.
 */
export function comecarBusca(
  db: Banco,
  pluggy: ClientePluggy,
  agora: Date,
  gatilho: 'agenda' | 'pessoa',
): { execucao_id: number; terminou: Promise<number> } {
  // Antes de abrir a execução nova: a última busca que deu certo diz de onde reler.
  const ultimaOk = ultimaBuscaOk(db);
  const execucaoId = abrirExecucao(db, gatilho, agora);
  return { execucao_id: execucaoId, terminou: terminarBusca(db, pluggy, agora, execucaoId, ultimaOk) };
}

async function terminarBusca(
  db: Banco,
  pluggy: ClientePluggy,
  agora: Date,
  execucaoId: number,
  ultimaOk: string | null,
): Promise<number> {
  try {
    const lidas = await lerDaPluggy(db, pluggy, agora, ultimaOk);
    const novos = db.$client.transaction(() => processar(db, lidas, execucaoId, agora.toISOString()))();
    fecharExecucao(db, execucaoId, agora, novos > 0 ? 'ok' : 'sem_novidade', null, novos);
    return novos;
  } catch (erro) {
    const motivo = (erro instanceof Error ? erro.message : String(erro)).trim().slice(0, TAMANHO_DO_ERRO);
    console.error(`Busca no banco ${execucaoId} falhou: ${motivo}`);
    try {
      fecharExecucao(db, execucaoId, agora, 'falhou', motivo || 'erro sem mensagem', null);
    } catch (erroAoFechar) {
      // Nem gravar a falha deu certo (disco cheio, banco travado): fica no log, e a busca não derruba ninguém.
      console.error(`Busca no banco ${execucaoId}: não gravou a falha: ${String(erroAoFechar)}`);
    }
    return 0;
  }
}

/** Passo 1 a 6, dentro da transação. Devolve quantos lançamentos novos entraram. */
function processar(db: Banco, lidas: ContaLida[], execucaoId: number, agora: string): number {
  const conhecidos = carregarConhecidos(db);
  const brutosDaBusca: number[] = [];
  let novos = 0;
  for (const lida of lidas) {
    if (lida.saldo !== null) atualizarSaldo(db, lida.conta.id, lida.saldo, agora);
    const gravados = gravarBrutos(db, lida.conta, lida.lancamentos, execucaoId, agora);
    avisarPulados(db, lida.conta, gravados.pulados, execucaoId, agora);
    trazerDeVolta(db, gravados.voltaram, execucaoId);
    corrigirValores(db, gravados.mudados, execucaoId);
    novos += interpretar(db, gravados.novos, execucaoId);
    // Juntar antes de marcar o que sumiu: o pendente que voltou confirmado é juntado, não "sumiu".
    // E antes do cartão, da transferência e da parcela: a decisão fica no confirmado, não no pendente juntado.
    juntarRepetidos(db, gravados.novos, execucaoId);
    // O pendente que chegou confirmado com o mesmo id também passa pelos passos: só agora ele pode ser decidido.
    // E o que voltou, e as compras que esperavam o cadastro do cartão.
    const aDecidir = [
      ...new Set([
        ...comprasQueEsperavam(db, lida.conta.id, conhecidos),
        ...gravados.novos,
        ...gravados.confirmados,
        ...gravados.voltaram,
      ]),
    ];
    passarNoCartao(db, aDecidir, conhecidos, execucaoId);
    separarTransferencias(db, aDecidir, conhecidos, execucaoId);
    ligarParcelas(db, aDecidir, conhecidos, execucaoId);
    aplicarRegras(db, conhecidos.regras, aDecidir, execucaoId);
    reconhecerQuemPagou(db, aDecidir, execucaoId);
    brutosDaBusca.push(...aDecidir);
    marcarSumidos(
      db,
      { conta_banco_id: lida.conta.id, desde: lida.desde, janela: lida.janela },
      gravados.vistos,
      execucaoId,
      agora,
    );
    if (lida.saldo !== null) conferirSaldo(db, lida.conta.id, lida.saldo, execucaoId);
  }
  // A fatura depois de todas as contas: o total de cada fatura já tem as compras que chegaram nesta busca.
  const hoje = hojeEmSaoPaulo(new Date(agora));
  ligarPagamentosDeFatura(db, brutosDaBusca, conhecidos, execucaoId, hoje);
  // Por último: o que esta busca trouxe já deu baixa, e só o que falta de verdade vira pergunta (RN05, RN24).
  perguntarEntradasAtrasadas(db, hoje, execucaoId);
  perguntarContasSumidas(db, hoje, execucaoId);
  perguntarContasNovas(db, hoje, execucaoId);
  avisarGuardadoLonge(db, hoje, execucaoId);
  avisarDiaADiaLonge(db, hoje, execucaoId);
  avisarCertoQueNaoVeio(db, hoje, execucaoId);
  return novos;
}

/**
 * Lê da Pluggy tudo o que a busca vai precisar, de cada conexão ligada. Qualquer falha aqui (a Pluggy cai na
 * segunda conta) sobe antes de a transação abrir: nada é gravado.
 */
async function lerDaPluggy(
  db: Banco,
  pluggy: ClientePluggy,
  agora: Date,
  ultimaOk: string | null,
): Promise<ContaLida[]> {
  const hoje = hojeEmSaoPaulo(agora);
  const conexoes = db.$client
    .prepare(
      'SELECT id, item_id_pluggy, data_inicio FROM conexao_pluggy WHERE excluido_em IS NULL ORDER BY id',
    )
    .all() as { id: number; item_id_pluggy: string; data_inicio: Data }[];
  const contasDaConexao = db.$client.prepare(
    `SELECT id, conta_id_pluggy, tipo, saldo_em AS ligada_ou_lida_em,
       (SELECT min(date(b.data_hora_pluggy)) FROM lancamento_bruto b
         WHERE b.conta_banco_id = conta_banco.id AND b.sumiu_em >= ?) AS sumido_desde
     FROM conta_banco
     WHERE conexao_id = ? AND excluido_em IS NULL ORDER BY id`,
  );

  const lidas: ContaLida[] = [];
  for (const conexao of conexoes) {
    const daPluggy = new Map<string, ContaPluggy>(
      (await pluggy.contas(conexao.item_id_pluggy)).map((c) => [c.id, c]),
    );
    const contas = contasDaConexao.all(somarDias(hoje, -DIAS_RELIDOS), conexao.id) as (Omit<
      ContaDaBusca,
      'data_inicio'
    > & { sumido_desde: Data | null })[];
    for (const { sumido_desde, ...c } of contas) {
      const conta: ContaDaBusca = { ...c, data_inicio: conexao.data_inicio };
      const pluggyConta = daPluggy.get(conta.conta_id_pluggy);
      const { desde: daJanela, janela } = janelaDaConta(conta, pluggyConta, hoje, ultimaOk);
      // O que sumiu nos últimos 7 dias é pedido de novo, mesmo fora da janela: pode ter sido uma falha do banco (RN22).
      const desde = sumido_desde === null ? daJanela : menorData(daJanela, somarDias(sumido_desde, -1));
      const lancamentos = await pluggy.lancamentos(conta.conta_id_pluggy, desde);
      lidas.push({ conta, saldo: saldoLegivel(pluggyConta), desde, janela, lancamentos });
    }
  }
  return lidas;
}

/** Um saldo que não é número não é gravado: a conta fica com o último que o banco informou. */
function saldoLegivel(conta: ContaPluggy | undefined): number | null {
  return conta && Number.isSafeInteger(conta.saldo_centavos) ? conta.saldo_centavos : null;
}

/**
 * De onde pedir os lançamentos (`desde`) e de onde algo pode sumir (`janela`):
 * - na primeira busca da conta, desde a `data_inicio`;
 * - depois, os últimos 7 dias (RN22), ou desde o dia antes da última busca que deu certo, se ela foi há mais
 *   tempo (o servidor ficou fora): a busca seguinte pega o que faltou;
 * - no cartão, também a fatura aberta inteira (RN22);
 * - nunca antes da `data_inicio`.
 * O plano da S02 diz `max(data_inicio, hoje − 7, última ok − 1)`; com o `max`, a releitura ficaria em 2 dias e a
 * RN22 pede 7. Vale a regra (15/12/2026): `max(data_inicio, min(hoje − 7, última ok − 1))`.
 */
function janelaDaConta(
  conta: ContaDaBusca,
  pluggyConta: ContaPluggy | undefined,
  hoje: Data,
  ultimaOk: string | null,
): { desde: Data; janela: Data } {
  let janela = somarDias(hoje, -DIAS_RELIDOS);
  if (conta.tipo === 'cartao' && pluggyConta?.dia_fechamento) {
    janela = menorData(janela, inicioDaFaturaAberta(hoje, pluggyConta.dia_fechamento));
  }
  janela = maiorData(janela, conta.data_inicio);

  // A conta ligada (ou religada) depois da última busca boa ainda não foi lida: começa da `data_inicio`.
  // O `saldo_em` diz isso: ligar e religar gravam a hora em que ligou; a busca que dá certo grava a hora dela
  // (igual ao `inicio_em` da execução). Mais novo que a última busca boa, só se foi ligada depois dela.
  const primeira =
    ultimaOk === null || conta.ligada_ou_lida_em === null || conta.ligada_ou_lida_em > ultimaOk;
  const desde = primeira
    ? conta.data_inicio
    : maiorData(conta.data_inicio, menorData(janela, somarDias(hojeEmSaoPaulo(new Date(ultimaOk)), -1)));
  return { desde, janela };
}

/** O início da última busca que deu certo (com ou sem novidade). */
export function ultimaBuscaOk(db: Banco): string | null {
  const linha = db.$client
    .prepare(
      `SELECT max(inicio_em) AS inicio FROM execucao
       WHERE rotina = 'busca' AND resultado IN ('ok', 'sem_novidade')`,
    )
    .get() as { inicio: string | null };
  return linha.inicio;
}

/** A trava única (design, 5.7): o índice `execucao_uma_rodando` recusa a segunda busca "rodando". */
function abrirExecucao(db: Banco, gatilho: 'agenda' | 'pessoa', agora: Date): number {
  const inicio = agora.toISOString();
  try {
    const info = db.$client
      .prepare(
        `INSERT INTO execucao (criado_em, rotina, gatilho, inicio_em, resultado) VALUES (?, 'busca', ?, ?, 'rodando')`,
      )
      .run(inicio, gatilho, inicio);
    return Number(info.lastInsertRowid);
  } catch (erro) {
    if (erro instanceof Error && erro.message.includes('UNIQUE constraint failed')) {
      throw new ErroApi('CONFLITO', JA_RODANDO);
    }
    throw erro;
  }
}

function fecharExecucao(
  db: Banco,
  id: number,
  agora: Date,
  resultado: 'ok' | 'sem_novidade' | 'falhou',
  erro: string | null,
  novos: number | null,
): void {
  db.$client
    .prepare('UPDATE execucao SET resultado = ?, erro = ?, novos = ?, fim_em = ? WHERE id = ?')
    .run(resultado, erro, novos, agora.toISOString(), id);
}
