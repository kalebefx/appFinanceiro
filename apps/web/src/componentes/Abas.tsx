// As 4 abas do visual 4.2: Chat, Seu ano, Lançamentos e Ajustes, na barra de baixo (no PC, à esquerda). As abas guardam
// o que vale para o app inteiro: a folha "Novo" e o aviso de baixo com o Desfazer.
import { useState } from 'react';
import { Ano } from '../telas/Ano';
import { Chat } from '../telas/Chat';
import { Lancamentos } from '../telas/Lancamentos';
import { Mais } from '../telas/Mais';
import { Novo } from '../telas/Novo';
import { Aviso, AvisoContexto, type DadosDoAviso } from './Aviso';
import { useFimDaBusca } from './Avisos';
import { useCamada } from './Folha';
import { ICONE, Icone } from './Icone';
import { Logo } from './Logo';

export type Aba = 'chat' | 'ano' | 'lancamentos' | 'mais';

const ABAS: { aba: Aba; rotulo: string; icone: string }[] = [
  { aba: 'chat', rotulo: 'Chat', icone: ICONE.chat },
  { aba: 'ano', rotulo: 'Seu ano', icone: ICONE.ano },
  { aba: 'lancamentos', rotulo: 'Lançamentos', icone: ICONE.lanc },
  { aba: 'mais', rotulo: 'Ajustes', icone: ICONE.mais },
];

// A notificação da revisão abre "/?aba=revisao" (sw.ts); sem nada, o app abre no Chat, como no protótipo.
const DA_URL: Record<string, Aba> = {
  revisao: 'chat',
  chat: 'chat',
  ano: 'ano',
  lancamentos: 'lancamentos',
  mais: 'mais',
};

function abaDaUrl(): Aba {
  const pedida = new URLSearchParams(window.location.search).get('aba') ?? '';
  return Object.hasOwn(DA_URL, pedida) ? (DA_URL[pedida] ?? 'chat') : 'chat';
}

export function Abas() {
  const [aba, setAba] = useState<Aba>(abaDaUrl);
  useFimDaBusca();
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
        {aba === 'chat' && (
          <Chat aoVerOAno={() => irPara('ano')} aoVerMes={() => irPara('ano')} aoNovo={abrirNovo} />
        )}
        {aba === 'ano' && <Ano aoNovo={abrirNovo} />}
        {aba === 'lancamentos' && <Lancamentos aoNovo={abrirNovo} />}
        {aba === 'mais' && <Mais />}

        <nav className="nav" aria-label="Telas">
          <span className="nav-logo">
            <Logo />
          </span>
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
