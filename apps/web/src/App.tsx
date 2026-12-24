// A raiz: sem sessão mostra o Entrar; com sessão, as abas. As leituras ficam guardadas para abrir sem internet.
import { onlineManager, useQuery } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { useEffect, useState } from 'react';
import { ErroDaApi, pedir } from './api';
import { Abas } from './componentes/Abas';
import { ErroDaTela } from './componentes/ErroDaTela';
import { SemConexao } from './componentes/SemConexao';
import { criarCliente, criarPersistencia, mensagemDe } from './consultas';
import { apagarFormulariosVencidos } from './rascunho';
import { Entrar } from './telas/Entrar';

interface Sessao {
  /** `null` na sessão aberta pelo Google: o login começa por um link, sem corpo. */
  aparelho: string | null;
  expira_em: string;
}

export function App() {
  const [cliente] = useState(criarCliente);
  const [persistencia] = useState(criarPersistencia);
  useEffect(apagarFormulariosVencidos, []);
  return (
    <PersistQueryClientProvider client={cliente} persistOptions={persistencia}>
      {/* Com internet, busca tudo de novo e troca o guardado só quando a resposta chega. Sem internet,
          não joga nada fora: o último mês guardado continua lá para quando a tela voltar a desenhar. */}
      <ErroDaTela
        aoTentarDeNovo={() => (onlineManager.isOnline() ? cliente.refetchQueries() : Promise.resolve())}
      >
        <Raiz />
      </ErroDaTela>
    </PersistQueryClientProvider>
  );
}

function Raiz() {
  const sessao = useQuery({
    queryKey: ['sessao'],
    queryFn: () => pedir<Sessao>('GET', '/api/v1/sessao'),
  });

  if (sessao.error instanceof ErroDaApi && sessao.error.codigo === 'NAO_AUTENTICADO') return <Entrar />;
  if (sessao.data) return <Abas />;
  if (sessao.isError) {
    return (
      <main className="app">
        <div className="card estado" role="alert">
          <p>{mensagemDe(sessao.error)}</p>
          <button type="button" className="btn sec" onClick={() => void sessao.refetch()}>
            Tentar de novo
          </button>
        </div>
      </main>
    );
  }
  return (
    <main className="app" aria-busy="true">
      <SemConexao texto="Sem conexão. Abra o app com internet uma vez para entrar." />
      <span className="so-leitor">Abrindo…</span>
    </main>
  );
}
