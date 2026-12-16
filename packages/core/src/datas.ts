// Datas como texto no dia de São Paulo: Data = "AAAA-MM-DD", Mes = "AAAA-MM".
export type Data = string;
export type Mes = string;

// "en-CA" escreve a data já no formato AAAA-MM-DD.
const DIA_EM_SAO_PAULO = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

// O dia de hoje em São Paulo, mesmo com o servidor em UTC (01h UTC de 01/02 ainda é 31/01).
export function hojeEmSaoPaulo(agora: Date): Data {
  if (Number.isNaN(agora.getTime())) {
    throw new Error('Data inválida.');
  }
  return DIA_EM_SAO_PAULO.format(agora);
}

const HORA_EM_SAO_PAULO = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'America/Sao_Paulo',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

// A hora de agora em São Paulo, "HH:MM", para comparar com um horário como o da notificação ("08:00").
export function horaEmSaoPaulo(agora: Date): string {
  if (Number.isNaN(agora.getTime())) {
    throw new Error('Data inválida.');
  }
  return HORA_EM_SAO_PAULO.format(agora);
}

// Só o dia, ou meia-noite UTC exata: o banco mandou uma data sem horário de verdade.
const SEM_HORARIO = /^(\d{4}-\d{2}-\d{2})(?:T00:00:00(?:\.0+)?(?:Z|\+00:00))?$/;

// RN27: data com horário (UTC) vira o dia de São Paulo; data sem horário fica como veio.
export function dataLocal(iso: string): Data {
  const semHorario = SEM_HORARIO.exec(iso);
  if (semHorario?.[1]) {
    return semHorario[1];
  }
  return hojeEmSaoPaulo(new Date(iso));
}

export function mesDe(d: Data): Mes {
  return d.slice(0, 7);
}

function anoEMes(m: Mes): [number, number] {
  const [ano, mes] = m.split('-').map(Number);
  if (
    ano === undefined ||
    mes === undefined ||
    !Number.isInteger(ano) ||
    !Number.isInteger(mes) ||
    mes < 1 ||
    mes > 12
  ) {
    throw new Error(`Mês inválido: "${m}". Use o formato AAAA-MM.`);
  }
  return [ano, mes];
}

function doisDigitos(n: number): string {
  return String(n).padStart(2, '0');
}

export function diasNoMes(m: Mes): number {
  const [ano, mes] = anoEMes(m);
  // Dia 0 do mês seguinte é o último dia deste mês.
  return new Date(Date.UTC(ano, mes, 0)).getUTCDate();
}

// Dia que não existe no mês (31 em fevereiro, 31 em abril) vira o último dia do mês.
export function diaNoMes(m: Mes, dia: number): Data {
  return `${m}-${doisDigitos(Math.min(dia, diasNoMes(m)))}`;
}

export function somarMeses(m: Mes, n: number): Mes {
  const [ano, mes] = anoEMes(m);
  const total = ano * 12 + (mes - 1) + n;
  return `${Math.floor(total / 12)}-${doisDigitos((total % 12) + 1)}`;
}

// Todos os meses de "de" até "ate", incluindo os dois. Vazia se "de" vier depois de "ate".
export function listaMeses(de: Mes, ate: Mes): Mes[] {
  const meses: Mes[] = [];
  for (let m = de; m <= ate; m = somarMeses(m, 1)) {
    meses.push(m);
  }
  return meses;
}
