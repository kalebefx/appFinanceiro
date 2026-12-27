// Os dias e a categoria que a pessoa disse (RNF03, RN26). A IA lê a frase; quem confere é o código. "Sexta" ou "dia 5"
// anotado no dia errado cai no mês errado, e ninguém percebe: o dia que não está na conversa vira pergunta (`acoes.ts`).
// Na dúvida sobre o que a pessoa quis dizer ("semana passada", "em março"), vale qualquer dia do período.
import { diaNoMes, mesDe, somarMeses, type Data, type Mes } from '@appfinanceiro/core';
import { maiorData, menorData, somarDias } from '../banco/esteira/datas';
import { normalizarTexto } from '../banco/texto';
import type { Banco } from '../db/abrir';
import { numerosAVista } from '../texto';

export interface Fala {
  /** Só a mensagem de agora. */
  mensagem: string;
  /** Todo dia que as palavras da conversa podem querer dizer. */
  dias: ReadonlySet<Data>;
  /** Os dias certos da mensagem de agora: "hoje", "ontem", "há 3 dias", "26/12". Com eles, a data não pode faltar. */
  certos: ReadonlySet<Data>;
}

const SEMANA = ['DOMINGO', 'SEGUNDA', 'TERCA', 'QUARTA', 'QUINTA', 'SEXTA', 'SABADO'];
const MESES =
  'JANEIRO FEVEREIRO MARCO ABRIL MAIO JUNHO JULHO AGOSTO SETEMBRO OUTUBRO NOVEMBRO DEZEMBRO'.split(' ');
const NUMEROS = 'UM DOIS TRES QUATRO CINCO SEIS SETE OITO NOVE DEZ'.split(' ');
const N = String.raw`(\d{1,2}|${NUMEROS.join('|')}|UMA|DUAS)`;
const NOME_DO_MES = MESES.join('|');

const numero = (t: string) =>
  /^\d/.test(t) ? Number(t) : ({ UMA: 1, DUAS: 2 }[t] ?? NUMEROS.indexOf(t) + 1);

function periodo(de: Data, ate: Data): Data[] {
  const dias: Data[] = [];
  for (let d = de; d <= ate; d = somarDias(d, 1)) dias.push(d);
  return dias;
}
const mesInteiro = (m: Mes) => periodo(`${m}-01`, diaNoMes(m, 31));

/** O dia nesses meses, só onde ele existe, o mais perto antes de hoje (ou hoje) e o mais perto depois. */
function maisPerto(meses: Mes[], dia: number, hoje: Data): { antes?: Data; depois?: Data } {
  const dias = meses.map((m) => diaNoMes(m, Math.max(dia, 1))).filter((d) => Number(d.slice(8)) === dia);
  const passados = dias.filter((d) => d <= hoje);
  const futuros = dias.filter((d) => d > hoje);
  return {
    ...(passados.length > 0 ? { antes: passados.reduce(maiorData) } : {}),
    ...(futuros.length > 0 ? { depois: futuros.reduce(menorData) } : {}),
  };
}

/** Os meses perto de hoje: cinco em volta, ou o mês `n` (1 a 12) do ano passado, deste e do que vem. */
const emVolta = (hoje: Data) => [-2, -1, 0, 1, 2].map((n) => somarMeses(mesDe(hoje), n));
const doAno = (n: number, hoje: Data) =>
  [-1, 0, 1].map((a) => `${Number(hoje.slice(0, 4)) + a}-${String(n).padStart(2, '0')}`);

