// Lê do banco o que a conta da sobra precisa (design 5.7): os cadastros sem `excluido_em` (cartões, compras
// parceladas, dívidas, contas futuras e desejos planejados também), o nome das entradas e contas excluídas, as exceções, os lançamentos e os ajustes. A conta em si fica toda no packages/core; aqui só se lê e se dá forma.
import type {
  AjusteSobra,
  CartaoSobra,
  CompraParceladaSobra,
  ContaFixaSobra,
  ContaFuturaSobra,
  DadosSobra,
  Data,
  DesejoSobra,
  DividaSobra,
  EntradaSobra,
  ExcecaoSobra,
  ExcluidoSobra,
  GuardadoInicialSobra,
  LancamentoSobra,
  ReservaSobra,
  ValorAReceberSobra,
} from '@appfinanceiro/core';
import type { Banco } from '../db/abrir';

interface LinhaEntrada {
  id: number;
  nome: string;
  valor_centavos: number;
  certeza: EntradaSobra['certeza'];
  recorrente: number;
  dia_inicio: number | null;
  dia_fim: number | null;
  mes: string | null;
}

interface LinhaContaFixa {
  id: number;
  nome: string;
  valor_centavos: number;
  dia_vencimento: number;
}

interface LinhaStatus {
  conta_fixa_id: number;
  status: ContaFixaSobra['status'][number]['status'];
  desde_mes: string;
}

export type LinhaLancamento = Omit<LancamentoSobra, 'ocupa'>;

interface LinhaOcupa {
  lancamento_id: number;
  entrada_id: number | null;
  conta_fixa_id: number | null;
}

export function carregarDadosSobra(db: Banco, hoje: Data): DadosSobra {
  const ler = <T>(sql: string): T[] => db.$client.prepare(sql).all() as T[];

  // Entrada de um mês só pode vir sem janela: espera o mês inteiro (o dia 31 vira o último dia do mês).
  const entradas: EntradaSobra[] = ler<LinhaEntrada>(
    `SELECT id, nome, valor_centavos, certeza, recorrente, dia_inicio, dia_fim, mes
       FROM entrada WHERE excluido_em IS NULL ORDER BY id`,
  ).map((e) => ({
    id: e.id,
    nome: e.nome,
    valor_centavos: e.valor_centavos,
    certeza: e.certeza,
    recorrente: e.recorrente === 1,
    dia_inicio: e.dia_inicio ?? 1,
    dia_fim: e.dia_fim ?? 31,
    mes: e.mes,
  }));

  const status = ler<LinhaStatus>(
    'SELECT conta_fixa_id, status, desde_mes FROM conta_fixa_status ORDER BY desde_mes, id',
  );
  const contas_fixas: ContaFixaSobra[] = ler<LinhaContaFixa>(
    `SELECT id, nome, valor_centavos, dia_vencimento
       FROM conta_fixa WHERE excluido_em IS NULL ORDER BY id`,
  ).map((f) => ({
    ...f,
    status: status
      .filter((s) => s.conta_fixa_id === f.id)
      .map((s) => ({ status: s.status, desde_mes: s.desde_mes })),
  }));

  const excecoes = ler<ExcecaoSobra>(
    'SELECT entrada_id, mes, tipo, data_nova FROM excecao_mes ORDER BY mes, id',
  );

  const ocupacoes = lerOcupacoes(db);
  const lancamentos: LancamentoSobra[] = ler<LinhaLancamento>(
    `SELECT id, sentido, valor_centavos, data, mes_caixa, estado, entrada_id, conta_fixa_id, cartao_id,
            compra_parcelada_id, numero_parcela, divida_id, desejo_id, conta_futura_id, valor_a_receber_id, fatura_cartao_id, fatura_mes, motivo_fora
       FROM lancamento ORDER BY data, id`,
  ).map((l) => ({ ...l, ocupa: ocupaDe(l, ocupacoes) }));

  const cartoes = ler<CartaoSobra>(
    `SELECT id, apelido, dia_fechamento, dia_vencimento FROM cartao WHERE excluido_em IS NULL ORDER BY id`,
  );

  const compras_parceladas = ler<CompraParceladaSobra>(
    `SELECT id, descricao, cartao_id, numero_parcelas, valor_parcela_centavos, primeira_parcela_centavos,
            primeiro_mes
       FROM compra_parcelada WHERE excluido_em IS NULL ORDER BY id`,
  );

  const dividas = ler<DividaSobra>(
    `SELECT id, descricao, numero_parcelas, valor_parcela_centavos, primeira_parcela_centavos, primeiro_mes
       FROM divida WHERE excluido_em IS NULL ORDER BY id`,
  );

  const contas_futuras = ler<ContaFuturaSobra>(
    `SELECT id, descricao, valor_centavos, vencimento
       FROM conta_futura WHERE excluido_em IS NULL ORDER BY vencimento, id`,
  );

  const valores_a_receber = ler<Omit<ValorAReceberSobra, 'conta_como_certo'> & { conta_como_certo: number }>(
    `SELECT id, descricao, numero_parcelas, valor_parcela_centavos, primeira_parcela_centavos, primeiro_mes,
            conta_como_certo
       FROM valor_a_receber WHERE excluido_em IS NULL ORDER BY id`,
  ).map((v): ValorAReceberSobra => ({ ...v, conta_como_certo: v.conta_como_certo === 1 }));

  // Só os planejados: o comprado já é lançamento ou compra parcelada, e o desistido não conta.
  const desejos = ler<DesejoSobra>(
    `SELECT id, descricao, numero_parcelas, valor_parcela_centavos, primeira_parcela_centavos, mes
       FROM desejo WHERE situacao = 'planejado' AND excluido_em IS NULL ORDER BY id`,
  );

  // Só para dar nome ao que já caiu ou já foi pago (RN03): a previsão deles não conta.
  const excluidos = ler<ExcluidoSobra>(
    `SELECT 'entrada' AS tipo, id, nome, valor_centavos, NULL AS numero_parcelas
       FROM entrada WHERE excluido_em IS NOT NULL
      UNION ALL
     SELECT 'conta_fixa', id, nome, valor_centavos, NULL FROM conta_fixa WHERE excluido_em IS NOT NULL
      UNION ALL
     SELECT 'conta_futura', id, descricao, valor_centavos, NULL FROM conta_futura WHERE excluido_em IS NOT NULL
      UNION ALL
     SELECT 'compra_parcelada', id, descricao, valor_parcela_centavos, numero_parcelas
       FROM compra_parcelada WHERE excluido_em IS NOT NULL
      UNION ALL
     SELECT 'divida', id, descricao, valor_parcela_centavos, numero_parcelas
       FROM divida WHERE excluido_em IS NOT NULL
      UNION ALL
     SELECT 'valor_a_receber', id, descricao, valor_parcela_centavos, numero_parcelas
       FROM valor_a_receber WHERE excluido_em IS NOT NULL`,
  );

  const ajustes = ler<AjusteSobra>(
    `SELECT desde_mes, dia_a_dia_centavos, folga_pct_centesimos, folga_minima_centavos
       FROM ajuste_sobra ORDER BY desde_mes`,
  );

  const reservas = ler<ReservaSobra>(
    'SELECT id, mes, valor_centavos, desejo_id FROM reserva_guardado ORDER BY mes, id',
  );
  const [guardado_inicial = null] = ler<GuardadoInicialSobra>(
    'SELECT valor_centavos, mes_inicio FROM guardado_inicial',
  );

  return {
    hoje,
    entradas,
    contas_fixas,
    excecoes,
    lancamentos,
    ajustes,
    cartoes,
    compras_parceladas,
    dividas,
    valores_a_receber,
    contas_futuras,
    desejos,
    excluidos,
    reservas,
    guardado_inicial,
  };
}

