// RN23 e RN06: a baixa automática. Um lançamento do banco dá baixa numa entrada ou conta fixa quando bate o
// documento (CPF/CNPJ) ou o nome do extrato, na janela de 7 dias antes a 7 dias depois do vencimento (ou da
// janela da entrada), e o valor está na tolerância. Com baixa, ele vai para o mês da previsão. Na dúvida (valor
// fora da tolerância, ou mais de uma previsão), a revisão pergunta, e até a resposta o lançamento ocupa o lugar
// da previsão (RN03).
import { diaNoMes, fixaAtiva, formatarReais, mesDe, somarMeses, type Mes } from '@appfinanceiro/core';
import { z } from 'zod';
import type { Banco } from '../../db/abrir';
import { ErroApi } from '../../erros';
import { itemAtivo, mes as esquemaMes, mesEscrito } from '../../comandos/cadastro';
import { executarComando, type Comando } from '../../comandos/executar';
import { lerLancamento } from '../../comandos/lancamentos';
import { fecharPerguntaDaPrevisao } from '../../comandos/pergunta-da-previsao';
import { normalizarTexto } from '../texto';
import { diasEntre, maiorData, somarDias } from './datas';
import { perguntarUmaVez } from './pergunta';
import type { DoBanco } from './regras';

const DIAS_DA_JANELA = 7;
/** Valor fixo aceita até 10% de diferença: |real − previsto| × 10 ≤ previsto. */
const TOLERANCIA = 10;

type TipoPrevisao = 'entrada' | 'conta_fixa';

const COMO = {
  entrada: { coluna: 'entrada_id', sentido: 'entra', feito: 'marquei como recebido' },
  conta_fixa: { coluna: 'conta_fixa_id', sentido: 'sai', feito: 'marquei como paga' },
} as const;

interface Previsao {
  tipo: TipoPrevisao;
  id: number;
  nome: string;
  valor_centavos: number;
  /** Fixa que varia e entrada incerta: qualquer valor serve, o real é o que vale. */
  valorLivre: boolean;
  documento: string | null;
  /** O `nome_extrato` já normalizado. */
  nomeExtrato: string | null;
  diaInicio: number;
  diaFim: number;
  /** A data nova que a pessoa informou para a entrada, por mês (RN05): a janela vai até ela. */
  datasNovas: Map<string, string>;
  valeNoMes: (mes: Mes) => boolean;
  /** Só na conta fixa: cada mudança de status (RN24). */
  status: { status: 'ativa' | 'pausada'; desde_mes: string }[];
}

export interface Previsoes {
  lista: Previsao[];
  /** `tipo:id:mes` de cada previsão que já tem baixa no mês. */
  comBaixa: Set<string>;
}

const chaveDaBaixa = (tipo: TipoPrevisao, id: number, mes: Mes) => `${tipo}:${id}:${mes}`;

const comandoBaixaAutomatica: Comando<
  { lancamento_id: number; tipo: TipoPrevisao; previsao_id: number; mes: string },
  null
> = {
  nome: 'baixa_automatica',
  esquema: z.object({
    lancamento_id: z.number().int().positive(),
    tipo: z.enum(['entrada', 'conta_fixa']),
    previsao_id: z.number().int().positive(),
    mes: esquemaMes,
  }),
  executar(reg, { lancamento_id, tipo, previsao_id, mes }, tx) {
    const l = lerLancamento(tx, lancamento_id);
    // RN26: a ligação que alguém já definiu não é trocada pela regra.
    if (l['ligacao_definida_por'] !== null) throw new ErroApi('CONFLITO', 'Esse lançamento já tem ligação.');
    const previsao = itemAtivo(tx, tipo, previsao_id);
    reg.atualizar('lancamento', lancamento_id, {
      [COMO[tipo].coluna]: previsao_id,
      ligacao_definida_por: 'regra',
      mes_caixa: mes,
    });
    fecharPerguntaDaPrevisao(reg, tx, { tipo, id: previsao_id, mes }, 'Apareceu no banco');
    return {
      descricao: `${String(previsao['nome'])} ${formatarReais(Number(l['valor_centavos']))}: ${COMO[tipo].feito}`,
      resultado: null,
    };
  },
};

interface LinhaPrevisao {
  tipo: TipoPrevisao;
  id: number;
  nome: string;
  valor_centavos: number;
  livre: number;
  documento: string | null;
  nome_extrato: string | null;
  dia_inicio: number | null;
  dia_fim: number | null;
  mes: string | null;
  recorrente: number;
}