function lerDias(texto: string, hoje: Data): { dias: Data[]; certos: Data[] } {
  const dias: Data[] = [];
  const certos: Data[] = [];
  let t = normalizarTexto(numerosAVista(texto));
  /** Lê e tira do texto: "anteontem" não é também "ontem", e "26/12" não é também "dia 26". */
  const ler = (padrao: RegExp, fazer: (g: string[]) => void) => {
    t = t.replace(padrao, (...g: unknown[]) => {
      fazer(g.map((x) => (typeof x === 'string' ? x : '')));
      return ' § ';
    });
  };
  const certo = (d: Data) => void (dias.push(d), certos.push(d));
  const noMes = (dia: number, mes: number) => {
    if (mes < 1 || mes > 12) return;
    const { antes, depois } = maisPerto(doAno(mes, hoje), dia, hoje);
    if (antes) certo(antes);
    if (depois) dias.push(depois);
  };

  ler(/\b(\d{4})-(\d{2})-(\d{2})\b/g, ([d = '']) => certo(d));
  ler(/\b(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})\b/g, ([, d = '', m = '', a = '']) =>
    certo(`${a.padStart(4, '20')}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`),
  );
  ler(/\b(\d{1,2})\/(\d{1,2})\b/g, ([, d = '', m = '']) => noMes(Number(d), Number(m)));
  ler(new RegExp(String.raw`\b(\d{1,2}|PRIMEIRO)[º°]? DE (${NOME_DO_MES})\b`, 'g'), ([, d = '', m = '']) =>
    noMes(d === 'PRIMEIRO' ? 1 : Number(d), MESES.indexOf(m) + 1),
  );
  ler(/\bDEPOIS DE AMANHA\b/g, () => dias.push(somarDias(hoje, 2)));
  ler(/\bAMANHA\b/g, () => dias.push(somarDias(hoje, 1)));
  ler(/\b(?:ANTEONTEM|ANTES DE ONTEM)\b/g, () => certo(somarDias(hoje, -2)));
  ler(/\bONTEM\b/g, () => certo(somarDias(hoje, -1)));
  ler(/\bHOJE\b/g, () => certo(hoje));
  ler(new RegExp(String.raw`\b(?:HA|FAZ|TEM) ${N} DIAS?\b|\b${N} DIAS? ATRAS\b`, 'g'), ([, a = '', b = '']) =>
    certo(somarDias(hoje, -numero(a || b))),
  );
  ler(/\bDIAS? (\d{1,2}|PRIMEIRO)[º°]?(?: E (\d{1,2}))?\b/g, ([, a = '', b = '']) => {
    for (const d of [a === 'PRIMEIRO' ? '1' : a, b].filter(Boolean)) {
      dias.push(...Object.values(maisPerto(emVolta(hoje), Number(d), hoje)));
    }
  });
  ler(new RegExp(String.raw`\b(${SEMANA.join('|')})\b`, 'g'), ([, s = '']) => {
    // "Sexta" pode ser a última, a de antes dela ("sexta passada") ou a que vem.
    const dela = (d: Data) => new Date(`${d}T00:00:00Z`).getUTCDay() === SEMANA.indexOf(s);
    dias.push(...periodo(somarDias(hoje, -13), somarDias(hoje, 7)).filter(dela));
  });
  ler(
    /\b(?:SEMANA|OUTRO DIA|(?:ESS|EST|NESS|NEST|ULTIM)[EO]S (?:ULTIMOS )?DIAS|(?:NOITE|MADRUGADA) PASSADA)\b/g,
    () => dias.push(...periodo(somarDias(hoje, -14), hoje)),
  );
  ler(/\bMES (?:PASSADO|RETRASADO)\b/g, () =>
    dias.push(...[-1, -2].flatMap((n) => mesInteiro(somarMeses(mesDe(hoje), n)))),
  );
  ler(/\b(?:COMECO|INICIO|MEIO|MEADOS|FIM|FINAL) D[OE] MES\b/g, () =>
    dias.push(...[-1, 0].flatMap((n) => mesInteiro(somarMeses(mesDe(hoje), n)))),
  );
  ler(new RegExp(String.raw`\b(${NOME_DO_MES})\b`, 'g'), ([, m = '']) =>
    dias.push(...doAno(MESES.indexOf(m) + 1, hoje).flatMap(mesInteiro)),
  );
  ler(/\bNATAL\b/g, () =>
    [24, 25].forEach((d) => dias.push(...Object.values(maisPerto(doAno(12, hoje), d, hoje)))),
  );
  return { dias, certos };
}

