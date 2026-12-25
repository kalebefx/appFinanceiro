// RF68, RN24: a conta fixa ativa que passou 5 dias do vencimento sem pagamento vira pergunta na revisão do dia. Roda
// no fim da busca, como a entrada atrasada: só uma busca que deu certo pode dizer que o pagamento não apareceu.
import {
  diaNoMes,
  fixaAtiva,
  formatarReais,
  hojeEmSaoPaulo,
  mesDe,
  somarMeses,
  type ContaFixaSobra,
  type Data,
} from '@appfinanceiro/core';
import type { Banco } from '../../db/abrir';
import { bancoLigadoDesde, DIAS_DO_MES_PASSADO, esperandoResposta } from './atrasadas';
import { somarDias } from './datas';
import { perguntarUmaVez } from './pergunta';

export const RESPOSTAS_DA_SUMIDA = {
  pausei: 'Pausei',
  porFora: 'Paguei por fora',
  vouPagar: 'Ainda vou pagar',
} as const;

const DIAS_DEPOIS_DO_VENCIMENTO = 5;

interface Conta {
  id: number;
  nome: string;
  valor_centavos: number;
  dia_vencimento: number;
  criado_em: string;
}

export function perguntarContasSumidas(db: Banco, hoje: Data, execucaoId: number): void {
  const bancoDesde = bancoLigadoDesde(db);
  if (bancoDesde === null) return;

  const contas = db.$client
    .prepare(
      `SELECT id, nome, valor_centavos, dia_vencimento, criado_em
         FROM conta_fixa WHERE excluido_em IS NULL ORDER BY id`,
    )
    .all() as Conta[];
  const statusDe = db.$client.prepare(
    'SELECT status, desde_mes FROM conta_fixa_status WHERE conta_fixa_id = ?',
  );
  const paga = db.$client.prepare(
    "SELECT 1 FROM lancamento WHERE conta_fixa_id = ? AND mes_caixa = ? AND estado = 'interpretado' LIMIT 1",
  );

  const mesDeHoje = mesDe(hoje);
  for (const c of contas) {
    const status = statusDe.all(c.id) as ContaFixaSobra['status'];
    for (const mes of [somarMeses(mesDeHoje, -1), mesDeHoje]) {
      const vencimento = diaNoMes(mes, c.dia_vencimento);
      const diaDePerguntar = somarDias(vencimento, DIAS_DEPOIS_DO_VENCIMENTO);
      if (hoje < diaDePerguntar) continue;
      if (mes < mesDeHoje && diaDePerguntar < somarDias(hoje, -DIAS_DO_MES_PASSADO)) continue;
      if (!fixaAtiva({ status }, mes) || paga.get(c.id, mes)) continue;
      // Antes de o banco ser ligado, o pagamento pode ter saído sem o app ver. E, cadastrada depois do vencimento, a
      // pessoa sabe se já pagou.
      if (bancoDesde > vencimento || hojeEmSaoPaulo(new Date(c.criado_em)) > vencimento) continue;
      if (esperandoResposta(db, 'conta_fixa_id', c.id, mes)) continue;
      perguntarUmaVez(
        db,
        {
          tipo: 'fixa_sumiu',
          texto: `${c.nome}, ${formatarReais(c.valor_centavos)}: vencia dia ${Number(vencimento.slice(8))} e não apareceu no banco.`,
          opcoes: Object.values(RESPOSTAS_DA_SUMIDA),
          chave: `fixa_sumiu:${c.id}:${mes}`,
          conta_fixa_id: c.id,
          mes,
        },
        execucaoId,
      );
    }
  }
}
