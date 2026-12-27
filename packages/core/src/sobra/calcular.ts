import { parcelasDe } from '../cartao';
import type { Centavos } from '../dinheiro';
import { type Mes, diaNoMes, listaMeses, mesDe } from '../datas';
import { diaADia } from './dia-a-dia';
import { ehEstorno } from './estorno';
import { parteSemRegistro } from './fatura';
import { calcularFolga, situacaoDoMes } from './folga';
import {
  aReceberDoMes,
  contasFuturasDoMes,
  desejosDoMes,
  dividasPrevistas,
  parcelasPrevistas,
} from './parcelas';
import type {
  AjusteSobra,
  ContaFixaSobra,
  DadosSobra,
  DetalheMes,
  DividaSobra,
  EntradaSobra,
  ExcluidoSobra,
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
export function fixaAtiva(fixa: Pick<ContaFixaSobra, 'status'>, mes: Mes): boolean {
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

// Sem ligação nenhuma: é avulso (entrada avulsa ou gasto do dia a dia), a não ser que ocupe uma previsão.
// A parcela de dívida e o desejo comprado já contam na linha deles, nunca no dia a dia (RN04, RN11).
function semLigacao(l: LancamentoSobra): boolean {
  return (
    l.entrada_id === null &&
    l.conta_fixa_id === null &&
    l.compra_parcelada_id === null &&
    l.divida_id === null &&
    l.desejo_id === null &&
    l.conta_futura_id === null &&
    l.valor_a_receber_id === null
  );
}

// RN03: os "a conferir" sem ligação que ocupam a previsão. Só valem se ela não tem baixa de verdade.
function ocupantes(lancamentos: LancamentoSobra[], tipo: 'entrada' | 'conta_fixa', id: number) {
  return lancamentos.filter((l) => semLigacao(l) && l.ocupa?.tipo === tipo && l.ocupa.id === id);
}

/**
 * RN03: o que já caiu ou já foi pago conta no total mesmo sem linha própria no mês: o cadastro foi excluído, ou é a
 * entrada de um mês só recebida em outro. Cada cadastro ganha uma linha com o real, para as linhas fecharem com o total.
 */
function linhasSemPrevisao(
  dados: DadosSobra,
  tipo: 'entrada' | 'conta_fixa' | 'conta_futura',
  pagos: LancamentoSobra[],
  linhas: LinhaMes[],
): LinhaMes[] {
  const idDe = (l: LancamentoSobra) => l[`${tipo}_id`];
  const cadastros: { id: number; nome: string; valor_centavos: Centavos }[] = {
    entrada: dados.entradas,
    conta_fixa: dados.contas_fixas,
    conta_futura: dados.contas_futuras.map((c) => ({ ...c, nome: c.descricao })),
  }[tipo];
  const comLinha = new Set(linhas.filter((l) => l.tipo === tipo).map((l) => l.ligado_a));
  const faltam = new Set(pagos.map(idDe).filter((id) => id !== null && !comLinha.has(id)));
  return [...faltam].map((id) => {
    const real = somar(pagos.filter((l) => idDe(l) === id));
    const cadastro = cadastros.find((c) => c.id === id);
    const conhecido = cadastro ?? dados.excluidos.find((x) => x.tipo === tipo && x.id === id);
    return {
      tipo,
      descricao:
        conhecido?.nome ??
        { entrada: 'Entrada', conta_fixa: 'Conta fixa', conta_futura: 'Conta futura' }[tipo],
      previsto_centavos: conhecido?.valor_centavos ?? real,
      real_centavos: real,
      estado: 'real',
      ligado_a: cadastro?.id ?? null,
    };
  });
}

type Momento = 'fechado' | 'atual' | 'futuro';

// O que se paga em parcelas: a compra parcelada (RN09) ou a dívida (RN11); e o que se recebe assim (RN07).
type Plano = Pick<
  DividaSobra,
  | 'id'
  | 'descricao'
  | 'numero_parcelas'
  | 'valor_parcela_centavos'
  | 'primeira_parcela_centavos'
  | 'primeiro_mes'
>;

// As parcelas pagas no mês: os lançamentos agrupados por parcela, cada grupo numa linha com o real.
function linhasDasPagas(
  pagos: LancamentoSobra[],
  tipo: 'parcela' | 'divida' | 'a_receber',
  idDe: (l: LancamentoSobra) => number | null,
  planos: Plano[],
  excluidos: ExcluidoSobra[],
  semPlano: string,
): LinhaMes[] {
  const grupos = new Map<string, LancamentoSobra[]>();
  for (const l of pagos) {
    const chave = `${idDe(l)}:${l.numero_parcela}`;
    grupos.set(chave, [...(grupos.get(chave) ?? []), l]);
  }
  const linhas: LinhaMes[] = [];
  for (const grupo of grupos.values()) {
    const [primeiro] = grupo;
    if (!primeiro) continue;
    const plano = planos.find((p) => p.id === idDe(primeiro));
    // O plano excluído ainda dá o nome ao que já foi pago nele.
    const excluido = plano ? undefined : excluidos.find((x) => x.id === idDe(primeiro));
    const nome = plano?.descricao ?? excluido?.nome ?? semPlano;
    const parcelas = plano?.numero_parcelas ?? excluido?.numero_parcelas ?? null;
    const prevista = plano && parcelasDe(plano).find((p) => p.numero === primeiro.numero_parcela);
    const real = somar(grupo);
    linhas.push({
      tipo,
      // Sem o número da parcela, a linha sai só com o nome, nunca "(null/3)".
      descricao:
        primeiro.numero_parcela === null || parcelas === null
          ? nome
          : `${nome} (${primeiro.numero_parcela}/${parcelas})`,
      previsto_centavos: prevista?.valor_centavos ?? real,
      real_centavos: real,
      estado: 'real',
      ligado_a: plano?.id ?? null,
    });
  }
  return linhas;
}

// Um mês sem o buraco do anterior: o que entra, o que sai e as linhas do detalhe.
function montarMes(
  dados: DadosSobra,
  mes: Mes,
): Omit<DetalheMes, 'buraco_anterior_centavos' | 'guardado_centavos' | 'livre_centavos' | 'situacao'> {
  const mesDeHoje = mesDe(dados.hoje);
  const momento: Momento = mes < mesDeHoje ? 'fechado' : mes === mesDeHoje ? 'atual' : 'futuro';
  const ajuste = ajusteDoMes(dados.ajustes, mes);

  // Só o que está na conta (RN01: pelo mês de caixa). Vale também no mês futuro: a baixa adiantada
  // conta o real no mês da previsão (RN06), e o gasto ou a entrada anotados com data futura contam
  // no mês deles (decisão de 14/12/2026).
  const doMes = dados.lancamentos.filter((l) => l.mes_caixa === mes && l.estado === 'interpretado');
  // RN08: o estorno no cartão não é entrada; desconta o gasto do dia a dia, mais abaixo.
  const estornos = doMes.filter(ehEstorno);
  const entrou = doMes.filter((l) => l.sentido === 'entra' && !ehEstorno(l));
  const saiu = doMes.filter((l) => l.sentido === 'sai');
  const pagoEmFixa = saiu.filter((l) => l.conta_fixa_id !== null);
  // Os "a conferir" que ficaram no lugar de uma previsão (RN03): saem do dia a dia.
  const ocupando = new Set<LancamentoSobra>();

  const linhas: LinhaMes[] = [];
  const excluidos = (tipo: ExcluidoSobra['tipo']) => dados.excluidos.filter((x) => x.tipo === tipo);

  // Entradas (RN03, RN05): o real vale quando caiu; senão, certa vale o previsto e incerta vale 0.
  let entradas = somar(entrou);
  const avulsas = new Set(entrou.filter(semLigacao));
  for (const e of dados.entradas.filter((e) => entradaNoMes(e, mes))) {
    const excecao = dados.excecoes.find((x) => x.entrada_id === e.id && x.mes === mes);
    if (excecao?.tipo === 'nao_vai_vir' && !entrou.some((l) => l.entrada_id === e.id)) continue;
    let ligados = entrou.filter((l) => l.entrada_id === e.id);
    // O "a conferir" já está em somar(entrou): vira o real da linha, sem somar de novo.
    const aConferir = ligados.length === 0 ? ocupantes(entrou, 'entrada', e.id) : [];
    if (aConferir.length > 0) ligados = aConferir;
    for (const l of aConferir) avulsas.delete(l);
    const real = ligados.length > 0 ? somar(ligados) : null;
    // Mês fechado mostra só o que aconteceu: a entrada pode nem existir ainda naquele mês.
    if (real === null && momento === 'fechado') continue;

    let estado: LinhaMes['estado'];
    if (aConferir.length > 0) estado = 'a_conferir';
    else if (real !== null) estado = 'real';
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

  linhas.push(...linhasSemPrevisao(dados, 'entrada', entrou, linhas));
  // A entrada sem cadastro já está no total: a linha é o que faz a soma fechar (RN03).
  if (avulsas.size > 0) {
    const real = somar([...avulsas]);
    linhas.push({
      tipo: 'entrada',
      descricao: 'Outras entradas',
      previsto_centavos: real,
      real_centavos: real,
      estado: 'real',
      ligado_a: null,
    });
  }

  // Valores a receber (RN07): o que entrou já está em somar(entrou), no mês em que entrou. O que falta aparece no mês da
  // parcela, sem contar; "conta como certo" conta até o mês fechar, como a entrada certa (RN05).
  linhas.push(
    ...linhasDasPagas(
      entrou.filter((l) => l.valor_a_receber_id !== null),
      'a_receber',
      (l) => l.valor_a_receber_id,
      dados.valores_a_receber,
      excluidos('valor_a_receber'),
      'Valor recebido',
    ),
  );
  for (const { valor, parcela, falta_centavos } of aReceberDoMes(dados, mes)) {
    const conta = valor.conta_como_certo && momento !== 'fechado';
    if (conta) entradas += falta_centavos;
    linhas.push({
      tipo: 'a_receber',
      descricao: `${valor.descricao} (${parcela.numero}/${valor.numero_parcelas})`,
      previsto_centavos: falta_centavos,
      real_centavos: null,
      estado: conta ? 'previsto' : 'a_receber',
      ligado_a: valor.id,
    });
  }

  // Contas fixas (RN03, RN24): paga conta o real; ativa e não paga conta o previsto; pausada só o que foi pago.
  let fixas = somar(pagoEmFixa);
  for (const f of dados.contas_fixas) {
    const pagos = pagoEmFixa.filter((l) => l.conta_fixa_id === f.id);
    // A fixa pausada não espera pagamento: nada ocupa o lugar dela.
    const aConferir = pagos.length === 0 && fixaAtiva(f, mes) ? ocupantes(saiu, 'conta_fixa', f.id) : [];
    for (const l of aConferir) ocupando.add(l);
    fixas += somar(aConferir);
    const ligados = [...pagos, ...aConferir];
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
      estado:
        aConferir.length > 0 ? 'a_conferir' : real !== null ? 'real' : vencida ? 'atrasado' : 'previsto',
      ligado_a: f.id,
    });
  }

  linhas.push(...linhasSemPrevisao(dados, 'conta_fixa', pagoEmFixa, linhas));

  // Parcelas do mês (RN09): com lançamento ligado vale o real, no mês de caixa dele; sem, o previsto,
  // menos em mês fechado. Nunca entram no dia a dia.
  const pagoEmParcela = saiu.filter((l) => l.compra_parcelada_id !== null);
  let parcelas = somar(pagoEmParcela);
  linhas.push(
    ...linhasDasPagas(
      pagoEmParcela,
      'parcela',
      (l) => l.compra_parcelada_id,
      dados.compras_parceladas,
      excluidos('compra_parcelada'),
      'Parcela',
    ),
  );
  if (momento !== 'fechado') {
    for (const { compra, parcela } of parcelasPrevistas(dados, mes)) {
      parcelas += parcela.valor_centavos;
      linhas.push({
        tipo: 'parcela',
        descricao: `${compra.descricao} (${parcela.numero}/${compra.numero_parcelas})`,
        previsto_centavos: parcela.valor_centavos,
        real_centavos: null,
        estado: 'previsto',
        ligado_a: compra.id,
      });
    }
  }

  // Dívidas (RN11): a parcela soma em "parcelas do mês" (RN02), com as mesmas regras da compra parcelada.
  const pagoEmDivida = saiu.filter((l) => l.divida_id !== null);
  parcelas += somar(pagoEmDivida);
  linhas.push(
    ...linhasDasPagas(
      pagoEmDivida,
      'divida',
      (l) => l.divida_id,
      dados.dividas,
      excluidos('divida'),
      'Dívida',
    ),
  );
  if (momento !== 'fechado') {
    for (const { divida, parcela } of dividasPrevistas(dados, mes)) {
      parcelas += parcela.valor_centavos;
      linhas.push({
        tipo: 'divida',
        descricao: `${divida.descricao} (${parcela.numero}/${divida.numero_parcelas})`,
        previsto_centavos: parcela.valor_centavos,
        real_centavos: null,
        estado: 'previsto',
        ligado_a: divida.id,
      });
    }
  }

  // Contas futuras (RN12): a paga conta o real no mês em que o dinheiro saiu; a em aberto, o previsto no mês do
  // vencimento, ou no de hoje se ele já passou (decisão 4 do plano de janeiro).
  const pagoEmFutura = saiu.filter((l) => l.conta_futura_id !== null);
  let futuras = somar(pagoEmFutura);
  linhas.push(...linhasSemPrevisao(dados, 'conta_futura', pagoEmFutura, linhas));
  for (const c of contasFuturasDoMes(dados, mes)) {
    futuras += c.valor_centavos;
    linhas.push({
      tipo: 'conta_futura',
      descricao: c.descricao,
      previsto_centavos: c.valor_centavos,
      real_centavos: null,
      estado: dados.hoje > c.vencimento ? 'atrasado' : 'previsto',
      ligado_a: c.id,
    });
  }

  // Desejos (RN02, RN04): o comprado à vista conta o real no mês de caixa (no cartão, o da fatura) e
  // nunca no dia a dia. O comprado parcelado virou compra parcelada e conta nas parcelas.
  const desejosComprados = saiu.filter((l) => l.desejo_id !== null);
  let desejos = somar(desejosComprados);
  for (const id of new Set(desejosComprados.map((l) => l.desejo_id))) {
    const real = somar(desejosComprados.filter((l) => l.desejo_id === id));
    linhas.push({
      tipo: 'desejo',
      // O desejo comprado já não vem nos dados: só os planejados vêm.
      descricao: 'Desejo comprado',
      previsto_centavos: real,
      real_centavos: real,
      estado: 'real',
      ligado_a: id,
    });
  }
  // O planejado: uma parcela por mês a partir do mês dele, que nunca é um mês fechado (decisão 3 da S03).
  for (const { desejo, parcela } of desejosDoMes(dados, mes)) {
    desejos += parcela.valor_centavos;
    linhas.push({
      tipo: 'desejo',
      descricao:
        desejo.numero_parcelas > 1
          ? `${desejo.descricao} (${parcela.numero}/${desejo.numero_parcelas})`
          : desejo.descricao,
      previsto_centavos: parcela.valor_centavos,
      real_centavos: null,
      estado: 'previsto',
      ligado_a: desejo.id,
    });
  }

  // Pagamento de fatura (RN10): fica fora da conta, menos a parte sem compra registrada, que soma
  // no gasto do dia a dia do mês em que saiu e aparece "a conferir".
  let faturaSemRegistro = 0;
  const pagamentosDeFatura = dados.lancamentos.filter(
    (l) =>
      l.mes_caixa === mes &&
      l.estado === 'fora_da_conta' &&
      l.motivo_fora === 'fatura' &&
      l.sentido === 'sai',
  );
  for (const pagamento of pagamentosDeFatura) {
    const parte = parteSemRegistro(pagamento, dados);
    if (parte === 0) continue;
    faturaSemRegistro += parte;
    const cartao = dados.cartoes.find((c) => c.id === pagamento.fatura_cartao_id);
    linhas.push({
      tipo: 'fatura_sem_registro',
      descricao: cartao
        ? `Fatura ${cartao.apelido} sem compras registradas`
        : 'Fatura sem compras registradas',
      previsto_centavos: parte,
      real_centavos: parte,
      estado: 'a_conferir',
      ligado_a: pagamento.id,
    });
  }

  // RN08: o estorno desconta do gasto do mês da fatura dele. Estorno de uma compra de outro mês pode
  // deixar o gasto negativo, e o mês fica com o que voltou.
  const gastoSemLigacao =
    somar(saiu.filter((l) => semLigacao(l) && !ocupando.has(l))) + faturaSemRegistro - somar(estornos);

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
    parcelas_centavos: parcelas,
    futuras_centavos: futuras,
    dia_a_dia_centavos: diaADiaDoMes,
    desejos_centavos: desejos,
    folga_centavos: calcularFolga(entradas, ajuste),
    linhas,
  };
}

