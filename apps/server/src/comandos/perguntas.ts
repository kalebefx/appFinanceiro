// Responder uma pergunta da revisão (RF28; docs/api.md, bloco 6): o botão aplica a resposta no mesmo comando,
// com um Desfazer só. A resposta tem de ser uma das opções; pergunta respondida não muda mais.
import { diaNoMes, mesDe, type Data } from '@appfinanceiro/core';
import { z } from 'zod';
import { CHAVE_A_RECEBER } from '../banco/esteira/a-receber';
import { ligarFaturaDaPessoa } from '../banco/esteira/fatura';
import { juntarNoDoBanco } from '../banco/esteira/lancado-a-mao';
import { RESPOSTAS_DA_ATRASADA } from '../banco/esteira/atrasadas';
import { RESPOSTAS_DA_PAUSADA } from '../banco/esteira/baixa';
import { somarDias } from '../banco/esteira/datas';
import {
  contaFixaDo,
  fixaCadastrada,
  pagamentosQueSeRepetem,
  RESPOSTAS_DA_FIXA_NOVA,
} from '../banco/esteira/fixa-nova';
import { ensinarRegra } from '../banco/esteira/regras';
import { RESPOSTAS_DA_SUMIDA } from '../banco/esteira/sumidas';
import type { Banco } from '../db/abrir';
import { ErroApi } from '../erros';
import { comandoDarBaixa } from './baixas';
import { comandoCriar, comandoEditar, itemAtivo } from './cadastro';
import { cadastroContasFixas, comandoMudarStatus, contaAtivaEm } from './contas-fixas';
import { ligarSoltoDoMes } from './ligar-soltos';
import { comandoMarcarExcecao } from './entradas';
import { paraJuntar } from './revisao';
import type { Comando, Linha, Registro } from './executar';
import { lerLancamento } from './lancamentos';

interface Pergunta {
  id: number;
  tipo: string;
  texto: string;
  opcoes_json: string;
  chave: string;
  lancamento_id: number | null;
  conta_fixa_id: number | null;
  entrada_id: number | null;
  mes: string | null;
  resposta: string | null;
}

/** Devolve o dia de perguntar de novo, quando a resposta adia em vez de fechar; senão, nada. */
type Aplicar = (reg: Registro, tx: Banco, p: Pergunta, resposta: string, hoje: Data) => Data | void;

/** "Ainda vem" e "Ainda vou pagar" (RN05, RN24): a pergunta volta 5 dias depois. */
const DIAS_PARA_PERGUNTAR_DE_NOVO = 5;

const invalida = (mensagem: string) =>
  new ErroApi('VALIDACAO', 'Algum dado não está certo. Confira os campos.', { resposta: mensagem });

function lerPergunta(tx: Banco, id: number): Pergunta {
  const p = tx.$client.prepare('SELECT * FROM pergunta WHERE id = ?').get(id) as Pergunta | undefined;
  if (!p) throw new ErroApi('NAO_ENCONTRADO', 'Não achei essa pergunta. Ela pode ter sido apagada.');
  return p;
}

function lancamentoDa(tx: Banco, p: Pergunta): Linha {
  if (p.lancamento_id === null) throw new Error(`A pergunta ${p.id} não tem lançamento.`);
  return lerLancamento(tx, p.lancamento_id);
}

const idPeloNome = (tx: Banco, tabela: string, coluna: string, nome: string, extra = '') =>
  tx.$client
    .prepare(
      `SELECT id FROM ${tabela} WHERE ${coluna} = ? AND excluido_em IS NULL ${extra} ORDER BY id LIMIT 1`,
    )
    .pluck()
    .get(nome) as number | undefined;

