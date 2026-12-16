// As 4 abas do protótipo: Chat, Seu ano, Lançamentos e Mais, com a barra flutuante embaixo. As abas guardam
// o que vale para o app inteiro: a folha "Novo" e o aviso de baixo com o Desfazer.
import { useState } from 'react';
import { Lancamentos } from '../telas/Lancamentos';
import { Mais } from '../telas/Mais';
import { Mes } from '../telas/Mes';
import { Novo } from '../telas/Novo';
import { Aviso, AvisoContexto, type DadosDoAviso } from './Aviso';
import { useCamada } from './Folha';
import { ICONE, Icone } from './Icone';
import { SemConexao } from './SemConexao';

export type Aba = 'chat' | 'ano' | 'lancamentos' | 'mais';

const ABAS: { aba: Aba; rotulo: string; icone: string }[] = [
  { aba: 'chat', rotulo: 'Chat', icone: ICONE.chat },
  { aba: 'ano', rotulo: 'Seu ano', icone: ICONE.ano },
  { aba: 'lancamentos', rotulo: 'Lançamentos', icone: ICONE.lanc },
  { aba: 'mais', rotulo: 'Mais', icone: ICONE.mais },
];

/**
 * Abre em "Seu ano" enquanto a aba Chat é só o lugar da revisão do dia; quando a revisão chegar (Tarefa 12,
 * parte B), o app passa a abrir no Chat, como no protótipo.
 */
export function Abas({ inicial = 'ano' }: { inicial?: Aba }) {
  const [aba, setAba] = useState<Aba>(inicial);
  const novo = useCamada<true>();
  const [aviso, setAviso] = useState<DadosDoAviso | null>(null);
  const abrirNovo = () => novo.abrir(true);

  function irPara(nova: Aba) {
    if (nova !== aba) setAba(nova);
    window.scrollTo({ top: 0 });
  }

  return (
    <AvisoContexto.Provider value={setAviso}>
      <div className="com-abas">
        {aba === 'chat' && <Chat />}
        {aba === 'ano' && <Mes aoNovo={abrirNovo} />}
        {aba === 'lancamentos' && <Lancamentos aoNovo={abrirNovo} />}
        {aba === 'mais' && <Mais />}

        <nav className="nav" aria-label="Telas">
          {ABAS.map((a) => (
            <button
              key={a.aba}
              type="button"
              aria-current={a.aba === aba ? 'page' : undefined}
              onClick={() => irPara(a.aba)}
            >
              <Icone d={a.icone} tamanho={22} />
              <span>{a.rotulo}</span>
            </button>
          ))}
        </nav>

        {novo.aberta && (
          <Novo aoFechar={novo.fechar} aoSalvar={(texto, operacaoId) => setAviso({ texto, operacaoId })} />
        )}
        <Aviso aviso={aviso} aoMudar={setAviso} />
      </div>
    </AvisoContexto.Provider>
  );
}

/** O lugar da revisão do dia. O chat entra em volta dela na S03. */
function Chat() {
  return (
    <main className="app">
      <SemConexao />
      <div className="cab">
        <div>
          <h1>Chat</h1>
          <p className="sub">A revisão do dia</p>
        </div>
      </div>
      <div className="card estado">
        <p>A revisão do dia aparece aqui quando o banco estiver ligado.</p>
      </div>
    </main>
  );
}