/** As entradas e contas fixas que o banco reconhece (com documento ou nome do extrato), lidas uma vez por busca. */
export function carregarPrevisoes(db: Banco): Previsoes {
  const ler = <T>(sql: string): T[] => db.$client.prepare(sql).all() as T[];
  const linhas = ler<LinhaPrevisao>(
    `SELECT 'entrada' AS tipo, id, nome, valor_centavos, certeza = 'incerta' AS livre, documento, nome_extrato,
            dia_inicio, dia_fim, mes, recorrente
       FROM entrada WHERE excluido_em IS NULL AND (documento IS NOT NULL OR nome_extrato IS NOT NULL)
     UNION ALL
     SELECT 'conta_fixa', id, nome, valor_centavos, valor_varia, documento, nome_extrato,
            dia_vencimento, dia_vencimento, NULL, 1
       FROM conta_fixa WHERE excluido_em IS NULL AND (documento IS NOT NULL OR nome_extrato IS NOT NULL)
     ORDER BY tipo, id`,
  );
  const datasNovas = new Map<number, Map<string, string>>();
  for (const e of ler<{ entrada_id: number; mes: string; data_nova: string }>(
    "SELECT entrada_id, mes, data_nova FROM excecao_mes WHERE tipo = 'data_nova'",
  )) {
    datasNovas.set(e.entrada_id, (datasNovas.get(e.entrada_id) ?? new Map()).set(e.mes, e.data_nova));
  }
  const status = new Map<number, { status: 'ativa' | 'pausada'; desde_mes: string }[]>();
  for (const s of ler<{ conta_fixa_id: number; status: 'ativa' | 'pausada'; desde_mes: string }>(
    'SELECT conta_fixa_id, status, desde_mes FROM conta_fixa_status',
  )) {
    status.set(s.conta_fixa_id, [...(status.get(s.conta_fixa_id) ?? []), s]);
  }

  const lista = linhas.map((p): Previsao => ({
    tipo: p.tipo,
    id: p.id,
    nome: p.nome,
    valor_centavos: p.valor_centavos,
    valorLivre: p.livre === 1,
    documento: p.documento,
    nomeExtrato: p.nome_extrato === null ? null : normalizarTexto(p.nome_extrato) || null,
    // Entrada de um mês só pode vir sem janela: espera o mês inteiro.
    diaInicio: p.dia_inicio ?? 1,
    diaFim: p.dia_fim ?? 31,
    datasNovas: (p.tipo === 'entrada' && datasNovas.get(p.id)) || new Map(),
    valeNoMes:
      p.tipo === 'conta_fixa'
        ? (mes) => fixaAtiva({ status: status.get(p.id) ?? [] }, mes)
        : (mes) => p.recorrente === 1 || p.mes === mes,
    status: (p.tipo === 'conta_fixa' && status.get(p.id)) || [],
  }));

  const comBaixa = new Set(
    ler<{ entrada_id: number | null; conta_fixa_id: number | null; mes_caixa: string }>(
      `SELECT entrada_id, conta_fixa_id, mes_caixa FROM lancamento
        WHERE estado = 'interpretado' AND (entrada_id IS NOT NULL OR conta_fixa_id IS NOT NULL)`,
    ).map((l) =>
      l.entrada_id !== null
        ? chaveDaBaixa('entrada', l.entrada_id, l.mes_caixa)
        : chaveDaBaixa('conta_fixa', l.conta_fixa_id as number, l.mes_caixa),
    ),
  );
  return { lista, comBaixa };
}

function reconhece(p: Previsao, l: DoBanco): boolean {
  return (
    COMO[p.tipo].sentido === l.sentido &&
    ((p.documento !== null && p.documento === l.documento_contraparte) ||
      (p.nomeExtrato !== null && l.texto.includes(p.nomeExtrato)))
  );
}

/**
 * O mês da previsão em que o lançamento cai: a janela (vencimento, ou do dia de início ao de fim da entrada,
 * esticada até a data nova que a pessoa informou) com 7 dias de folga para cada lado, num mês em que ela vale e ainda não tem baixa. Se dois meses servem,
 * fica o de janela mais perto da data.
 */
function mesDaPrevisao(p: Previsao, l: DoBanco, comBaixa: Set<string>, vale = p.valeNoMes): Mes | undefined {
  let escolhido: Mes | undefined;
  let menor = Infinity;
  for (const mes of [-1, 0, 1].map((n) => somarMeses(mesDe(l.data), n))) {
    if (!vale(mes) || comBaixa.has(chaveDaBaixa(p.tipo, p.id, mes))) continue;
    const inicio = diaNoMes(mes, p.diaInicio);
    const fim = maiorData(diaNoMes(mes, p.diaFim), p.datasNovas.get(mes) ?? '');
    if (l.data < somarDias(inicio, -DIAS_DA_JANELA) || l.data > somarDias(fim, DIAS_DA_JANELA)) continue;
    const distancia = l.data < inicio ? diasEntre(l.data, inicio) : l.data > fim ? diasEntre(fim, l.data) : 0;
    if (distancia < menor) [escolhido, menor] = [mes, distancia];
  }
  return escolhido;
}

const naTolerancia = (p: Previsao, valor: number) =>
  p.valorLivre || Math.abs(valor - p.valor_centavos) * TOLERANCIA <= p.valor_centavos;

