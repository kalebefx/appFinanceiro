// As 4 abas do visual 4.2: Chat, Seu ano, Lançamentos e Ajustes, na barra de baixo (no PC, à esquerda). As abas guardam
// o que vale para o app inteiro: a folha "Novo", a folha do mês e o aviso de baixo com o Desfazer.
import type { Mes } from '@appfinanceiro/core';
import { useEffect, useState } from 'react';
import { Ano } from '../telas/Ano';
import { Chat } from '../telas/Chat';
import { Lancamentos } from '../telas/Lancamentos';
import { Mais } from '../telas/Mais';
import { Novo } from '../telas/Novo';
import { Aviso, AvisoContexto, type DadosDoAviso } from './Aviso';
import { useFimDaBusca } from './Avisos';
import { useCamada } from './Folha';
import { FolhaDoMes } from './FolhaDoMes';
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
  const folhaDoMes = useCamada<Mes>();
  const [mesDoAno, setMesDoAno] = useState<Mes>();
  const [aviso, setAviso] = useState<DadosDoAviso | null>(null);
  const [saiuDoChat, setSaiuDoChat] = useState(false);
  const abrirNovo = () => novo.abrir(true);

  /** `mes`: o mês que o Seu ano abre escolhido. Pela barra, ele abre no mês atual. */
  function irPara(nova: Aba, mes?: Mes) {
    setMesDoAno(mes);
    if (nova !== aba) setAba(nova);
    if (nova !== 'chat') setSaiuDoChat(true);
    window.scrollTo({ top: 0 });
  }

  // Tocaram na notificação com o app já aberto (sw.ts): vai até a revisão sem recarregar nem fechar o que está aberto.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const avisos = navigator.serviceWorker;
    const aoTocar = ({ data }: MessageEvent<{ abrir?: string } | null>) => {
      if (!data?.abrir) return;
      setSaiuDoChat(false);
      setAba('chat');
      document.querySelector('.msgs')?.scrollTo({ top: 0 });
    };
    avisos.addEventListener('message', aoTocar);
    return () => avisos.removeEventListener('message', aoTocar);
  }, []);

  return (
    <AvisoContexto.Provider value={setAviso}>
      <div className="com-abas">
        {aba === 'chat' && (
          <Chat
            primeiraVez={!saiuDoChat}
            aoVerOAno={() => irPara('ano')}
            aoVerMes={folhaDoMes.abrir}
            aoNovo={abrirNovo}
          />
        )}
        {aba === 'ano' && (
          <Ano key={mesDoAno} aoNovo={abrirNovo} {...(mesDoAno ? { mesInicial: mesDoAno } : {})} />
        )}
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

        {folhaDoMes.aberta && (
          <FolhaDoMes
            mes={folhaDoMes.aberta}
            aoFechar={folhaDoMes.fechar}
            aoAbrirNoAno={(mes) => {
              folhaDoMes.fechar();
              irPara('ano', mes);
            }}
          />
        )}
        {novo.aberta && (
          <Novo aoFechar={novo.fechar} aoSalvar={(texto, operacaoId) => setAviso({ texto, operacaoId })} />
        )}
        <Aviso aviso={aviso} aoMudar={setAviso} />
      </div>
    </AvisoContexto.Provider>
  );
}
