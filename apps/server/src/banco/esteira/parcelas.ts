// A parcela que vem do banco (RN09, RN21): a compra no cartão com "parcela 3 de 5" liga numa compra parcelada do
// mesmo cartão, com o mesmo número de parcelas e o valor da parcela a até R$ 0,05. Sem nenhuma, a busca cria a
// compra (decisão 3 do plano da S02), com o 1º mês contado para trás pelo número da parcela. O lançamento passa a
// pesar no mês daquela parcela, e as seguintes aparecem nos meses delas.
import { formatarReais, parcelasDe, somarMeses, type Mes } from '@appfinanceiro/core';
import { z } from 'zod';
import type { Banco } from '../../db/abrir';
import { ErroApi } from '../../erros';
import { executarComando, type Comando, type Linha, type Registro } from '../../comandos/executar';
import { parcelaLigada, type CompraConhecida, type Conhecidos } from './conhecidos';
import { confirmadoSolto, daBusca, lancamentoOuFalhar, lerNovos, type NovoDoBanco } from './novos';

const DIFERENCA_DA_PARCELA = 5;

const id = z.number().int().positive();

/** O mês da parcela `numero` da compra (RN09). */
function mesDaParcela(compra: Linha, numero: number): Mes {
  const parcela = parcelasDe({
    numero_parcelas: Number(compra['numero_parcelas']),
    valor_parcela_centavos: Number(compra['valor_parcela_centavos']),
    primeira_parcela_centavos: Number(compra['primeira_parcela_centavos']),
    primeiro_mes: String(compra['primeiro_mes']),
  })[numero - 1];
  if (!parcela) throw new ErroApi('CONFLITO', `A compra não tem a parcela ${numero}.`);
  return parcela.mes;
}

function ligarNaParcela(reg: Registro, lancamentoId: number, compra: Linha, numero: number): void {
  reg.atualizar('lancamento', lancamentoId, {
    compra_parcelada_id: compra['id'],
    numero_parcela: numero,
    ligacao_definida_por: 'regra',
    mes_caixa: mesDaParcela(compra, numero),
  });
}

function descricaoDa(l: Linha, numero: number, total: number): string {
  return `${String(l['descricao'])} (${numero}/${total}, ${formatarReais(Number(l['valor_centavos']))})`;
}

const comandoLigarParcela: Comando<
  { lancamento_id: number; compra_parcelada_id: number; numero_parcela: number },
  null
> = {
  nome: 'ligar_parcela',
  esquema: z.object({ lancamento_id: id, compra_parcelada_id: id, numero_parcela: id }),
  executar(reg, { lancamento_id, compra_parcelada_id, numero_parcela }, tx) {
    const l = lancamentoOuFalhar(tx, lancamento_id);
    const compra = tx.$client
      .prepare('SELECT * FROM compra_parcelada WHERE id = ?')
      .get(compra_parcelada_id) as Linha | undefined;
    if (!compra) throw new ErroApi('NAO_ENCONTRADO', 'Não achei essa compra parcelada.');
    ligarNaParcela(reg, lancamento_id, compra, numero_parcela);
    return {
      descricao: `Parcela do banco ligada: ${descricaoDa(l, numero_parcela, Number(compra['numero_parcelas']))}`,
      resultado: null,
    };
  },
};

const comandoCriarParceladoDoBanco: Comando<
  { lancamento_id: number; numero_parcela: number; numero_parcelas: number },
  CompraConhecida
> = {
  nome: 'criar_parcelado_do_banco',
  esquema: z.object({ lancamento_id: id, numero_parcela: id, numero_parcelas: z.number().int().min(2) }),
  executar(reg, { lancamento_id, numero_parcela, numero_parcelas }, tx) {
    const l = lancamentoOuFalhar(tx, lancamento_id);
    // Do banco vem só o valor desta parcela: todas ficam com ele.
    const compra: Omit<CompraConhecida, 'id'> = {
      cartao_id: Number(l['cartao_id']),
      numero_parcelas,
      valor_parcela_centavos: Number(l['valor_centavos']),
      primeira_parcela_centavos: Number(l['valor_centavos']),
      primeiro_mes: somarMeses(String(l['mes_caixa']), 1 - numero_parcela),
    };
    const compraId = reg.inserir('compra_parcelada', {
      ...compra,
      descricao: l['descricao'],
      categoria_id: l['categoria_id'],
    });
    ligarNaParcela(reg, lancamento_id, { ...compra, id: compraId }, numero_parcela);
    return {
      descricao: `Compra parcelada vinda do banco: ${descricaoDa(l, numero_parcela, numero_parcelas)}`,
      resultado: { ...compra, id: compraId },
    };
  },
};

/** A compra parcelada desta parcela, com ela ainda livre: a do mês certo, se houver mais de uma parecida. */
function compraDaParcela(
  conhecidos: Conhecidos,
  n: NovoDoBanco,
  cartaoId: number,
  numero: number,
  total: number,
) {
  const parecidas = (conhecidos.comprasDoCartao.get(cartaoId) ?? [])
    .filter(
      (c) => c.numero_parcelas === total && !conhecidos.parcelasLigadas.has(parcelaLigada(c.id, numero)),
    )
    .map((c) => ({ compra: c, parcela: parcelasDe(c)[numero - 1] }))
    .filter(
      ({ parcela }) => parcela && Math.abs(parcela.valor_centavos - n.valor_centavos) <= DIFERENCA_DA_PARCELA,
    );
  return (parecidas.find(({ parcela }) => parcela?.mes === n.mes_caixa) ?? parecidas[0])?.compra;
}

export function ligarParcelas(
  db: Banco,
  brutosNovos: number[],
  conhecidos: Conhecidos,
  execucaoId: number,
): void {
  for (const n of lerNovos(db, brutosNovos)) {
    if (!n.parcela || n.cartao_id === null || !confirmadoSolto(n)) continue;
    const { numero, total } = n.parcela;
    if (total < 2 || numero < 1 || numero > total) continue;

    let compra = compraDaParcela(conhecidos, n, n.cartao_id, numero, total);
    if (compra) {
      executarComando(
        db,
        comandoLigarParcela,
        { lancamento_id: n.id, compra_parcelada_id: compra.id, numero_parcela: numero },
        daBusca(execucaoId, 'parcela', n.id),
      );
    } else {
      compra = executarComando(
        db,
        comandoCriarParceladoDoBanco,
        { lancamento_id: n.id, numero_parcela: numero, numero_parcelas: total },
        daBusca(execucaoId, 'parcelado', n.id),
      ).resultado;
      // As parcelas seguintes desta mesma busca ligam na compra que acabou de nascer.
      conhecidos.comprasDoCartao.set(n.cartao_id, [
        ...(conhecidos.comprasDoCartao.get(n.cartao_id) ?? []),
        compra,
      ]);
    }
    conhecidos.parcelasLigadas.add(parcelaLigada(compra.id, numero));
  }
}
