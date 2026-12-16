// Mudar um dado pela tela: um toque, um comando (RN28). Igual em todas as telas: a chave, o "salvando",
// o erro para a pessoa e as leituras que o comando deixa velhas.
import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { ErroDaApi, novaChave, pedir, type Metodo } from './api';
import { useConectado } from './componentes/SemConexao';
import { mensagemDe } from './consultas';

/** A resposta de toda mudança de dado (docs/api.md): a operação, para o Desfazer, e o item como ficou. */
export interface RespostaDeMudanca<T = unknown> {
  operacao_id: number;
  item?: T;
}

export interface ErroDoComando {
  mensagem: string;
  campos: Record<string, string>;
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
  | 'configuracao';

/**
 * Manda o comando com uma chave por toque. A chave vale para o mesmo pedido: se a rede cair e a pessoa
 * tocar de novo, vai a mesma chave e o servidor não grava em dobro; se a pessoa mudar o pedido, é outro
 * comando e ganha chave nova. Devolve a resposta, ou `null` quando deu erro (o erro fica em `erro`).
 */
export function useComando(invalida: readonly Leitura[]) {
  const cliente = useQueryClient();
  const conectado = useConectado();
  const chave = useRef<{ pedido: string; chave: string } | null>(null);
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
      for (const raiz of invalida) void cliente.invalidateQueries({ queryKey: [raiz] });
      return resposta;
    } catch (e) {
      if (!(e instanceof ErroDaApi && e.codigo === 'SEM_CONEXAO')) chave.current = null;
      setErro({ mensagem: mensagemDe(e), campos: e instanceof ErroDaApi ? e.campos : {} });
      return null;
    } finally {
      setExecutando(false);
    }
  }

  return {
    executar,
    executando,
    erro,
    conectado,
    /** Erro achado antes de enviar (campo vazio, valor fora do formato). */
    recusar: (campos: Record<string, string>) => setErro({ mensagem: 'Confira o que está marcado.', campos }),
    limpar: () => setErro(null),
  };
}

export type Comando = ReturnType<typeof useComando>;
