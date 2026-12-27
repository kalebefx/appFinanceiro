// Passo 4 da esteira (RN10): o pagamento da fatura na conta corrente não é gasto novo. Fica fora da conta, ligado
// ao cartão e ao mês da fatura (`fatura_cartao_id`, `fatura_mes`), e o core conta só a parte sem compra registrada,
// que aparece "a conferir" no mês (linha `fatura_sem_registro`), e a revisão avisa uma vez por fatura.
// - O mês é o da fatura com o vencimento mais perto da data do pagamento, a até 10 dias.
// - Com um cartão só, é ele. Com mais de um, vale o que tem as compras registradas mais perto do valor pago.
// - Sem um cartão claro, o pagamento continua contando inteiro, a conferir, e a revisão pergunta de qual cartão é.
// Roda depois de todas as contas da busca, para o total de cada fatura já ter as compras que chegaram nela.
import {
  comprasDaFatura,
  formatarReais,
  mesDe,
  parteSemRegistro,
  somarMeses,
  vencimentoDaFatura,
  type Data,
  type DiasDoCartao,
  type Mes,
} from '@appfinanceiro/core';
import { z } from 'zod';
import type { Banco } from '../../db/abrir';
import { mes } from '../../comandos/cadastro';
import { executarComando, type Comando, type Registro } from '../../comandos/executar';
import { carregarDadosSobra } from '../../sobra/carregar';
import type { CartaoConhecido, Conhecidos } from './conhecidos';
import { diasEntre } from './datas';
import { confirmadoSolto, daBusca, lancamentoOuFalhar, lerNovos, nuncaPassou } from './novos';

/** A categoria da Pluggy do pagamento de cartão, a confirmar com dados reais (Tarefa 0). */
export const CATEGORIA_PAGAMENTO_DE_CARTAO = 'Credit card payment';

const DIAS_DO_VENCIMENTO = 10;

const id = z.number().int().positive();

export interface LigarFatura {
  lancamento_id: number;
  cartao_id: number;
  fatura_mes: string;
  /** A parte sem compra registrada, do core (`parteSemRegistro`), para o aviso. */
  sem_registro_centavos: number;
}

/**
 * Liga o pagamento à fatura e avisa, uma vez por fatura, a parte sem compra registrada. Usada pela busca
 * (`regra`) e pela resposta da pessoa à pergunta "é de qual cartão?" (`pessoa`).
 */
export function ligarFatura(
  reg: Registro,
  tx: Banco,
  { lancamento_id, cartao_id, fatura_mes, sem_registro_centavos }: LigarFatura,
  definidoPor: 'regra' | 'pessoa',
): { descricao: string; resultado: null } {
  const l = lancamentoOuFalhar(tx, lancamento_id);
  reg.atualizar('lancamento', lancamento_id, {
    estado: 'fora_da_conta',
    motivo_fora: 'fatura',
    fatura_cartao_id: cartao_id,
    fatura_mes,
    ligacao_definida_por: definidoPor,
    estado_definido_por: definidoPor,
  });

  // O aviso de uma vez só por fatura (modelo de dados, bloco 6, item 1). O número da tela continua vindo do
  // core na hora: cadastrar a compra que faltava zera a linha "a conferir" do mês (RF42).
  const chave = `fatura_sem_registro:${cartao_id}:${fatura_mes}`;
  const jaAvisou = tx.$client.prepare('SELECT 1 FROM pergunta WHERE chave = ?').get(chave);
  if (sem_registro_centavos > 0 && !jaAvisou) {
    const apelido = tx.$client.prepare('SELECT apelido FROM cartao WHERE id = ?').pluck().get(cartao_id);
    reg.inserir('pergunta', {
      tipo: 'aviso',
      texto: `${formatarReais(sem_registro_centavos)} da fatura do ${String(apelido)} sem compras registradas.`,
      opcoes_json: JSON.stringify(['Ok']),
      chave,
      lancamento_id,
      mes: l['mes_caixa'],
      criada_por: 'busca',
    });
  }
  return {
    descricao: `Pagamento da fatura de ${fatura_mes}, fora da conta: ${formatarReais(Number(l['valor_centavos']))}`,
    resultado: null,
  };
}

