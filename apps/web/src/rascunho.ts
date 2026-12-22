// O que a pessoa escreveu no chat e ainda não chegou ao servidor: o texto do campo e as mensagens que falharam. Fica
// no sessionStorage: aguenta trocar de aba do app, recarregar e entrar de novo, e some ao fechar o app ou em "Sair".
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
