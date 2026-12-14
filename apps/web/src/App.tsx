// A raiz: sem sessão mostra o Entrar; com sessão, a tela do mês. As leituras ficam guardadas para abrir sem internet.
import { useQuery } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { useState } from 'react';
import { ErroDaApi, pedir } from './api';
import { ErroDaTela } from './componentes/ErroDaTela';
import { SemConexao } from './componentes/SemConexao';
import { criarCliente, criarPersistencia, mensagemDe } from './consultas';
import { Entrar } from './telas/Entrar';
import { Mes } from './telas/Mes';

interface Sessao {
  aparelho: string;
  expira_em: string;
}

export function App() {
  const [cliente] = useState(criarCliente);
  const [persistencia] = useState(criarPersistencia);
  return (
    <PersistQueryClientProvider client={cliente} persistOptions={persistencia}>
      <ErroDaTela aoTentarDeNovo={() => cliente.clear()}>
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
  if (sessao.data) return <Mes />;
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
