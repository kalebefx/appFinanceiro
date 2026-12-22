// TanStack Query: cache das leituras, guardado no localStorage para abrir sem internet (RNF01, design 5.7).
import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister';
import { QueryCache, QueryClient, onlineManager } from '@tanstack/react-query';
import type { PersistQueryClientProviderProps } from '@tanstack/react-query-persist-client';
import { ErroDaApi } from './api';

const SETE_DIAS_MS = 7 * 24 * 60 * 60 * 1000;

export function criarCliente(): QueryClient {
  // O TanStack começa achando que há internet; o navegador sabe de verdade.
  onlineManager.setOnline(navigator.onLine);

  const cliente: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      // Sessão vencida no meio do uso: confere a sessão de novo, e o App mostra o Entrar.
      onError: (erro, consulta) => {
        if (
          erro instanceof ErroDaApi &&
          erro.codigo === 'NAO_AUTENTICADO' &&
          consulta.queryKey[0] !== 'sessao'
        ) {
          void cliente.invalidateQueries({ queryKey: ['sessao'] });
        }
      },
    }),
    defaultOptions: {
      queries: {
        // O guardado precisa viver pelo menos tanto quanto o localStorage o mantém.
        gcTime: SETE_DIAS_MS,
        // Só a rede caída vale tentar de novo; erro do servidor já vem com a mensagem certa.
        retry: (falhas, erro) => erro instanceof ErroDaApi && erro.codigo === 'SEM_CONEXAO' && falhas < 2,
      },
    },
  });
  return cliente;
}

export function criarPersistencia(): PersistQueryClientProviderProps['persistOptions'] {
  return {
    persister: createSyncStoragePersister({ storage: localStorage, key: 'appfinanceiro-consultas' }),
    maxAge: SETE_DIAS_MS,
    // Mudou o formato do que está guardado? Troque o número e o app joga fora o cache velho.
    buster: '2',
  };
}

/** A mensagem de qualquer erro, para a pessoa. Nunca em branco. */
export function mensagemDe(erro: unknown): string {
  if (erro instanceof ErroDaApi) return erro.mensagem;
  return 'Algo deu errado do nosso lado. Tente de novo.';
}
