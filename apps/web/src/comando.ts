// Mudar um dado pela tela: um toque, um comando (RN28). Igual em todas as telas: a chave, o "salvando",
// o erro para a pessoa e as leituras que o comando deixa velhas.
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';
import { ErroDaApi, novaChave, pedir, podeTerGravado, type Metodo } from './api';
import { useConectado } from './componentes/SemConexao';
import { conferirSessao, mensagemDe, semSessao } from './consultas';

/** A resposta de toda mudança de dado (docs/api.md): a operação, para o Desfazer, e o item como ficou. */
export interface RespostaDeMudanca<T = unknown> {
  operacao_id: number;
  item?: T;
}

export interface ErroDoComando {
  mensagem: string;
  campos: Record<string, string>;
  /** A sessão acabou: o formulário mostra o caminho para entrar sem perder o que foi digitado. */
  semSessao?: boolean;
}

/**
 * As raízes das chaves do TanStack Query. Cada comando diz quais leituras ele deixa velhas, e só elas
 * são buscadas de novo.
 */
export type Leitura =
  | 'mes'
  | 'lancamentos'
  | 'cartoes'
  | 'compras-parceladas'
  | 'banco'
  | 'categorias'
  | 'estado'
  | 'revisao'
  | 'configuracao'
  | 'entradas'
  | 'contas-fixas'
  | 'contas-futuras'
  | 'ajustes'
  | 'guardado'
  | 'desejos'
  | 'dividas'
  | 'valores-a-receber'
  | 'mensagens'
  | 'uso-ia';

/**
 * Marca as leituras como velhas. Quem muda o mês muda também os desejos: o "cabe" da lista sai da mesma conta
 * (`GET /desejos`), o Guardado soma os meses fechados (RN17), e apagar o gasto de um desejo comprado devolve o desejo para a lista.
 */
export function reler(cliente: QueryClient, leituras: readonly Leitura[]): void {
  const raizes = new Set(leituras);
  if (raizes.has('mes')) raizes.add('desejos').add('guardado');
  for (const raiz of raizes) void cliente.invalidateQueries({ queryKey: [raiz] });
}

/**
 * O que uma ferramenta do chat pode mudar: lançar, corrigir, cadastrar ou dar baixa (plano da S03, Tarefa 8).
 */
export const MUDA_PELO_CHAT: readonly Leitura[] = [
  'mes',
  'lancamentos',
  'compras-parceladas',
  'revisao',
  'desejos',
  'dividas',
  'valores-a-receber',
  'entradas',
  'contas-fixas',
  'contas-futuras',
];

/** Para chamar no evento `operacao` do chat: quem mudou o dado foi a IA, no servidor, sem passar pelo `useComando`. */
export function useAtualizarDepoisDoChat(): () => void {
  const cliente = useQueryClient();
  return useCallback(() => reler(cliente, MUDA_PELO_CHAT), [cliente]);
}

/**
 * Manda o comando com uma chave por toque. A chave vale para o mesmo pedido: se a rede cair e a pessoa
 * tocar de novo, vai a mesma chave e o servidor não grava em dobro; se a pessoa mudar o pedido, é outro
 * comando e ganha chave nova. Devolve a resposta, ou `null` quando deu erro (o erro fica em `erro`).
 */
export function useComando(invalida: readonly Leitura[]) {
  const cliente = useQueryClient();
  const conectado = useConectado();
  const chave = useRef<{ pedido: string; chave: string } | null>(null);
  const emFormulario = useRef(false);
  const [executando, setExecutando] = useState(false);
  const [erro, setErro] = useState<ErroDoComando | null>(null);

  async function executar<T>(metodo: Metodo, caminho: string, corpo?: unknown): Promise<T | null> {
    const pedido = `${metodo} ${caminho} ${JSON.stringify(corpo ?? null)}`;
    if (chave.current?.pedido !== pedido) chave.current = { pedido, chave: novaChave() };
    setExecutando(true);
    setErro(null);
    try {
      const resposta = await pedir<T>(metodo, caminho, corpo, { chave: chave.current.chave });
      chave.current = null;
      reler(cliente, invalida);
      return resposta;
    } catch (e) {
      if (!podeTerGravado(e)) chave.current = null;
      // O item mudou ou sumiu por outro aparelho: a lista que a pessoa vê está velha.
      if (e instanceof ErroDaApi && ['NAO_ENCONTRADO', 'CONFLITO'].includes(e.codigo))
        reler(cliente, invalida);
      // Trocar a tela pelo Entrar jogaria fora o que está no formulário: lá, isso espera ele fechar.
      if (semSessao(e) && !emFormulario.current) conferirSessao(cliente);
      setErro({
        mensagem: mensagemDe(e),
        campos: e instanceof ErroDaApi ? e.campos : {},
        semSessao: semSessao(e),
      });
      return null;
    } finally {
      setExecutando(false);
    }
  }

  /** O `Formulario` chama ao abrir; o que volta roda ao fechar. */
  const abrirFormulario = useCallback(() => {
    emFormulario.current = true;
    return () => {
      emFormulario.current = false;
    };
  }, []);

  return {
    executar,
    abrirFormulario,
    executando,
    erro,
    conectado,
    /** Erro achado antes de enviar (campo vazio, valor fora do formato). */
    recusar: (campos: Record<string, string>) => setErro({ mensagem: 'Confira o que está marcado.', campos }),
    limpar: () => setErro(null),
  };
}

export type Comando = ReturnType<typeof useComando>;
