// TanStack Query: cache das leituras, guardado no localStorage para abrir sem internet (RNF01, design 5.7).
import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister';
import { QueryCache, QueryClient, onlineManager } from '@tanstack/react-query';
import type { PersistQueryClientProviderProps } from '@tanstack/react-query-persist-client';
import { ErroDaApi } from './api';
import { apagarFormularios } from './rascunho';

const SETE_DIAS_MS = 7 * 24 * 60 * 60 * 1000;

const GUARDADO = 'appfinanceiro-consultas';

export const semSessao = (erro: unknown): boolean =>
  erro instanceof ErroDaApi && erro.codigo === 'NAO_AUTENTICADO';

export function conferirSessao(cliente: QueryClient): void {
  void cliente.invalidateQueries({ queryKey: ['sessao'] });
}

/**
 * Tira deste aparelho os gastos, os meses, a conversa e o rascunho dos formulários (RNF13). O localStorage sai na hora: o TanStack só o regrava
 * depois de um tempo, e quem toca em "Sair" e fecha a aba deixaria tudo lá.
 */
export function apagarDoAparelho(cliente: QueryClient): void {
  cliente.removeQueries({ predicate: (q) => q.queryKey[0] !== 'sessao' });
  localStorage.removeItem(GUARDADO);
  apagarFormularios();
}

export function criarCliente(): QueryClient {
  // O TanStack começa achando que há internet; o navegador sabe de verdade.
  onlineManager.setOnline(navigator.onLine);

  const cliente: QueryClient = new QueryClient({
    queryCache: new QueryCache({
      onError: (erro, consulta) => {
        if (!semSessao(erro)) return;
        // Sessão fechada, daqui ou de outro aparelho: os dados não ficam neste.
        if (consulta.queryKey[0] === 'sessao') apagarDoAparelho(cliente);
        // Sessão vencida no meio do uso: confere a sessão de novo, e o App mostra o Entrar.
        else conferirSessao(cliente);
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
    persister: createSyncStoragePersister({ storage: localStorage, key: GUARDADO }),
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