/** "Comida": classifica e ensina a regra (RF28). A resposta é o nome de uma categoria do tipo do lançamento. */
const responderCategoria: Aplicar = (reg, tx, p, resposta) => {
  const l = lancamentoDa(tx, p);
  const tipo = l['sentido'] === 'sai' ? 'gasto' : 'entrada';
  const categoriaId = idPeloNome(tx, 'categoria', 'nome', resposta, `AND tipo = '${tipo}'`);
  if (categoriaId === undefined) throw invalida('essa categoria não existe mais');
  reg.atualizar('lancamento', l['id'] as number, {
    categoria_id: categoriaId,
    categoria_definida_por: 'pessoa',
  });
  if (l['lancamento_bruto_id'] !== null)
    ensinarRegra(reg, tx, l['lancamento_bruto_id'] as number, categoriaId);
};

/**
 * Pergunta de ligação: "é de qual cartão?" (pagamento de fatura, RN10) ou "é qual previsão?" (RN23). "Sim" é a
 * previsão que o lançamento já ocupa; o nome de outra dá a baixa nela, no mesmo mês; "Não" e "Nenhuma" deixam
 * o lançamento avulso. A baixa passa pelas mesmas travas da baixa à mão.
 */
const responderLigacao: Aplicar = (reg, tx, p, resposta, hoje) => {
  const l = lancamentoDa(tx, p);
  if (p.chave.startsWith('fatura:')) {
    const cartaoId = idPeloNome(tx, 'cartao', 'apelido', resposta);
    if (cartaoId === undefined) throw invalida('esse cartão não existe mais');
    if (l['estado'] !== 'interpretado' || l['ligacao_definida_por'] !== null) {
      throw new ErroApi('CONFLITO', 'Esse pagamento já foi ligado ou tirado da conta.');
    }
    ligarFaturaDaPessoa(reg, tx, l['id'] as number, cartaoId, hoje);
    return;
  }
  if (resposta === 'Não' || resposta === 'Nenhuma') return;
  if (p.chave.startsWith(CHAVE_A_RECEBER)) {
    const [, , id, numero_parcela] = p.chave.split(':').map(Number);
    if (!id || !numero_parcela) throw new Error(`A chave da pergunta ${p.id} não tem o valor a receber.`);
    const valor = itemAtivo(tx, 'valor_a_receber', id);
    comandoDarBaixa(hoje).executar(
      reg,
      { tipo: 'valor_a_receber', id, numero_parcela, lancamento_id: l['id'] as number },
      tx,
    );
    // Da próxima vez, o banco reconhece pelo documento.
    const documento = tx.$client
      .prepare('SELECT documento_contraparte FROM lancamento_bruto WHERE id = ?')
      .pluck()
      .get(l['lancamento_bruto_id']) as string | null;
    if (valor['documento'] === null && documento) reg.atualizar('valor_a_receber', id, { documento });
    return;
  }
  const tipo = l['sentido'] === 'entra' ? 'entrada' : 'conta_fixa';
  const previsaoId =
    resposta === 'Sim' ? (p.entrada_id ?? p.conta_fixa_id) : idPeloNome(tx, tipo, 'nome', resposta);
  if (previsaoId === null || previsaoId === undefined) throw invalida('essa previsão não existe mais');
  comandoDarBaixa(hoje).executar(
    reg,
    { tipo, id: previsaoId, lancamento_id: l['id'] as number, ...(p.mes ? { mes: p.mes } : {}) },
    tx,
  );
};

/** "É o lanche de R$ 40?" (RN21): "Sim" junta; "Não" deixa os dois. O id do lançado à mão está na chave. */
const responderJuntar: Aplicar = (reg, tx, p, resposta) => {
  if (resposta !== 'Sim') return;
  const [, aMaoId, bancoId] = p.chave.split(':').map(Number);
  if (!aMaoId || !bancoId) throw new Error(`A chave da pergunta ${p.id} não tem os dois lançamentos.`);
  const [doBanco, aMao] = paraJuntar(lerLancamento(tx, bancoId), lerLancamento(tx, aMaoId));
  juntarNoDoBanco(reg, tx, aMao['id'] as number, doBanco['id'] as number, 'pessoa');
};