// RN02: livre = entradas certas − fixas − parcelas − futuras − dia a dia − desejos, mais o buraco anterior (RN14).
function fecharMes(dados: DadosSobra, mes: Mes, buraco: Centavos): DetalheMes {
  const m = montarMes(dados, mes);
  // RN18: no mês fechado vale só o resultado real, e a reserva some.
  const reservas = mes >= mesDe(dados.hoje) ? dados.reservas.filter((r) => r.mes === mes) : [];
  const doGuardado = reservas.reduce((soma, r) => soma + r.valor_centavos, 0);
  const livre =
    m.entradas_certas_centavos -
    m.fixas_centavos -
    m.parcelas_centavos -
    m.futuras_centavos -
    m.dia_a_dia_centavos -
    m.desejos_centavos +
    doGuardado +
    buraco;
  // Nunca errar calado: acima do maior inteiro exato do JavaScript, a soma perderia centavos.
  for (const total of [
    m.entradas_certas_centavos,
    m.fixas_centavos,
    m.parcelas_centavos,
    m.futuras_centavos,
    m.dia_a_dia_centavos,
    m.desejos_centavos,
    m.folga_centavos,
    buraco,
    doGuardado,
    livre,
  ]) {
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
    guardado_centavos: doGuardado,
    livre_centavos: livre,
    folga_centavos: m.folga_centavos,
    situacao: situacaoDoMes(livre, m.folga_centavos),
    linhas: [
      ...m.linhas,
      ...reservas.map((r): LinhaMes => ({
        tipo: 'guardado',
        descricao: 'Do Guardado',
        previsto_centavos: r.valor_centavos,
        real_centavos: null,
        estado: 'previsto',
        ligado_a: r.id,
      })),
    ],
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
