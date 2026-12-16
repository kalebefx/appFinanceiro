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
  type Mes,
} from '@appfinanceiro/core';
import { z } from 'zod';
import type { Banco } from '../../db/abrir';
import { mes } from '../../comandos/cadastro';
import { executarComando, type Comando } from '../../comandos/executar';
import { carregarDadosSobra } from '../../sobra/carregar';
import type { CartaoConhecido, Conhecidos } from './conhecidos';
import { diasEntre } from './datas';
import { confirmadoSolto, daBusca, lancamentoOuFalhar, lerNovos } from './novos';

/** A categoria da Pluggy do pagamento de cartão, a confirmar com dados reais (Tarefa 0). */
export const CATEGORIA_PAGAMENTO_DE_CARTAO = 'Credit card payment';

const DIAS_DO_VENCIMENTO = 10;

const id = z.number().int().positive();

interface LigarFatura {
  lancamento_id: number;
  cartao_id: number;
  fatura_mes: string;
  /** A parte sem compra registrada, do core (`parteSemRegistro`), para o aviso. */
  sem_registro_centavos: number;
}

const comandoLigarFatura: Comando<LigarFatura, null> = {
  nome: 'ligar_fatura',
  esquema: z.object({
    lancamento_id: id,
    cartao_id: id,
    fatura_mes: mes,
    sem_registro_centavos: z.number().int().min(0),
  }),
  executar(reg, { lancamento_id, cartao_id, fatura_mes, sem_registro_centavos }, tx) {
    const l = lancamentoOuFalhar(tx, lancamento_id);
    reg.atualizar('lancamento', lancamento_id, {
      estado: 'fora_da_conta',
      motivo_fora: 'fatura',
      fatura_cartao_id: cartao_id,
      fatura_mes,
      ligacao_definida_por: 'regra',
      estado_definido_por: 'regra',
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
  },
};

const comandoPerguntarCartao: Comando<{ lancamento_id: number; cartoes: string[] }, null> = {
  nome: 'perguntar_cartao_da_fatura',
  esquema: z.object({ lancamento_id: id, cartoes: z.array(z.string()).min(1) }),
  executar(reg, { lancamento_id, cartoes }, tx) {
    const l = lancamentoOuFalhar(tx, lancamento_id);
    const valor = formatarReais(Number(l['valor_centavos']));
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

/** A fatura do cartão com o vencimento mais perto da data do pagamento, a até 10 dias. */
function faturaPerto(cartao: CartaoConhecido, data: Data): Fatura | null {
  let perto: { fatura: Fatura; dias: number } | null = null;
  for (const desvio of [-1, 0, 1]) {
    const mesDaFatura = somarMeses(mesDe(data), desvio);
    const dias = Math.abs(diasEntre(vencimentoDaFatura(mesDaFatura, cartao), data));
    if (dias <= DIAS_DO_VENCIMENTO && (perto === null || dias < perto.dias)) {
      perto = { fatura: { cartao, mes: mesDaFatura }, dias };
    }
  }
  return perto?.fatura ?? null;
}

/** A fatura cujo total registrado está mais perto do valor pago; empate não é claro. */
function maisPerto(faturas: Fatura[], valor: number, total: (f: Fatura) => number): Fatura | null {
  const [primeira, segunda] = faturas
    .map((fatura) => ({ fatura, distancia: Math.abs(total(fatura) - valor) }))
    .sort((a, b) => a.distancia - b.distancia);
  if (!primeira || (segunda && segunda.distancia === primeira.distancia)) return null;
  return primeira.fatura;
}

export function ligarPagamentosDeFatura(
  db: Banco,
  brutosNovos: number[],
  conhecidos: Conhecidos,
  execucaoId: number,
  hoje: Data,
): void {
  if (conhecidos.cartoes.length === 0) return;
  const pagamentos = lerNovos(db, brutosNovos).filter(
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
        { lancamento_id: p.id, cartoes: conhecidos.cartoes.map((c) => c.apelido) },
        daBusca(execucaoId, 'fatura_pergunta', p.id),
      );
    }
  }
}
