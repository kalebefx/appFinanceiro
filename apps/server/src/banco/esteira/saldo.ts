// A conferência de saldo (design, seção 5.7): saldo inicial + soma dos brutos confirmados tem de bater com o
// saldo que a Pluggy informa. Se não bate, faltou ou sobrou lançamento, e a revisão avisa, uma vez para cada
// diferença. Só na conta corrente: no cartão, o saldo da Pluggy é a fatura, que não fecha com a soma das
// compras (16/12/2026).
import { formatarReais } from '@appfinanceiro/core';
import type { Banco } from '../../db/abrir';
import { perguntarUmaVez } from './pergunta';

interface ContaConferida {
  nome: string;
  tipo: 'conta' | 'cartao';
  inicial: number | null;
  soma: number;
}

/**
 * Na primeira busca da conta, guarda o saldo inicial (o saldo de hoje menos o que entrou desde a data de
 * início). Ele é o que a Pluggy mandou, não uma leitura nossa: é gravado direto, como o saldo e o bruto.
 */
export function conferirSaldo(db: Banco, contaId: number, saldo: number, execucaoId: number): void {
  const conta = db.$client
    .prepare(
      `SELECT c.nome, c.tipo, c.saldo_inicial_centavos AS inicial,
              (SELECT coalesce(sum(b.valor_centavos), 0) FROM lancamento_bruto b
                WHERE b.conta_banco_id = c.id AND b.pendente = 0 AND b.sumiu_em IS NULL) AS soma
         FROM conta_banco c WHERE c.id = ?`,
    )
    .get(contaId) as ContaConferida;
  if (conta.tipo !== 'conta') return;
  if (conta.inicial === null) {
    db.$client
      .prepare('UPDATE conta_banco SET saldo_inicial_centavos = ? WHERE id = ?')
      .run(saldo - conta.soma, contaId);
    return;
  }

  const diferenca = saldo - (conta.inicial + conta.soma);
  if (diferenca === 0) return;
  perguntarUmaVez(
    db,
    {
      tipo: 'aviso',
      texto: `No ${conta.nome}, o saldo do banco e os lançamentos não batem por ${formatarReais(
        Math.abs(diferenca),
      )}. Pode faltar lançamento.`,
      opcoes: ['Ok'],
      chave: `saldo:${contaId}:${diferenca}`,
    },
    execucaoId,
  );
}