/**
 * RN03: a pergunta de ligação ainda sem resposta faz o lançamento ocupar a previsão dela (a mais antiga, se houver
 * mais de uma). As somas de lançamentos leem o mesmo, para saber o que é estorno (RN08).
 */
export function lerOcupacoes(db: Banco): Map<number, NonNullable<LancamentoSobra['ocupa']>> {
  const ocupa = new Map<number, NonNullable<LancamentoSobra['ocupa']>>();
  const perguntas = db.$client
    .prepare(
      `SELECT lancamento_id, entrada_id, conta_fixa_id FROM pergunta
        WHERE tipo = 'ligacao' AND resposta IS NULL AND lancamento_id IS NOT NULL
          AND (entrada_id IS NOT NULL OR conta_fixa_id IS NOT NULL)
        ORDER BY id`,
    )
    .all() as LinhaOcupa[];
  for (const p of perguntas) {
    if (ocupa.has(p.lancamento_id)) continue;
    ocupa.set(
      p.lancamento_id,
      p.conta_fixa_id !== null
        ? { tipo: 'conta_fixa', id: p.conta_fixa_id }
        : { tipo: 'entrada', id: p.entrada_id as number },
    );
  }
  return ocupa;
}

/** Lançamento que já tem ligação não ocupa nada. */
export function ocupaDe(
  l: LinhaLancamento,
  ocupacoes: Map<number, NonNullable<LancamentoSobra['ocupa']>>,
): LancamentoSobra['ocupa'] {
  const ligado =
    l.entrada_id !== null ||
    l.conta_fixa_id !== null ||
    l.compra_parcelada_id !== null ||
    l.divida_id !== null ||
    l.valor_a_receber_id !== null ||
    l.desejo_id !== null ||
    l.conta_futura_id !== null ||
    l.fatura_cartao_id !== null;
  return ligado ? null : (ocupacoes.get(l.id) ?? null);
}
