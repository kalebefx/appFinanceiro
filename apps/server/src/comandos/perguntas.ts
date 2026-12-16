// Responder uma pergunta da revisão (RF28; docs/api.md, bloco 6): o botão aplica a resposta no mesmo comando,
// com um Desfazer só. A resposta tem de ser uma das opções; pergunta respondida não muda mais.
import type { Data } from '@appfinanceiro/core';
import { z } from 'zod';
import { ligarFaturaDaPessoa } from '../banco/esteira/fatura';
import { juntarNoDoBanco } from '../banco/esteira/lancado-a-mao';
import { ensinarRegra } from '../banco/esteira/regras';
import type { Banco } from '../db/abrir';
import { ErroApi } from '../erros';
import { comandoDarBaixa } from './baixas';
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

type Aplicar = (reg: Registro, tx: Banco, p: Pergunta, resposta: string, hoje: Data) => void;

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

const APLICAR: Partial<Record<string, Aplicar>> = {
  categoria: responderCategoria,
  ligacao: responderLigacao,
  juntar: responderJuntar,
  transferencia_propria: responderTransferencia,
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
      aplicar(reg, tx, p, resposta, hoje);
      reg.atualizar('pergunta', perguntaId, { resposta, respondida_em: new Date().toISOString() });
      return { descricao: `${p.texto} ${resposta}`, resultado: lerPergunta(tx, perguntaId) };
    },
  };
}
