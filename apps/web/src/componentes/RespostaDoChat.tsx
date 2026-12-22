// A resposta da IA na conversa (docs/api.md, bloco 7): os eventos do servidor, na ordem, iguais no fluxo e no
// histórico. O texto da IA entra como texto puro, nunca como HTML.
import { useState } from 'react';
import { MUDA_PELO_CHAT, useComando, type RespostaDeMudanca } from '../comando';
import type { EventoDoChat } from '../fluxo';
import { CartaoDoChat } from './CartaoDoChat';
import { Feito } from './Feito';

interface Acoes {
  aoVerOAno: () => void;
  aoNovo: () => void;
  /** Manda a opção tocada como a próxima mensagem. `null`: já respondida, sem conexão ou com outra resposta a caminho. */
  aoResponder: ((texto: string) => void) | null;
}

export function RespostaDoChat({ eventos, ...acoes }: { eventos: readonly EventoDoChat[] } & Acoes) {
  return juntarTextos(eventos).map((e, i) => (
    <Evento key={e.tipo === 'operacao' ? `o${e.operacao_id}` : i} evento={e} {...acoes} />
  ));
}

/** Dois textos seguidos são um só: o segundo já começa com a quebra de linha dele. */
function juntarTextos(eventos: readonly EventoDoChat[]): EventoDoChat[] {
  const juntos: EventoDoChat[] = [];
  for (const e of eventos) {
    const ultimo = juntos[juntos.length - 1];
    if (e.tipo === 'texto' && ultimo?.tipo === 'texto') {
      juntos[juntos.length - 1] = { tipo: 'texto', texto: ultimo.texto + e.texto };
    } else juntos.push(e);
  }
  return juntos;
}

// "Não entendi. Quer anotar pelo formulário?" e as outras frases do servidor que mandam para lá (RF62).
const CITA_O_FORMULARIO = /formulário[.?]\s*$/;

function Evento({ evento: e, aoVerOAno, aoNovo, aoResponder }: { evento: EventoDoChat } & Acoes) {
  switch (e.tipo) {
    case 'texto':
      return (
        <>
          <p className="texto-ia">{e.texto}</p>
          {CITA_O_FORMULARIO.test(e.texto) && <AbrirFormulario aoNovo={aoNovo} />}
        </>
      );
    case 'cartao':
      return <CartaoDoChat cartao={e.cartao} aoVerOAno={aoVerOAno} />;
    case 'operacao':
      return <Feito operacaoId={e.operacao_id} descricao={e.descricao} lancamentoId={e.lancamento_id} />;
    case 'pergunta':
      return e.apagar_lancamento_id === undefined ? (
        <Opcoes texto={e.texto} opcoes={e.opcoes} aoEscolher={aoResponder} />
      ) : (
        <Apagar texto={e.texto} lancamentoId={e.apagar_lancamento_id} />
      );
    case 'ia_pausada':
      return (
        <>
          <p className="texto-ia">{e.mensagem}</p>
          <AbrirFormulario aoNovo={aoNovo} />
        </>
      );
    case 'erro':
      return <p className="erro">{e.mensagem}</p>;
    default:
      return null;
  }
}

function AbrirFormulario({ aoNovo }: { aoNovo: () => void }) {
  return (
    <div className="respostas">
      <button type="button" className="resp pri" onClick={aoNovo}>
        Abrir formulário
      </button>
    </div>
  );
}

function Opcoes({
  texto,
  opcoes,
  aoEscolher,
}: {
  texto: string;
  opcoes: string[];
  aoEscolher: ((opcao: string) => void) | null;
}) {
  return (
    <>
      <p className="texto-ia">{texto}</p>
      <div className="respostas" role="group" aria-label={texto}>
        {opcoes.map((o) => (
          <button
            key={o}
            type="button"
            className="resp"
            disabled={aoEscolher === null}
            onClick={() => aoEscolher?.(o)}
          >
            {o}
          </button>
        ))}
      </div>
    </>
  );
}

/** RNF05: a IA só pergunta; quem apaga é este toque. "Manter" não chama nada. */
function Apagar({ texto, lancamentoId }: { texto: string; lancamentoId: number }) {
  const comando = useComando(MUDA_PELO_CHAT);
  const [feito, setFeito] = useState<'mantido' | { operacaoId: number } | null>(null);
  const desligado = comando.executando || !comando.conectado;

  async function apagar() {
    const r = await comando.executar<RespostaDeMudanca>('DELETE', `/api/v1/lancamentos/${lancamentoId}`);
    if (r) setFeito({ operacaoId: r.operacao_id });
  }

  return (
    <>
      <p className="texto-ia">{texto}</p>
      {feito === 'mantido' ? (
        <p className="fraco">Mantido.</p>
      ) : feito ? (
        <Feito operacaoId={feito.operacaoId} descricao="Apagado" />
      ) : (
        <div className="respostas" role="group" aria-label={texto}>
          <button
            type="button"
            className="resp"
            disabled={desligado}
            aria-busy={comando.executando}
            onClick={() => void apagar()}
          >
            Apagar
          </button>
          <button
            type="button"
            className="resp"
            disabled={comando.executando}
            onClick={() => setFeito('mantido')}
          >
            Manter
          </button>
        </div>
      )}
      {comando.erro && (
        <p className="erro" role="alert">
          {comando.erro.mensagem}
        </p>
      )}
    </>
  );
}