/** "É minha" deixa fora da conta; "Foi gasto" (ou "Foi entrada") volta a contar. Quem decidiu passa a ser a pessoa. */
const responderTransferencia: Aplicar = (reg, tx, p, resposta) => {
  const l = lancamentoDa(tx, p);
  reg.atualizar(
    'lancamento',
    l['id'] as number,
    resposta === 'É minha'
      ? { estado_definido_por: 'pessoa' }
      : { estado: 'interpretado', motivo_fora: null, estado_definido_por: 'pessoa' },
  );
};

/**
 * O depósito que o banco trouxe sem reconhecer (entrada sem documento nem nome do extrato): solto, de 7 dias antes
 * da janela até hoje, com até 10% de diferença. "Já recebi" liga nele; criar outro contaria o dinheiro duas vezes.
 */
function depositoSolto(tx: Banco, entrada: Linha, mes: string, hoje: Data): number | undefined {
  const valor = entrada['valor_centavos'] as number;
  const desde = somarDias(diaNoMes(mes, (entrada['dia_inicio'] as number | null) ?? 1), -7);
  return tx.$client
    .prepare(
      `SELECT id FROM lancamento
        WHERE sentido = 'entra' AND estado = 'interpretado' AND ligacao_definida_por IS NULL
          AND cartao_id IS NULL AND data BETWEEN ? AND ? AND abs(valor_centavos - ?) * 10 <= ?
        ORDER BY abs(valor_centavos - ?), data, id LIMIT 1`,
    )
    .pluck()
    .get(desde, hoje, valor, valor, valor) as number | undefined;
}

/** "Salário não caiu" (RF06, RN05): dá a baixa, espera mais 5 dias ou tira da conta daquele mês. */
const responderAtrasada: Aplicar = (reg, tx, p, resposta, hoje) => {
  if (p.entrada_id === null || p.mes === null) throw new Error(`A pergunta ${p.id} não tem a entrada.`);
  if (resposta === RESPOSTAS_DA_ATRASADA.aindaVem) return somarDias(hoje, DIAS_PARA_PERGUNTAR_DE_NOVO);
  if (resposta === RESPOSTAS_DA_ATRASADA.naoVem) {
    comandoMarcarExcecao(p.entrada_id).executar(reg, { mes: p.mes, tipo: 'nao_vai_vir' }, tx);
    return;
  }
  const solto = depositoSolto(tx, itemAtivo(tx, 'entrada', p.entrada_id), p.mes, hoje);
  comandoDarBaixa(hoje).executar(
    reg,
    {
      tipo: 'entrada',
      id: p.entrada_id,
      mes: p.mes,
      ...(solto === undefined ? { data: hoje } : { lancamento_id: solto }),
    },
    tx,
  );
};

/** "Academia vencia dia 8 e não apareceu" (RF68, RN24): pausa deste mês em diante, dá a baixa ou espera 5 dias. */
const responderSumida: Aplicar = (reg, tx, p, resposta, hoje) => {
  const { conta_fixa_id: id, mes } = p;
  if (id === null || mes === null) throw new Error(`A pergunta ${p.id} não tem a conta fixa.`);
  if (resposta === RESPOSTAS_DA_SUMIDA.vouPagar) return somarDias(hoje, DIAS_PARA_PERGUNTAR_DE_NOVO);
  if (resposta === RESPOSTAS_DA_SUMIDA.pausei) {
    comandoMudarStatus(id, 'pausada', hoje).executar(reg, { desde_mes: mes }, tx);
    return;
  }
  const vencimento = diaNoMes(mes, itemAtivo(tx, 'conta_fixa', id)['dia_vencimento'] as number);
  comandoDarBaixa(hoje).executar(
    reg,
    { tipo: 'conta_fixa', id, mes, data: vencimento < hoje ? vencimento : hoje },
    tx,
  );
};