/** A pergunta aberta com os cartões de antes sai quando a busca decide de novo. */
function apagarPerguntaDoCartao(reg: Registro, tx: Banco, lancamentoId: number): void {
  const aberta = tx.$client
    .prepare('SELECT id FROM pergunta WHERE chave = ? AND resposta IS NULL')
    .pluck()
    .get(`fatura:${lancamentoId}`) as number | undefined;
  if (aberta !== undefined) reg.apagar('pergunta', aberta);
}

const comandoLigarFatura: Comando<LigarFatura, null> = {
  nome: 'ligar_fatura',
  esquema: z.object({
    lancamento_id: id,
    cartao_id: id,
    fatura_mes: mes,
    sem_registro_centavos: z.number().int().min(0),
  }),
  executar(reg, entrada, tx) {
    apagarPerguntaDoCartao(reg, tx, entrada.lancamento_id);
    return ligarFatura(reg, tx, entrada, 'regra');
  },
};

const comandoPerguntarCartao: Comando<{ lancamento_id: number; cartoes: string[] }, null> = {
  nome: 'perguntar_cartao_da_fatura',
  esquema: z.object({ lancamento_id: id, cartoes: z.array(z.string()).min(1) }),
  executar(reg, { lancamento_id, cartoes }, tx) {
    const l = lancamentoOuFalhar(tx, lancamento_id);
    const valor = formatarReais(Number(l['valor_centavos']));
    apagarPerguntaDoCartao(reg, tx, lancamento_id);
    reg.inserir('pergunta', {
      tipo: 'ligacao',
      texto: `O pagamento de fatura de ${valor} é de qual cartão?`,
      opcoes_json: JSON.stringify(cartoes),
      chave: `fatura:${lancamento_id}`,
      lancamento_id,
      mes: l['mes_caixa'],
      criada_por: 'busca',
    });
    return { descricao: `Perguntou de qual cartão é o pagamento de fatura de ${valor}`, resultado: null };
  },
};

interface Fatura {
  cartao: CartaoConhecido;
  mes: Mes;
}

/** O mês da fatura com o vencimento mais perto da data, e a quantos dias ele está. */
function vencimentoMaisPerto(cartao: DiasDoCartao, data: Data): { mes: Mes; dias: number } {
  return [-1, 0, 1]
    .map((desvio) => somarMeses(mesDe(data), desvio))
    .map((m) => ({ mes: m, dias: Math.abs(diasEntre(vencimentoDaFatura(m, cartao), data)) }))
    .reduce((perto, f) => (f.dias < perto.dias ? f : perto));
}

/** A fatura do cartão com o vencimento mais perto da data do pagamento, a até 10 dias. */
function faturaPerto(cartao: CartaoConhecido, data: Data): Fatura | null {
  const { mes: mesDaFatura, dias } = vencimentoMaisPerto(cartao, data);
  return dias <= DIAS_DO_VENCIMENTO ? { cartao, mes: mesDaFatura } : null;
}

/**
 * A pessoa disse de qual cartão é o pagamento (resposta à pergunta da busca): liga na fatura com o vencimento
 * mais perto da data, sem o limite de 10 dias, porque agora quem decidiu foi ela.
 */
export function ligarFaturaDaPessoa(
  reg: Registro,
  tx: Banco,
  lancamentoId: number,
  cartaoId: number,
  hoje: Data,
) {
  const cartao = tx.$client
    .prepare('SELECT dia_fechamento, dia_vencimento FROM cartao WHERE id = ?')
    .get(cartaoId) as DiasDoCartao;
  const dados = carregarDadosSobra(tx, hoje);
  const pagamento = dados.lancamentos.find((l) => l.id === lancamentoId);
  if (!pagamento) throw new Error(`O pagamento ${lancamentoId} não está nos dados da sobra.`);
  const faturaMes = vencimentoMaisPerto(cartao, pagamento.data).mes;
  const semRegistro = parteSemRegistro(
    { ...pagamento, fatura_cartao_id: cartaoId, fatura_mes: faturaMes },
    dados,
  );
  return ligarFatura(
    reg,
    tx,
    {
      lancamento_id: lancamentoId,
      cartao_id: cartaoId,
      fatura_mes: faturaMes,
      sem_registro_centavos: semRegistro,
    },
    'pessoa',
  );
}

