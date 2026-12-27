// O que muda num lançamento que a busca já tinha lido, pelo mesmo id da Pluggy (RN20, RN22): o que sumiu e voltou
// conta de novo, e o valor que o banco corrigiu (o posto que reserva R$ 1 e cobra R$ 180) passa a valer.
import { formatarReais, mesDe } from '@appfinanceiro/core';
import { z } from 'zod';
import type { Banco } from '../../db/abrir';
import { executarComando, type Comando, type Linha } from '../../comandos/executar';
import type { ValorMudado } from './bruto';
import { daBusca, lancamentoOuFalhar } from './novos';
import { comandoMarcarSumiu } from './sumiu';

const id = z.number().int().positive();

const SEM_LIGACAO = {
  entrada_id: null,
  conta_fixa_id: null,
  compra_parcelada_id: null,
  divida_id: null,
  valor_a_receber_id: null,
  desejo_id: null,
  conta_futura_id: null,
  numero_parcela: null,
  ligacao_definida_por: null,
};

/** Enquanto ele esteve fora, outro lançamento ocupou a mesma previsão, parcela, desejo ou conta futura? */
function lugarOcupado(tx: Banco, l: Linha): boolean {
  return (
    tx.$client
      .prepare(
        `SELECT 1 FROM lancamento
          WHERE id <> @id AND estado = 'interpretado'
            AND ((entrada_id = @entrada_id AND mes_caixa = @mes_caixa)
              OR (conta_fixa_id = @conta_fixa_id AND mes_caixa = @mes_caixa)
              OR (compra_parcelada_id = @compra_parcelada_id AND numero_parcela = @numero_parcela)
              OR (divida_id = @divida_id AND numero_parcela = @numero_parcela)
              OR (valor_a_receber_id = @valor_a_receber_id AND numero_parcela = @numero_parcela)
              OR desejo_id = @desejo_id OR conta_futura_id = @conta_futura_id)
          LIMIT 1`,
      )
      .get(l) !== undefined
  );
}

const comandoVoltou: Comando<{ lancamento_id: number }, null> = {
  nome: 'voltou_do_banco',
  esquema: z.object({ lancamento_id: id }),
  executar(reg, { lancamento_id }, tx) {
    const l = lancamentoOuFalhar(tx, lancamento_id);
    reg.atualizar('lancamento', lancamento_id, {
      estado: 'interpretado',
      estado_definido_por: null,
      conferido: 0,
      // Sem a ligação, volta para o mês da data; no cartão, o passo do cartão já gravou o mês da fatura.
      ...(lugarOcupado(tx, l)
        ? { ...SEM_LIGACAO, ...(l['cartao_id'] === null ? { mes_caixa: mesDe(String(l['data'])) } : {}) }
        : {}),
    });
    // O aviso de "foi cancelada" não vale mais; se sumir de novo, ele sai de novo.
    const aviso = tx.$client
      .prepare('SELECT id FROM pergunta WHERE chave = ?')
      .pluck()
      .get(`sumiu:${lancamento_id}`) as number | undefined;
    if (aviso !== undefined) reg.apagar('pergunta', aviso);
    return {
      descricao: `Voltou a contar porque o banco trouxe de novo: ${String(l['descricao'])} (${formatarReais(
        Number(l['valor_centavos']),
      )})`,
      resultado: null,
    };
  },
};

const comandoValorDoBanco: Comando<{ lancamento_id: number; valor_centavos: number }, null> = {
  nome: 'valor_mudou_no_banco',
  esquema: z.object({ lancamento_id: id, valor_centavos: id }),
  executar(reg, { lancamento_id, valor_centavos }, tx) {
    const l = lancamentoOuFalhar(tx, lancamento_id);
    reg.atualizar('lancamento', lancamento_id, { valor_centavos, conferido: 0 });
    return {
      descricao: `O banco mudou o valor: ${String(l['descricao'])}, de ${formatarReais(
        Number(l['valor_centavos']),
      )} para ${formatarReais(valor_centavos)}`,
      resultado: null,
    };
  },
};

const lancamentoDoBruto = (db: Banco, brutoId: number) =>
  db.$client.prepare('SELECT * FROM lancamento WHERE lancamento_bruto_id = ?').get(brutoId) as
    Linha | undefined;

/** Faz contar de novo o que tinha saído da conta porque sumiu do banco. */
export function trazerDeVolta(db: Banco, brutos: number[], execucaoId: number): void {
  for (const brutoId of brutos) {
    const l = lancamentoDoBruto(db, brutoId);
    if (l?.['estado'] !== 'sumiu') continue; // o "sumiu" já desfeito, ou o que saiu da conta por outro motivo
    const lancamento_id = Number(l['id']);
    executarComando(db, comandoVoltou, { lancamento_id }, daBusca(execucaoId, 'voltou', lancamento_id));
  }
}

/** Passa o valor novo do banco para o lançamento, menos onde a pessoa já tinha corrigido (RN26). */
export function corrigirValores(db: Banco, mudados: ValorMudado[], execucaoId: number): void {
  for (const { bruto_id, de, para } of mudados) {
    const l = lancamentoDoBruto(db, bruto_id);
    if (!l || l['valor_centavos'] !== Math.abs(de)) continue;
    const lancamento_id = Number(l['id']);
    if (para !== 0) {
      executarComando(
        db,
        comandoValorDoBanco,
        { lancamento_id, valor_centavos: Math.abs(para) },
        daBusca(execucaoId, 'valor', lancamento_id),
      );
    } else if (l['estado'] === 'interpretado' && l['estado_definido_por'] !== 'pessoa') {
      // Confirmada em R$ 0,00: a reserva não virou compra.
      executarComando(db, comandoMarcarSumiu, { lancamento_id }, daBusca(execucaoId, 'zerou', lancamento_id));
    }
  }
}