/** Pagamento de uma conta pausada (RN24): conta nela, naquele mês; "Reativar" também a deixa ativa dali em diante. */
const responderVoltou: Aplicar = (reg, tx, p, resposta, hoje) => {
  const { conta_fixa_id: id, mes, lancamento_id } = p;
  if (id === null || mes === null || lancamento_id === null) {
    throw new Error(`A pergunta ${p.id} não tem a conta fixa e o lançamento.`);
  }
  // Ela pode já ter sido reativada pela folha da conta.
  if (resposta === RESPOSTAS_DA_PAUSADA.reativar && !contaAtivaEm(tx, id, mes)) {
    comandoMudarStatus(id, 'ativa', hoje).executar(reg, { desde_mes: mes }, tx);
  }
  comandoDarBaixa(hoje).executar(reg, { tipo: 'conta_fixa', id, mes, lancamento_id }, tx);
};

/**
 * "É conta fixa?" (RF67, RN25): cadastra a conta, ou ensina à que a pessoa cadastrou à mão quem recebe. Vale deste mês
 * em diante, e o pagamento que já caiu neste mês dá a baixa. "Não" só fecha: a chave da pergunta guarda a resposta.
 */
const responderFixaNova: Aplicar = (reg, tx, p, resposta, hoje) => {
  if (resposta !== RESPOSTAS_DA_FIXA_NOVA.sim) return;
  const l = lancamentoDa(tx, p);
  const repetido = pagamentosQueSeRepetem(tx, String(l['data'])).find((r) => r.ultimo.id === l['id']);
  if (!repetido) throw new ErroApi('CONFLITO', 'Esse pagamento já foi ligado ou tirado da conta.');
  const campos = contaFixaDo(repetido);
  const momento = { agora: new Date().toISOString(), hoje, mes: mesDe(hoje) };
  let id = p.conta_fixa_id;
  if (id === null) {
    if (fixaCadastrada(tx, repetido)?.ja_reconhece) {
      throw new ErroApi('CONFLITO', 'Essa conta fixa já está cadastrada.');
    }
    id = comandoCriar(cadastroContasFixas, momento).executar(reg, campos, tx).resultado['id'] as number;
  } else {
    const { documento, nome_extrato } = campos;
    comandoEditar(cadastroContasFixas, id, momento).executar(reg, { documento, nome_extrato }, tx);
  }
  ligarSoltoDoMes(reg, tx, 'conta_fixa', id, hoje);
};

const APLICAR: Partial<Record<string, Aplicar>> = {
  categoria: responderCategoria,
  ligacao: responderLigacao,
  juntar: responderJuntar,
  transferencia_propria: responderTransferencia,
  entrada_atrasada: responderAtrasada,
  fixa_sumiu: responderSumida,
  fixa_voltou: responderVoltou,
  fixa_nova: responderFixaNova,
  aviso: () => undefined, // "Ok" só fecha.
};

export function comandoResponderPergunta(
  perguntaId: number,
  hoje: Data,
): Comando<{ resposta: string }, Pergunta> {
  return {
    nome: 'responder_pergunta',
    alvo: perguntaId,
    esquema: z.object({
      resposta: z.string({ error: 'escolha uma resposta' }).min(1, 'escolha uma resposta'),
    }),
    executar(reg, { resposta }, tx) {
      const p = lerPergunta(tx, perguntaId);
      if (p.resposta !== null) throw new ErroApi('CONFLITO', 'Essa pergunta já foi respondida.');
      if (!(JSON.parse(p.opcoes_json) as string[]).includes(resposta))
        throw invalida('escolha uma das opções');
      const aplicar = APLICAR[p.tipo];
      if (!aplicar) throw new ErroApi('VALIDACAO', 'Essa pergunta ainda não pode ser respondida por aqui.');
      const deNovoEm = aplicar(reg, tx, p, resposta, hoje);
      reg.atualizar(
        'pergunta',
        perguntaId,
        deNovoEm ? { perguntar_de_novo_em: deNovoEm } : { resposta, respondida_em: new Date().toISOString() },
      );
      return { descricao: `${p.texto} ${resposta}`, resultado: lerPergunta(tx, perguntaId) };
    },
  };
}
