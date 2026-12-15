import type { Centavos } from '../dinheiro';
import { type Mes, diaNoMes, listaMeses, mesDe } from '../datas';
import { diaADia } from './dia-a-dia';
import { calcularFolga, situacaoDoMes } from './folga';
import type {
  AjusteSobra,
  ContaFixaSobra,
  DadosSobra,
  DetalheMes,
  EntradaSobra,
  LancamentoSobra,
  LinhaMes,
  ResumoMes,
} from './tipos';

// Sem nenhum ajuste salvo: dia a dia 0 e a folga padrão da RN13 (5%, mínimo R$ 50).
const AJUSTE_PADRAO: AjusteSobra = {
  desde_mes: '0000-01',
  dia_a_dia_centavos: 0,
  folga_pct_centesimos: 500,
  folga_minima_centavos: 5000,
};

// O ajuste que vale no mês: o de maior desde_mes que já começou.
function ajusteDoMes(ajustes: AjusteSobra[], mes: Mes): AjusteSobra {
  let escolhido = AJUSTE_PADRAO;
  for (const a of ajustes) {
    if (a.desde_mes <= mes && a.desde_mes >= escolhido.desde_mes) escolhido = a;
  }
  return escolhido;
}

// RN24: a fixa vale pelo último status que já começou no mês. Sem nenhum, ainda não existia.
function fixaAtiva(fixa: ContaFixaSobra, mes: Mes): boolean {
  let ultimo: ContaFixaSobra['status'][number] | undefined;
  for (const s of fixa.status) {
    if (s.desde_mes <= mes && (!ultimo || s.desde_mes >= ultimo.desde_mes)) ultimo = s;
  }
  return ultimo?.status === 'ativa';
}

function entradaNoMes(entrada: EntradaSobra, mes: Mes): boolean {
  return entrada.recorrente || entrada.mes === mes;
}

function somar(lancamentos: LancamentoSobra[]): Centavos {
  return lancamentos.reduce((total, l) => total + l.valor_centavos, 0);
}

type Momento = 'fechado' | 'atual' | 'futuro';

// Um mês sem o buraco do anterior: o que entra, o que sai e as linhas do detalhe.
function montarMes(
  dados: DadosSobra,
  mes: Mes,
): Omit<DetalheMes, 'buraco_anterior_centavos' | 'livre_centavos' | 'situacao'> {
  const mesDeHoje = mesDe(dados.hoje);
  const momento: Momento = mes < mesDeHoje ? 'fechado' : mes === mesDeHoje ? 'atual' : 'futuro';
  const ajuste = ajusteDoMes(dados.ajustes, mes);

  // Só o que está na conta (RN01: pelo mês de caixa). Vale também no mês futuro: a baixa adiantada
  // conta o real no mês da previsão (RN06), e o gasto ou a entrada anotados com data futura contam
  // no mês deles (decisão de 14/12/2026).
  const doMes = dados.lancamentos.filter((l) => l.mes_caixa === mes && l.estado === 'interpretado');
  const entrou = doMes.filter((l) => l.sentido === 'entra');
  const saiu = doMes.filter((l) => l.sentido === 'sai');
  const pagoEmFixa = saiu.filter((l) => l.conta_fixa_id !== null);
  const gastoSemLigacao = somar(saiu.filter((l) => l.conta_fixa_id === null));

  const linhas: LinhaMes[] = [];

  // Entradas (RN03, RN05): o real vale quando caiu; senão, certa vale o previsto e incerta vale 0.
  let entradas = somar(entrou);
  for (const e of dados.entradas.filter((e) => entradaNoMes(e, mes))) {
    const excecao = dados.excecoes.find((x) => x.entrada_id === e.id && x.mes === mes);
    const ligados = entrou.filter((l) => l.entrada_id === e.id);
    const real = ligados.length > 0 ? somar(ligados) : null;
    if (real === null && excecao?.tipo === 'nao_vai_vir') continue;
    // Mês fechado mostra só o que aconteceu: a entrada pode nem existir ainda naquele mês.
    if (real === null && momento === 'fechado') continue;

    let estado: LinhaMes['estado'];
    if (real !== null) estado = 'real';
    else if (e.certeza === 'incerta') estado = 'incerto';
    else {
      const fimDaEspera =
        excecao?.tipo === 'data_nova' && excecao.data_nova ? excecao.data_nova : diaNoMes(mes, e.dia_fim);
      estado = dados.hoje > fimDaEspera ? 'atrasado' : 'previsto';
    }
    if (real === null && e.certeza === 'certa') entradas += e.valor_centavos;
    linhas.push({
      tipo: 'entrada',
      descricao: e.nome,
      previsto_centavos: e.valor_centavos,
      real_centavos: real,
      estado,
      ligado_a: e.id,
    });
  }

  // Contas fixas (RN03, RN24): paga conta o real; ativa e não paga conta o previsto; pausada só o que foi pago.
  let fixas = somar(pagoEmFixa);
  for (const f of dados.contas_fixas) {
    const ligados = pagoEmFixa.filter((l) => l.conta_fixa_id === f.id);
    const real = ligados.length > 0 ? somar(ligados) : null;
    if (real === null && !fixaAtiva(f, mes)) continue;
    // Mês fechado: fixa não paga não entra na conta, então também não aparece no detalhe.
    if (real === null && momento === 'fechado') continue;
    if (real === null) fixas += f.valor_centavos;
    // No mês atual, passou do vencimento sem pagamento: aparece como vencida e continua contando.
    const vencida = real === null && momento === 'atual' && dados.hoje > diaNoMes(mes, f.dia_vencimento);
    linhas.push({
      tipo: 'conta_fixa',
      descricao: f.nome,
      previsto_centavos: f.valor_centavos,
      real_centavos: real,
      estado: real !== null ? 'real' : vencida ? 'atrasado' : 'previsto',
      ligado_a: f.id,
    });
  }

  // Dia a dia (RN04).
  const diaADiaDoMes = diaADia(ajuste.dia_a_dia_centavos, gastoSemLigacao, mes, dados.hoje);
  linhas.push({
    tipo: 'dia_a_dia',
    descricao: 'Dia a dia',
    previsto_centavos: ajuste.dia_a_dia_centavos,
    // Mês futuro só tem real quando há gasto anotado com data nele.
    real_centavos: momento === 'futuro' && gastoSemLigacao === 0 ? null : gastoSemLigacao,
    estado: momento === 'fechado' ? 'real' : 'previsto',
    ligado_a: null,
  });

  return {
    mes,
    entradas_certas_centavos: entradas,
    fixas_centavos: fixas,
    // Parcelas, contas futuras e desejos entram na S02 e na S03.
    parcelas_centavos: 0,
    futuras_centavos: 0,
    dia_a_dia_centavos: diaADiaDoMes,
    desejos_centavos: 0,
    folga_centavos: calcularFolga(entradas, ajuste),
    linhas,
  };
}