/** Dá a baixa, ou pergunta qual é a previsão. */
export function baixaAutomatica(db: Banco, previsoes: Previsoes, l: DoBanco, execucaoId: number): void {
  const candidatos = previsoes.lista
    .filter((p) => reconhece(p, l))
    .flatMap((p) => {
      const mes = mesDaPrevisao(p, l, previsoes.comBaixa);
      return mes === undefined ? [] : [{ previsao: p, mes }];
    });
  if (candidatos.length === 0) return pagouPausada(db, previsoes, l, execucaoId);

  const certos = candidatos.filter((c) => naTolerancia(c.previsao, l.valor_centavos));
  const unico = certos.length === 1 ? certos[0] : undefined;
  if (unico) {
    executarComando(
      db,
      comandoBaixaAutomatica,
      { lancamento_id: l.id, tipo: unico.previsao.tipo, previsao_id: unico.previsao.id, mes: unico.mes },
      { chave: `busca:${execucaoId}:baixa:${l.id}`, quem: 'busca' },
    );
    previsoes.comBaixa.add(chaveDaBaixa(unico.previsao.tipo, unico.previsao.id, unico.mes));
    return;
  }

  // RN23: na dúvida, pergunta. A primeira opção (o valor mais perto) é a que o lançamento ocupa até a resposta.
  const opcoes = (certos.length > 1 ? certos : candidatos).sort(
    (a, b) =>
      Math.abs(a.previsao.valor_centavos - l.valor_centavos) -
      Math.abs(b.previsao.valor_centavos - l.valor_centavos),
  );
  const [primeira] = opcoes as [(typeof opcoes)[number]];
  const valor = `${l.descricao}, ${formatarReais(l.valor_centavos)}`;
  perguntarUmaVez(
    db,
    {
      tipo: 'ligacao',
      texto:
        opcoes.length === 1
          ? `${valor}: é ${primeira.previsao.nome}? A previsão era ${formatarReais(primeira.previsao.valor_centavos)}.`
          : `${valor}: é qual destas?`,
      opcoes: opcoes.length === 1 ? ['Sim', 'Não'] : [...opcoes.map((o) => o.previsao.nome), 'Nenhuma'],
      chave: `ligacao:${l.id}`,
      lancamento_id: l.id,
      [COMO[primeira.previsao.tipo].coluna]: primeira.previsao.id,
      mes: primeira.mes,
    },
    execucaoId,
  );
}

export const RESPOSTAS_DA_PAUSADA = { reativar: 'Reativar', soEsteMes: 'Foi só este mês' } as const;

/**
 * RN24: o pagamento de uma conta fixa pausada. Na janela de um mês em que ela está pausada, "[Reativar] [Foi só este
 * mês]". Fora da janela, com a pausa recente, pode ser o atrasado do mês em que ela pausou: "é o pagamento de março?",
 * que com o "Sim" dá baixa em março e deixa a conta pausada. Até a resposta, o gasto conta no dia a dia.
 */
function pagouPausada(db: Banco, previsoes: Previsoes, l: DoBanco, execucaoId: number): void {
  const mesDoGasto = mesDe(l.data);
  const pausadas = previsoes.lista
    .filter((p) => p.tipo === 'conta_fixa' && reconhece(p, l) && !p.valeNoMes(mesDoGasto))
    // Antes do primeiro status a conta ainda não existia: não está pausada.
    .filter((p) => p.status.some((s) => s.desde_mes <= mesDoGasto))
    .sort(
      (a, b) => Math.abs(a.valor_centavos - l.valor_centavos) - Math.abs(b.valor_centavos - l.valor_centavos),
    );
  const [conta] = pausadas;
  if (!conta) return;
  const temBaixa = (mes: Mes) => previsoes.comBaixa.has(chaveDaBaixa('conta_fixa', conta.id, mes));
  const valor = `${l.descricao}, ${formatarReais(l.valor_centavos)}`;
  const daConta = { lancamento_id: l.id, conta_fixa_id: conta.id };

  const naJanela = mesDaPrevisao(conta, l, previsoes.comBaixa, (mes) => !conta.valeNoMes(mes));
  const pausadaDesde = conta.status
    .filter((s) => s.status === 'pausada' && s.desde_mes <= mesDoGasto)
    .map((s) => s.desde_mes)
    .sort()
    .at(-1);
  if (
    naJanela === undefined &&
    pausadaDesde !== undefined &&
    pausadaDesde >= somarMeses(mesDoGasto, -1) &&
    !temBaixa(pausadaDesde)
  ) {
    perguntarUmaVez(
      db,
      {
        tipo: 'ligacao',
        texto: `${valor}: é o pagamento de ${conta.nome} de ${mesEscrito(pausadaDesde)}? A conta está pausada.`,
        opcoes: ['Sim', 'Não'],
        chave: `ligacao:${l.id}`,
        ...daConta,
        mes: pausadaDesde,
      },
      execucaoId,
    );
    return;
  }

  const mes = naJanela ?? mesDoGasto;
  if (temBaixa(mes)) return;
  perguntarUmaVez(
    db,
    {
      tipo: 'fixa_voltou',
      texto: `${valor}: ${conta.nome} está pausada, e apareceu um pagamento.`,
      opcoes: Object.values(RESPOSTAS_DA_PAUSADA),
      chave: `fixa_voltou:${l.id}`,
      ...daConta,
      mes,
    },
    execucaoId,
  );
}