/** A fatura cujo total registrado está mais perto do valor pago; empate não é claro. */
function maisPerto(faturas: Fatura[], valor: number, total: (f: Fatura) => number): Fatura | null {
  const [primeira, segunda] = faturas
    .map((fatura) => ({ fatura, distancia: Math.abs(total(fatura) - valor) }))
    .sort((a, b) => a.distancia - b.distancia);
  if (!primeira || (segunda && segunda.distancia === primeira.distancia)) return null;
  return primeira.fatura;
}

/**
 * Os pagamentos que chegaram antes de existir um cartão: a busca ainda não ligou nem perguntou de qual é. E os que têm
 * a pergunta aberta com outros cartões: um saiu, mudou de nome ou foi cadastrado depois, e a resposta certa não está lá.
 */
function pagamentosQueEsperavam(db: Banco, cartoes: string[]): number[] {
  return db.$client
    .prepare(
      `SELECT b.id FROM lancamento l JOIN lancamento_bruto b ON b.id = l.lancamento_bruto_id
       WHERE b.categoria_pluggy = ? AND l.estado = 'interpretado' AND l.sentido = 'sai'
         AND ${nuncaPassou("'ligar_fatura'")}
         AND NOT EXISTS (SELECT 1 FROM pergunta p WHERE p.chave = 'fatura:' || l.id
           AND (p.resposta IS NOT NULL OR p.opcoes_json = ?))
       ORDER BY b.id`,
    )
    .pluck()
    .all(CATEGORIA_PAGAMENTO_DE_CARTAO, JSON.stringify(cartoes)) as number[];
}

export function ligarPagamentosDeFatura(
  db: Banco,
  brutosNovos: number[],
  conhecidos: Conhecidos,
  execucaoId: number,
  hoje: Data,
): void {
  if (conhecidos.cartoes.length === 0) return;
  const apelidos = conhecidos.cartoes.map((c) => c.apelido);
  const pagamentos = lerNovos(db, [
    ...new Set([...pagamentosQueEsperavam(db, apelidos), ...brutosNovos]),
  ]).filter(
    (n) =>
      confirmadoSolto(n) &&
      n.tipo_conta === 'conta' &&
      n.sentido === 'sai' &&
      n.categoria_pluggy === CATEGORIA_PAGAMENTO_DE_CARTAO,
  );
  if (pagamentos.length === 0) return;
  // Lidos uma vez, depois de todas as contas da busca: as compras que chegaram agora já contam.
  const dados = carregarDadosSobra(db, hoje);
  const totalDa = (f: Fatura) => comprasDaFatura(f.cartao.id, f.mes, dados);

  for (const p of pagamentos) {
    const faturas = conhecidos.cartoes.flatMap((c) => faturaPerto(c, p.data) ?? []);
    const fatura = faturas.length === 1 ? faturas[0]! : maisPerto(faturas, p.valor_centavos, totalDa);
    if (fatura) {
      const pagamento = dados.lancamentos.find((l) => l.id === p.id);
      if (!pagamento) throw new Error(`O pagamento ${p.id} não está nos dados da sobra.`);
      const semRegistro = parteSemRegistro(
        { ...pagamento, fatura_cartao_id: fatura.cartao.id, fatura_mes: fatura.mes },
        dados,
      );
      executarComando(
        db,
        comandoLigarFatura,
        {
          lancamento_id: p.id,
          cartao_id: fatura.cartao.id,
          fatura_mes: fatura.mes,
          sem_registro_centavos: semRegistro,
        },
        daBusca(execucaoId, 'fatura', p.id),
      );
    } else {
      executarComando(
        db,
        comandoPerguntarCartao,
        { lancamento_id: p.id, cartoes: apelidos },
        daBusca(execucaoId, 'fatura_pergunta', p.id),
      );
    }
  }
}