/** Uma mensagem da pessoa e o dia em que ela a mandou: o "ontem" de anteontem não é o de hoje. */
export interface Dita {
  texto: string;
  dia: Data;
}

/**
 * `respondendo`: a mensagem é a opção tocada numa pergunta do app ("Nubank"). O dia certo é o da frase que gerou a
 * pergunta, se a opção não traz outro.
 */
export function lerFala(anteriores: readonly Dita[], agora: Dita, respondendo = false): Fala {
  const antes = anteriores.map((m) => lerDias(m.texto, m.dia));
  const { dias, certos } = lerDias(agora.texto, agora.dia);
  return {
    mensagem: agora.texto,
    dias: new Set([...antes.flatMap((m) => m.dias), ...dias]),
    certos: new Set(respondendo && certos.length === 0 ? antes.at(-1)?.certos : certos),
  };
}

/** O dia que a IA mandou está na conversa? Hoje vale sem ser dito, menos quando a mensagem diz outro dia. */
export function diaFoiDito({ dias, certos }: Fala, dia: Data, hoje: Data): boolean {
  if (dia === hoje) return certos.size === 0 || certos.has(hoje);
  return dias.has(dia);
}

/** O dia para perguntar: o que a pessoa disse, se foi um só; senão, o da IA. */
export function diaProvavel({ certos }: Fala, daIa: Data): Data {
  const [dito, ...outros] = certos;
  return dito !== undefined && outros.length === 0 ? dito : daIa;
}

// ---- A categoria ----

function categoriasDoTipo(db: Banco, sentido: string): { id: number; nome: string }[] {
  const tipo = sentido === 'entra' ? 'entrada' : 'gasto';
  const linhas = db.$client
    .prepare('SELECT id, nome FROM categoria WHERE tipo = ? AND excluido_em IS NULL')
    .all(tipo) as { id: number; nome: string }[];
  return linhas.map((c) => ({ ...c, nome: normalizarTexto(c.nome) }));
}

const escapar = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** O nome inteiro, com espaço, pontuação ou o fim da frase dos lados. */
const comoPalavra = (nome: string) => String.raw`(?<![\p{L}\d])${escapar(nome)}(?![\p{L}\d])`;

/** "Categoria lazer", "na categoria Lazer": a única que a mensagem diz com essa palavra. */
export function categoriaDita(db: Banco, { mensagem }: Fala, sentido: string): number | undefined {
  const texto = normalizarTexto(mensagem);
  const ditas = categoriasDoTipo(db, sentido).filter((c) =>
    new RegExp(
      String.raw`(?<!\p{L})CATEGORIA:?(?: (?:E|DE|DA|DO|PARA|PRA|COMO))? ["“]?${comoPalavra(c.nome)}`,
      'u',
    ).test(texto),
  );
  return ditas.length === 1 ? ditas[0]?.id : undefined;
}

/** RF56: a categoria que a pessoa pôs no último gasto do chat com esta descrição. */
export function categoriaCorrigida(db: Banco, descricao: string, sentido: string): number | undefined {
  const texto = normalizarTexto(descricao);
  const corrigidas = db.$client
    .prepare(
      `SELECT l.descricao, l.categoria_id AS id FROM lancamento l
         JOIN categoria c ON c.id = l.categoria_id AND c.excluido_em IS NULL
        WHERE l.origem = 'chat' AND l.categoria_definida_por = 'pessoa' AND l.sentido = ?
        ORDER BY l.id DESC`,
    )
    .all(sentido) as { descricao: string; id: number }[];
  return corrigidas.find((c) => normalizarTexto(c.descricao) === texto)?.id;
}
