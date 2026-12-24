// O que a pessoa escreveu no chat e ainda não chegou ao servidor: o texto do campo e as mensagens que falharam. Fica
// no sessionStorage: aguenta trocar de aba do app, recarregar e entrar de novo, e some ao fechar o app ou em "Sair".
// Mais abaixo, o rascunho dos formulários, no localStorage: aguenta fechar o app, e vence em 24 horas.
const TEXTO = 'appfinanceiro-rascunho';
const FALHAS = 'appfinanceiro-nao-enviadas';

export interface NaoEnviada {
  chave: string;
  texto: string;
  dia: string;
  erro: string | null;
}

export const lerRascunho = (): string => sessionStorage.getItem(TEXTO) ?? '';
export const guardarRascunho = (texto: string): void => guardar(TEXTO, texto);

export function lerNaoEnviadas(): NaoEnviada[] {
  try {
    const lidas: unknown = JSON.parse(sessionStorage.getItem(FALHAS) ?? '[]');
    return Array.isArray(lidas) ? (lidas as NaoEnviada[]) : [];
  } catch {
    return [];
  }
}

export const guardarNaoEnviadas = (falhas: NaoEnviada[]): void =>
  guardar(FALHAS, falhas.length === 0 ? '' : JSON.stringify(falhas));

export function apagarRascunhos(): void {
  sessionStorage.removeItem(TEXTO);
  sessionStorage.removeItem(FALHAS);
}

function guardar(nome: string, valor: string): void {
  if (valor === '') sessionStorage.removeItem(nome);
  else sessionStorage.setItem(nome, valor);
}

// ---------- formulários (quem usa é o `ComRascunho`, em componentes/Rascunho.tsx) ----------

const FORMULARIOS = 'appfinanceiro-formularios';
const VENCE_MS = 24 * 60 * 60 * 1000;

export type Valores = Record<string, string>;

interface RascunhoGuardado {
  /** Quando a pessoa digitou por último, em milissegundos. */
  em: number;
  /** Os dados do registro que estava sendo corrigido; vazio no formulário novo. */
  versao: string;
  valores: Valores;
}

const ehObjeto = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;

function ehRascunho(x: unknown): x is RascunhoGuardado {
  return (
    ehObjeto(x) &&
    typeof x.em === 'number' &&
    typeof x.versao === 'string' &&
    ehObjeto(x.valores) &&
    Object.values(x.valores).every((v) => typeof v === 'string')
  );
}

/** Só os que ainda valem. Relógio que voltou no tempo também vence: não dá para saber a idade. */
function lerFormularios(): Record<string, RascunhoGuardado> {
  const lidos: unknown = JSON.parse(localStorage.getItem(FORMULARIOS) ?? '{}');
  if (!ehObjeto(lidos)) return {};
  const agora = Date.now();
  return Object.fromEntries(
    Object.entries(lidos).filter(
      (par): par is [string, RascunhoGuardado] =>
        ehRascunho(par[1]) && par[1].em <= agora && agora - par[1].em < VENCE_MS,
    ),
  );
}

/** O rascunho é uma ajuda: armazenamento cheio, bloqueado ou estragado não pode parar o formulário. */
function tentar<T>(fazer: () => T, senao: T): T {
  try {
    return fazer();
  } catch {
    return senao;
  }
}

function mudarFormularios(mudar: (todos: Record<string, RascunhoGuardado>) => void): void {
  tentar(() => {
    const todos = tentar(lerFormularios, {});
    mudar(todos);
    if (Object.keys(todos).length === 0) localStorage.removeItem(FORMULARIOS);
    else localStorage.setItem(FORMULARIOS, JSON.stringify(todos));
  }, undefined);
}

/** O que foi digitado neste formulário, ou `null`. De outra versão do registro, não vale. */
export function lerFormulario(nome: string, versao: string): Valores | null {
  const guardado = tentar(lerFormularios, {})[nome];
  return guardado?.versao === versao ? guardado.valores : null;
}

export const guardarFormulario = (nome: string, versao: string, valores: Valores): void =>
  mudarFormularios((todos) => {
    todos[nome] = { em: Date.now(), versao, valores };
  });

export const apagarFormulario = (nome: string): void =>
  mudarFormularios((todos) => {
    delete todos[nome];
  });

/** Ao abrir o app: o vencido sai do aparelho mesmo que a pessoa nunca mais abra aquela folha. */
export const apagarFormulariosVencidos = (): void => mudarFormularios(() => {});

export const apagarFormularios = (): void => tentar(() => localStorage.removeItem(FORMULARIOS), undefined);
