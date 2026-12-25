// RF54, RN07: o Pix de quem deve à pessoa. Com o documento de quem deve e o valor da parcela (até 10%), a busca marca
// como recebida e a revisão mostra, com Desfazer. Pelo nome, ou com outro valor, ela pergunta: pode ser outra coisa.
import { formatarReais, hojeEmSaoPaulo, mesDe, somarMeses, type Data } from '@appfinanceiro/core';
import { z } from 'zod';
import { executarComando, type Comando, type Linha } from '../../comandos/executar';
import { parcelasAReceber } from '../../comandos/valores-a-receber';
import type { Banco } from '../../db/abrir';
import { normalizarTexto } from '../texto';
import { confirmadoSolto, daBusca, lancamentoOuFalhar, lerNovos, type NovoDoBanco } from './novos';
import { perguntarUmaVez } from './pergunta';

export const CHAVE_A_RECEBER = 'a_receber:';
const TOLERANCIA = 10;

interface Candidato {
  id: number;
  nome: string;
  numero: number;
  falta: number;
  peloDocumento: boolean;
}

/** "João" está em "JOAO DA SILVA": todas as palavras do cadastro, inteiras, no nome que o banco mostrou. */
function mesmoNome(pessoa: string, doBanco: string): boolean {
  const palavras = new Set(normalizarTexto(doBanco).split(/[^\p{L}\p{N}]+/u));
  const procuradas = normalizarTexto(pessoa)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  return procuradas.length > 0 && procuradas.every((p) => palavras.has(p));
}

/** A primeira parcela em aberto de cada valor que aquela pessoa deve, a de valor mais perto primeiro. */
function candidatos(db: Banco, valores: Linha[], n: NovoDoBanco): Candidato[] {
  return valores
    .flatMap((v) => {
      const documento = v['documento'] as string | null;
      const peloDocumento = documento !== null && documento === n.documento_contraparte;
      // Com o documento cadastrado, um nome parecido é outra pessoa.
      const doNome =
        documento === null &&
        mesmoNome(String(v['pessoa']), `${n.nome_contraparte ?? ''} ${n.descricao_banco}`);
      if (!peloDocumento && !doNome) return [];
      const parcelas = parcelasAReceber(db, v);
      const aberta = parcelas.find((p) => p.falta_centavos > 0);
      if (!aberta) return [];
      return [
        {
          id: v['id'] as number,
          nome: `${String(v['descricao'])} (${aberta.numero}/${parcelas.length})`,
          numero: aberta.numero,
          falta: aberta.falta_centavos,
          peloDocumento,
        },
      ];
    })
    .sort((a, b) => Math.abs(a.falta - n.valor_centavos) - Math.abs(b.falta - n.valor_centavos));
}

const comandoRecebeuDaPessoa: Comando<{ lancamento_id: number; valor_id: number; numero: number }, null> = {
  nome: 'recebeu_da_pessoa',
  esquema: z.object({
    lancamento_id: z.number().int().positive(),
    valor_id: z.number().int().positive(),
    numero: z.number().int().positive(),
  }),
  executar(reg, { lancamento_id, valor_id, numero }, tx) {
    const l = lancamentoOuFalhar(tx, lancamento_id);
    const v = tx.$client.prepare('SELECT * FROM valor_a_receber WHERE id = ?').get(valor_id) as Linha;
    // O dinheiro conta no mês em que entrou (RN07): o mês do lançamento não muda.
    reg.atualizar('lancamento', lancamento_id, {
      valor_a_receber_id: valor_id,
      numero_parcela: numero,
      ligacao_definida_por: 'regra',
    });
    return {
      descricao: `${String(v['pessoa'])} pagou ${formatarReais(Number(l['valor_centavos']))}: ${String(v['descricao'])} (${numero}/${String(v['numero_parcelas'])})`,
      resultado: null,
    };
  },
};

export function reconhecerQuemPagou(db: Banco, brutosNovos: number[], execucaoId: number): void {
  const valores = db.$client
    .prepare('SELECT * FROM valor_a_receber WHERE excluido_em IS NULL ORDER BY id')
    .all() as Linha[];
  if (valores.length === 0) return;
  const comPergunta = db.$client.prepare(
    "SELECT 1 FROM pergunta WHERE lancamento_id = ? AND tipo = 'ligacao' LIMIT 1",
  );
  for (const n of lerNovos(db, brutosNovos)) {
    if (!confirmadoSolto(n) || n.sentido !== 'entra' || n.tipo_conta !== 'conta') continue;
    if (comPergunta.get(n.id)) continue;
    const [melhor] = candidatos(db, valores, n);
    if (!melhor) continue;
    if (melhor.peloDocumento && Math.abs(melhor.falta - n.valor_centavos) * TOLERANCIA <= melhor.falta) {
      executarComando(
        db,
        comandoRecebeuDaPessoa,
        { lancamento_id: n.id, valor_id: melhor.id, numero: melhor.numero },
        daBusca(execucaoId, 'a_receber', n.id),
      );
      continue;
    }
    perguntarUmaVez(
      db,
      {
        tipo: 'ligacao',
        texto: `Entraram ${formatarReais(n.valor_centavos)} de ${n.nome_contraparte ?? n.descricao}. É de ${melhor.nome}, em que faltam ${formatarReais(melhor.falta)}?`,
        opcoes: ['Sim', 'Não'],
        chave: `${CHAVE_A_RECEBER}${n.id}:${melhor.id}:${melhor.numero}`,
        lancamento_id: n.id,
        mes: n.mes_caixa,
      },
      execucaoId,
    );
  }
}

/**
 * RN05, RN07: o que contava como certo e não veio até o mês fechar deixa de contar. A revisão avisa, uma vez por
 * parcela, para o dinheiro não sumir calado da sobra.
 */
export function avisarCertoQueNaoVeio(db: Banco, hoje: Data, execucaoId: number): void {
  const mesPassado = somarMeses(mesDe(hoje), -1);
  const certos = db.$client
    .prepare('SELECT * FROM valor_a_receber WHERE excluido_em IS NULL AND conta_como_certo = 1 ORDER BY id')
    .all() as Linha[];
  for (const v of certos) {
    // Cadastrado depois do mês fechar: nunca contou nele.
    if (mesDe(hojeEmSaoPaulo(new Date(String(v['criado_em'])))) > mesPassado) continue;
    const parcelas = parcelasAReceber(db, v);
    const falta = parcelas.find((p) => p.mes === mesPassado && p.falta_centavos > 0);
    if (!falta) continue;
    perguntarUmaVez(
      db,
      {
        tipo: 'aviso',
        texto: `Faltam ${formatarReais(falta.falta_centavos)} de ${String(v['descricao'])} (${falta.numero}/${parcelas.length}), que contavam como certo no mês passado. Agora só contam quando entrarem. Se não vierem mais, dá para mudar em Ajustes, A receber.`,
        opcoes: ['Ok'],
        chave: `certo_nao_veio:${String(v['id'])}:${falta.numero}`,
      },
      execucaoId,
    );
  }
}
