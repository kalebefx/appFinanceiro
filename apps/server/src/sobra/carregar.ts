// Lê do banco o que a conta da sobra precisa (design 5.7): os cadastros sem `excluido_em`, as exceções,
// os lançamentos e os ajustes. A conta em si fica toda no packages/core; aqui só se lê e se dá forma.
import type {
  AjusteSobra,
  ContaFixaSobra,
  DadosSobra,
  Data,
  EntradaSobra,
  ExcecaoSobra,
  LancamentoSobra,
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

  // Cartão, parcelas, fatura e o "a conferir" (RN03) chegam vazios até a Tarefa 4 da S02 ler as tabelas novas.
  const lancamentos: LancamentoSobra[] = ler<
    Pick<
      LancamentoSobra,
      'id' | 'sentido' | 'valor_centavos' | 'data' | 'mes_caixa' | 'estado' | 'entrada_id' | 'conta_fixa_id'
    >
  >(
    `SELECT id, sentido, valor_centavos, data, mes_caixa, estado, entrada_id, conta_fixa_id
       FROM lancamento ORDER BY data, id`,
  ).map((l) => ({
    ...l,
    cartao_id: null,
    compra_parcelada_id: null,
    numero_parcela: null,
    fatura_cartao_id: null,
    fatura_mes: null,
    motivo_fora: null,
    ocupa: null,
  }));

  const ajustes = ler<AjusteSobra>(
    `SELECT desde_mes, dia_a_dia_centavos, folga_pct_centesimos, folga_minima_centavos
       FROM ajuste_sobra ORDER BY desde_mes`,
  );

  return {
    hoje,
    entradas,
    contas_fixas,
    excecoes,
    lancamentos,
    ajustes,
    cartoes: [],
    compras_parceladas: [],
  };
}
