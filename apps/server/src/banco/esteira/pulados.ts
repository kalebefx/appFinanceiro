// O lançamento que a Pluggy mandou sem id, data ou valor que se possa ler (RNF11): a busca segue com os bons, e a
// revisão diz qual faltou, para a pessoa conferir no extrato. Pular calado seria um número errado sem ninguém saber.
import { hojeEmSaoPaulo, mesDe, type Data } from '@appfinanceiro/core';
import type { Banco } from '../../db/abrir';
import { limparTextoDoBanco } from '../../texto';
import type { LancamentoPluggy } from '../cliente';
import { diaLegivel, type ContaDaBusca } from './bruto';
import { perguntarUmaVez } from './pergunta';

/** Acima disto, um aviso só por dia: a Pluggy mudou alguma coisa, e uma lista de avisos esconderia o resto. */
const AVISOS_POR_BUSCA = 5;
const LETRAS_DO_NOME = 80;

export function avisarPulados(
  db: Banco,
  conta: ContaDaBusca,
  pulados: LancamentoPluggy[],
  execucaoId: number,
  agora: string,
): void {
  const n = pulados.length;
  if (n === 0) return;
  // Só a contagem: descrição e valor não vão para o log (docs/seguranca-e-operacao.md, bloco 4).
  const quantos = n === 1 ? '1 lançamento pulado' : `${n} lançamentos pulados`;
  console.error(`Busca no banco ${execucaoId}: ${quantos}, sem id, data ou valor certo.`);

  const hoje = hojeEmSaoPaulo(new Date(agora));
  const banco = db.$client
    .prepare(
      'SELECT c.banco_nome FROM conexao_pluggy c JOIN conta_banco b ON b.conexao_id = c.id WHERE b.id = ?',
    )
    .pluck()
    .get(conta.id) as string;
  const avisar = (texto: string, chave: string) =>
    perguntarUmaVez(
      db,
      { tipo: 'aviso', texto, opcoes: ['Ok'], chave: `pulado:${conta.id}:${chave}`, mes: mesDe(hoje) },
      execucaoId,
    );

  if (n > AVISOS_POR_BUSCA) {
    avisar(
      `O ${banco} mandou ${n} lançamentos que não consegui ler. Confira no extrato e anote aqui o que faltar.`,
      `muitos:${hoje}`,
    );
    return;
  }
  for (const l of pulados) {
    const nome = limparTextoDoBanco(l.descricao).slice(0, LETRAS_DO_NOME) || 'sem descrição';
    const dia = diaLegivel(l);
    avisar(
      `O ${banco} mandou um lançamento que não consegui ler: ${nome}${dia ? `, de ${diaMes(dia)}` : ''}. Confira no extrato e anote aqui se faltar.`,
      // Sem id, o nome e o dia fazem as vezes dele, para a próxima busca não avisar de novo.
      l.id || `${nome}:${dia ?? ''}`,
    );
  }
}

const diaMes = (d: Data) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