// RN02: livre = entradas certas − fixas − parcelas − futuras − dia a dia − desejos, mais o buraco anterior (RN14).
function fecharMes(dados: DadosSobra, mes: Mes, buraco: Centavos): DetalheMes {
  const m = montarMes(dados, mes);
  const livre =
    m.entradas_certas_centavos -
    m.fixas_centavos -
    m.parcelas_centavos -
    m.futuras_centavos -
    m.dia_a_dia_centavos -
    m.desejos_centavos +
    buraco;
  // Nunca errar calado: acima do maior inteiro exato do JavaScript, a soma perderia centavos.
  for (const total of [m.entradas_certas_centavos, m.fixas_centavos, m.dia_a_dia_centavos, livre]) {
    if (!Number.isSafeInteger(total)) {
      throw new Error(`A conta de ${mes} passou do maior valor que dá para somar sem erro.`);
    }
  }
  return {
    mes: m.mes,
    entradas_certas_centavos: m.entradas_certas_centavos,
    fixas_centavos: m.fixas_centavos,
    parcelas_centavos: m.parcelas_centavos,
    futuras_centavos: m.futuras_centavos,
    dia_a_dia_centavos: m.dia_a_dia_centavos,
    desejos_centavos: m.desejos_centavos,
    buraco_anterior_centavos: buraco,
    livre_centavos: livre,
    folga_centavos: m.folga_centavos,
    situacao: situacaoDoMes(livre, m.folga_centavos),
    linhas: m.linhas,
  };
}

// Os meses de "de" até "ate". RN14: do mês de hoje em diante, o livre negativo passa para o mês seguinte;
// por isso a conta começa no mês de hoje mesmo quando "de" vem depois. Mês fechado não passa nada.
function detalharMeses(dados: DadosSobra, de: Mes, ate: Mes): DetalheMes[] {
  const mesDeHoje = mesDe(dados.hoje);
  const inicio = de < mesDeHoje ? de : mesDeHoje;
  const resultado: DetalheMes[] = [];
  let buraco = 0;
  for (const mes of listaMeses(inicio, ate)) {
    const detalhe = fecharMes(dados, mes, mes > mesDeHoje ? buraco : 0);
    buraco = mes >= mesDeHoje ? Math.min(detalhe.livre_centavos, 0) : 0;
    if (mes >= de) resultado.push(detalhe);
  }
  return resultado;
}

export function calcularMeses(dados: DadosSobra, de: Mes, ate: Mes): ResumoMes[] {
  return detalharMeses(dados, de, ate).map(({ linhas: _linhas, ...resumo }) => resumo);
}

export function detalharMes(dados: DadosSobra, mes: Mes): DetalheMes {
  const [detalhe] = detalharMeses(dados, mes, mes);
  // listaMeses de um mês até ele mesmo nunca vem vazia.
  if (!detalhe) throw new Error(`Não foi possível calcular o mês ${mes}.`);
  return detalhe;
}
