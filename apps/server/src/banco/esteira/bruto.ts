// Passo 1 da esteira (design, seção 5.7; modelo de dados, bloco 5): o bruto, o que a Pluggy mandou, como veio.
// O bruto e o saldo da conta são fatos da Pluggy, não a nossa leitura: a busca grava os dois direto, como grava
// a `execucao`, e nunca apaga o bruto. A nossa leitura (o `lancamento` e as perguntas) passa pelos comandos.
import { dataLocal, hojeEmSaoPaulo, type Data } from '@appfinanceiro/core';
import { foraDoAlcance, MAXIMO_CENTAVOS } from '../../comandos/cadastro';
import type { LancamentoPluggy } from '../cliente';
import { paraBruto } from '../converter';
import type { Banco } from '../../db/abrir';

/** Uma conta ligada, como a busca a lê do banco de dados. */
export interface ContaDaBusca {
  id: number;
  conta_id_pluggy: string;
  tipo: 'conta' | 'cartao';
  /** O `saldo_em`: a hora em que a conta foi ligada (ou religada) ou lida pela última busca boa. */
  ligada_ou_lida_em: string | null;
  data_inicio: Data;
}

/** O valor que o banco mudou num lançamento já lido, com sinal, como veio. */
export interface ValorMudado {
  bruto_id: number;
  de: number;
  para: number;
}

export interface Gravados {
  /** Os brutos que entraram agora, na ordem em que vieram. */
  novos: number[];
  /** Os que já existiam pendentes e chegaram confirmados com o mesmo id da Pluggy. */
  confirmados: number[];
  /** Os que tinham sumido e o banco trouxe de novo (RN22). */
  voltaram: number[];
  /** Os que vieram com outro valor (RN20). */
  mudados: ValorMudado[];
  /** Todo bruto desta conta que veio nesta busca, novo ou não. */
  vistos: Set<number>;
  /** Os que vieram sem id, data ou valor que se possa ler: ficam de fora, e a pessoa é avisada. */
  pulados: LancamentoPluggy[];
}

/** O dia do lançamento, ou `null` se a data não existe ou está a mais de 10 anos de hoje. */
export function diaLegivel(l: LancamentoPluggy): Data | null {
  return Number.isNaN(Date.parse(l.data_hora)) ? null : dataLocal(l.data_hora);
}

/** Um valor ou uma data impossível estouraria a transação da busca, e os lançamentos bons se perderiam junto. */
function daParaLer(l: LancamentoPluggy, hoje: Data): boolean {
  const dia = diaLegivel(l);
  return (
    typeof l.id === 'string' &&
    l.id !== '' &&
    dia !== null &&
    !foraDoAlcance(dia, hoje) &&
    Number.isInteger(l.valor_centavos) &&
    Math.abs(l.valor_centavos) <= MAXIMO_CENTAVOS
  );
}

/**
 * Grava o bruto novo; o que já existe (mesmo id da Pluggy, RN20) só atualiza o "visto por último", o `pendente`,
 * o valor e o `dados_json`, e deixa de estar sumido. Transação antes da `data_inicio` (no dia de São Paulo, RN27) não entra.
 */
export function gravarBrutos(
  db: Banco,
  conta: ContaDaBusca,
  lancamentos: LancamentoPluggy[],
  execucaoId: number,
  agora: string,
): Gravados {
  const novos: number[] = [];
  const confirmados: number[] = [];
  const voltaram: number[] = [];
  const mudados: ValorMudado[] = [];
  const vistos = new Set<number>();
  const pulados: LancamentoPluggy[] = [];
  const hoje = hojeEmSaoPaulo(new Date(agora));
  const existente = db.$client.prepare(
    'SELECT id, pendente, valor_centavos, sumiu_em FROM lancamento_bruto WHERE transacao_id_pluggy = ?',
  );
  const atualizar = db.$client.prepare(
    `UPDATE lancamento_bruto
     SET visto_por_ultimo_em = ?, pendente = ?, valor_centavos = ?, dados_json = ?, sumiu_em = NULL WHERE id = ?`,
  );
  const inserir = db.$client.prepare(
    `INSERT INTO lancamento_bruto (criado_em, conta_banco_id, execucao_id, transacao_id_pluggy, data_hora_pluggy,
       valor_centavos, descricao, documento_contraparte, nome_contraparte, categoria_pluggy, pendente, dados_json,
       visto_por_ultimo_em)
     VALUES (@criado_em, @conta_banco_id, @execucao_id, @transacao_id_pluggy, @data_hora_pluggy, @valor_centavos,
       @descricao, @documento_contraparte, @nome_contraparte, @categoria_pluggy, @pendente, @dados_json,
       @visto_por_ultimo_em)`,
  );

  for (const l of lancamentos) {
    if (!daParaLer(l, hoje)) {
      pulados.push(l);
      // Se ele já estava gravado, continua valendo o que foi gravado: não é um lançamento que sumiu do banco.
      const ja = existente.get(String(l.id)) as { id: number } | undefined;
      if (ja) vistos.add(ja.id);
      continue;
    }
    // O `paraBruto` tira o número do cartão e o da conta: nada daqui grava o objeto da Pluggy sem passar por ele.
    const { data, colunas } = paraBruto(l);
    if (data < conta.data_inicio) continue;

    const ja = existente.get(colunas.transacao_id_pluggy) as
      { id: number; pendente: number; valor_centavos: number; sumiu_em: string | null } | undefined;
    if (ja) {
      const { pendente, valor_centavos, dados_json } = colunas;
      // Trocar o sinal seria outro lançamento, não o mesmo com outro valor: fica o que já estava.
      const mesmoSentido = ja.valor_centavos * valor_centavos >= 0;
      const valor = mesmoSentido ? valor_centavos : ja.valor_centavos;
      atualizar.run(agora, pendente, valor, dados_json, ja.id);
      if (ja.sumiu_em !== null) voltaram.push(ja.id);
      if (valor !== ja.valor_centavos) mudados.push({ bruto_id: ja.id, de: ja.valor_centavos, para: valor });
      if (ja.pendente === 1 && colunas.pendente === 0) confirmados.push(ja.id);
      vistos.add(ja.id);
      continue;
    }
    const info = inserir.run({
      ...colunas,
      criado_em: agora,
      conta_banco_id: conta.id,
      execucao_id: execucaoId,
      visto_por_ultimo_em: agora,
    });
    const id = Number(info.lastInsertRowid);
    novos.push(id);
    vistos.add(id);
  }
  return { novos, confirmados, voltaram, mudados, vistos, pulados };
}

/** O saldo que a Pluggy informa, para a conferência diária e o aviso do Guardado (RN17). */
export function atualizarSaldo(db: Banco, contaId: number, saldoCentavos: number, agora: string): void {
  db.$client
    .prepare('UPDATE conta_banco SET saldo_centavos = ?, saldo_em = ? WHERE id = ?')
    .run(saldoCentavos, agora, contaId);
}
