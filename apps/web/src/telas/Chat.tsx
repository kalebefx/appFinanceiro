// Chat (RF12, RF26, RF29, RF56, RF62; docs/api.md, bloco 7; visual 4.2): o topo com a sobra do mês, a revisão do dia,
// a conversa e o campo fixo embaixo. Só a conversa rola; o topo encolhe quando a pessoa rola ou manda mensagem.
import { hojeEmSaoPaulo, type Mes } from '@appfinanceiro/core';
import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent,
} from 'react';
import { novaChave } from '../api';
import { Avisos } from '../componentes/Avisos';
import { ICONE, Icone } from '../componentes/Icone';
import { RespostaDoChat } from '../componentes/RespostaDoChat';
import { useConectado } from '../componentes/SemConexao';
import { TopoDoChat } from '../componentes/TopoDoChat';
import { mensagemDe } from '../consultas';
import { useConversa, type Troca } from '../conversa';
import { diaEMes } from '../formatar';
import { useEstado, useRevisao } from '../leituras';
import { guardarRascunho, lerRascunho } from '../rascunho';
import { Revisao } from './Revisao';

const SUGESTOES = [
  'Cabe um tênis de 250?',
  'Gastei 30 no mercado',
  'Quanto sobra em março?',
  'Posso comprar um fone de 300 em 3x?',
];

/** O limite do servidor (docs/api.md, bloco 7). */
const MAXIMO_DE_LETRAS = 2000;

interface Props {
  aoVerOAno: () => void;
  aoNovo: () => void;
  /** "De onde vem", "Outro mês" e o número do topo: o mês aberto por dentro. */
  aoVerMes: (mes: Mes) => void;
  /** A primeira vez desde que o app abriu: aí a revisão do dia e os avisos vêm antes da conversa. */
  primeiraVez: boolean;
}

export function Chat({ aoVerOAno, aoNovo, aoVerMes, primeiraVez }: Props) {
  const conversa = useConversa();
  const conectado = useConectado();
  const abreNoFim = useAbreNoFim(primeiraVez, !conversa.historico.isLoading);
  const { caixa, encolhido, encolher, irAoFim, aoRolar, aoMexer, longeDoFim } = useRolagem(
    conversa.trocas,
    abreNoFim,
  );
  const ultima = conversa.trocas[conversa.trocas.length - 1];

  function mandar(texto: string, chave?: string) {
    if (!conectado || conversa.mandando) return;
    encolher();
    void conversa.mandar(texto, chave);
    irAoFim();
  }

  return (
    <main className="app chat">
      <TopoDoChat encolhido={encolhido} aoVerMes={aoVerMes} aoNovo={aoNovo} />
      <div
        className="msgs"
        ref={caixa}
        onScroll={aoRolar}
        onWheel={aoMexer}
        onTouchMove={aoMexer}
        onPointerDown={aoMexer}
        onKeyDown={aoMexer}
        onMouseDown={manterOFoco}
      >
        <Avisos />
        <Revisao />
        <Historico conversa={conversa} />
        <div className="conversa" aria-live="polite" aria-busy={conversa.historico.isFetchingNextPage}>
          {conversa.trocas.map((t, i) => (
            <Fragment key={t.chave}>
              <Dia dia={t.dia} anterior={conversa.trocas[i - 1]?.dia} />
              <UmaTroca
                troca={t}
                ultima={t === ultima}
                livre={conectado && !conversa.mandando}
                aoMandar={mandar}
                aoVerOAno={aoVerOAno}
                aoNovo={aoNovo}
              />
            </Fragment>
          ))}
        </div>
      </div>
      <Campo
        conectado={conectado}
        ocupado={conversa.mandando}
        comSugestoes={conversa.trocas.length === 0 && !conversa.historico.isLoading}
        longeDoFim={longeDoFim}
        aoIrAoFim={irAoFim}
        aoMandar={mandar}
      />
    </main>
  );
}

/**
 * Tocar num botão não tira o foco do campo. O teclado do celular continua aberto; e, na conversa, as sugestões não somem
 * no meio do toque: a tela andaria entre apertar e soltar, e o "Desfazer" ou o "Guardar" não receberia o clique.
 */
function manterOFoco(e: MouseEvent) {
  if (e.target instanceof Element && e.target.closest('button')) e.preventDefault();
}

// ---------- a conversa ----------

function Historico({ conversa: { historico } }: { conversa: ReturnType<typeof useConversa> }) {
  if (historico.isError) {
    return (
      <div className="historico">
        <p className="erro">A conversa não carregou. {mensagemDe(historico.error)}</p>
        <button type="button" className="resp" onClick={() => void historico.refetch()}>
          Carregar a conversa
        </button>
      </div>
    );
  }
  if (!historico.data) {
    return historico.fetchStatus === 'paused' ? (
      <p className="fraco">Sem conexão, e a conversa ainda não foi aberta neste aparelho.</p>
    ) : null;
  }
  if (!historico.hasNextPage) return null;
  return (
    <div className="historico">
      <button
        type="button"
        className="resp"
        disabled={historico.isFetchingNextPage}
        aria-busy={historico.isFetchingNextPage}
        onClick={() => void historico.fetchNextPage()}
      >
        {historico.isFetchingNextPage ? 'Buscando…' : 'Ver mensagens mais antigas'}
      </button>
    </div>
  );
}

/** O dia, quando ele muda. A revisão, logo acima, já diz "Hoje". */
function Dia({ dia, anterior }: { dia: string; anterior: string | undefined }) {
  const hoje = hojeEmSaoPaulo(new Date());
  if (dia === (anterior ?? hoje)) return null;
  return <p className="dia">{dia === hoje ? 'Hoje' : diaEMes(dia)}</p>;
}

function UmaTroca({
  troca: t,
  ultima,
  livre,
  aoMandar,
  aoVerOAno,
  aoNovo,
}: {
  troca: Troca;
  ultima: boolean;
  livre: boolean;
  aoMandar: (texto: string, chave?: string) => void;
  aoVerOAno: () => void;
  aoNovo: () => void;
}) {
  const texto = t.texto;
  const tentar = texto === null ? null : (chave: string) => aoMandar(texto, chave);
  return (
    <>
      {texto !== null && <p className="msg eu">{texto}</p>}
      <div className="msg ia">
        <RespostaDoChat
          eventos={t.eventos}
          mensagemId={t.respostaId}
          aoVerOAno={aoVerOAno}
          aoNovo={aoNovo}
          aoResponder={ultima && livre && t.estado === 'pronta' ? (opcao) => aoMandar(opcao) : null}
        />
        {t.estado === 'respondendo' && <p className="pensando">Pensando…</p>}
        {t.erro && (
          <p className="erro" role="alert">
            {t.erro}
          </p>
        )}
        {t.estado === 'sem_resposta' && <p className="fraco">Esta mensagem ficou sem resposta.</p>}
        {(t.estado === 'falhou' || t.estado === 'sem_resposta') && tentar && (
          <TentarDeNovo livre={livre} aoTocar={() => tentar(t.chave)} />
        )}
        {/* A mesma chave repetiria a mesma pausa: aqui é um pedido novo. */}
        {ultima && podePedirOutraVez(t) && tentar && (
          <TentarDeNovo livre={livre} aoTocar={() => tentar(novaChave())} />
        )}
      </div>
    </>
  );
}

function podePedirOutraVez(t: Troca): boolean {
  const fim = t.eventos[t.eventos.length - 1]?.tipo;
  if (t.estado !== 'pronta' || (fim !== 'ia_pausada' && fim !== 'erro')) return false;
  // Já anotou algo antes de parar: mandar tudo outra vez anotaria em dobro.
  return !t.eventos.some((e) => e.tipo === 'operacao');
}

function TentarDeNovo({ livre, aoTocar }: { livre: boolean; aoTocar: () => void }) {
  return (
    <div className="respostas">
      <button type="button" className="resp" disabled={!livre} onClick={aoTocar}>
        Tentar de novo
      </button>
    </div>
  );
}

// ---------- o campo ----------

function Campo({
  conectado,
  ocupado,
  comSugestoes,
  longeDoFim,
  aoIrAoFim,
  aoMandar,
}: {
  conectado: boolean;
  ocupado: boolean;
  /** Conversa vazia: as sugestões aparecem sem precisar tocar no campo. */
  comSugestoes: boolean;
  longeDoFim: boolean;
  aoIrAoFim: () => void;
  aoMandar: (texto: string) => void;
}) {
  const [texto, setTexto] = useState(lerRascunho);
  const [focado, setFocado] = useState(false);
  const pronto = conectado && !ocupado && texto.trim() !== '';
  useTeclado(aoIrAoFim);

  function escrever(novo: string) {
    setTexto(novo);
    guardarRascunho(novo);
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    if (!pronto) return;
    aoMandar(texto.trim());
    escrever('');
  }

  return (
    <div
      className="compo"
      onFocus={() => setFocado(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setFocado(false);
      }}
      onMouseDown={manterOFoco}
    >
      {longeDoFim && !focado && (
        <button type="button" className="ao-fim" aria-label="Ir para o fim da conversa" onClick={aoIrAoFim}>
          <Icone d={ICONE.paraBaixo} tamanho={20} />
        </button>
      )}
      {conectado && !ocupado && texto === '' && (focado || comSugestoes) && (
        <div className="sugs" role="group" aria-label="Sugestões">
          {SUGESTOES.map((s) => (
            <button key={s} type="button" className="sug" onClick={() => aoMandar(s)}>
              {s}
            </button>
          ))}
        </div>
      )}
      <form onSubmit={enviar} autoComplete="off">
        <input
          name="mensagem"
          aria-label="Mensagem"
          placeholder={conectado ? 'Isso cabe? Ou anote um gasto' : 'Sem conexão'}
          enterKeyHint="send"
          maxLength={MAXIMO_DE_LETRAS}
          value={texto}
          disabled={!conectado}
          onChange={(e) => escrever(e.target.value)}
        />
        <button type="submit" className="enviar" aria-label="Enviar" disabled={!pronto}>
          <Icone d={ICONE.enviar} tamanho={20} />
        </button>
      </form>
    </div>
  );
}

/**
 * O teclado do celular cobre a página sem mudar o tamanho dela: o que ele cobre vira `--kb`, e o chat.css sobe o
 * campo. Quando ele abre, a conversa vai para o fim, para a última mensagem não ficar atrás.
 */
function useTeclado(aoAbrir: () => void) {
  const abrir = useRef(aoAbrir);
  useEffect(() => {
    abrir.current = aoAbrir;
  });
  useEffect(() => {
    const visivel = window.visualViewport;
    if (!visivel) return;
    const raiz = document.documentElement;
    let antes = 0;
    const medir = () => {
      // Com zoom de pinça a área visível também encolhe, e não é o teclado.
      const coberto = visivel.scale > 1 ? 0 : window.innerHeight - visivel.height - visivel.offsetTop;
      const kb = Math.max(0, Math.round(coberto));
      raiz.style.setProperty('--kb', `${kb}px`);
      if (kb > 0 && antes === 0) abrir.current();
      antes = kb;
    };
    medir();
    visivel.addEventListener('resize', medir);
    visivel.addEventListener('scroll', medir);
    return () => {
      visivel.removeEventListener('resize', medir);
      visivel.removeEventListener('scroll', medir);
      raiz.style.removeProperty('--kb');
    };
  }, []);
}

// ---------- a rolagem ----------

const MAO_NA_TELA_MS = 1500;

/**
 * Se a conversa abre na última mensagem. Na primeira vez, o que a revisão do dia e os avisos têm para dizer vem antes
 * (RF27, RNF11). `false` também enquanto ainda não dá para saber.
 */
function useAbreNoFim(primeiraVez: boolean, conversaPronta: boolean): boolean {
  const revisao = useRevisao(hojeEmSaoPaulo(new Date()));
  const estado = useEstado();
  if (!conversaPronta || revisao.isPending || estado.isPending) return false;
  const temNovidade =
    revisao.isError ||
    estado.isError ||
    revisao.data.feito.length + revisao.data.perguntas.length > 0 ||
    estado.data.avisos.length > 0;
  return !primeiraVez || !temNovidade;
}

/**
 * O topo encolhe só quando a pessoa rola (gesto dela, não a rolagem da própria tela) ou manda mensagem, e volta
 * inteiro no começo da conversa. Enquanto a resposta chega, a tela acompanha o fim, a menos que a pessoa tenha subido.
 */
function useRolagem(trocas: readonly Troca[], abreNoFim: boolean) {
  const caixa = useRef<HTMLDivElement>(null);
  const [encolhido, setEncolhido] = useState(false);
  const [longeDoFim, setLongeDoFim] = useState(false);
  const mexeu = useRef(0);
  const acompanha = useRef(false);

  function irAoFim() {
    acompanha.current = true;
    requestAnimationFrame(() => {
      const el = caixa.current;
      if (!el) return;
      const parado = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollTo({ top: el.scrollHeight, behavior: parado ? 'auto' : 'smooth' });
    });
  }

  function aoRolar() {
    const el = caixa.current;
    if (!el) return;
    const ateOFim = el.scrollHeight - el.clientHeight - el.scrollTop;
    setLongeDoFim(ateOFim > el.clientHeight);
    if (Date.now() - mexeu.current > MAO_NA_TELA_MS) return;
    acompanha.current = ateOFim < 80;
    if (el.scrollTop > 40) setEncolhido(true);
    // Sem folga para rolar, abrir o topo faria a tela pular entre os dois tamanhos.
    else if (el.scrollTop < 4 && el.scrollHeight - el.clientHeight > 140) setEncolhido(false);
  }

  const ultima = trocas[trocas.length - 1];
  const passo = `${ultima?.chave} ${ultima?.eventos.length} ${ultima?.estado}`;
  useEffect(() => {
    if (acompanha.current) irAoFim();
  }, [passo]);

  // Uma vez só, e sem animação: a pessoa não vê a conversa inteira passar. Se ela já mexeu, fica onde está.
  const abriu = useRef(false);
  useLayoutEffect(() => {
    const el = caixa.current;
    if (!abreNoFim || abriu.current || !el) return;
    abriu.current = true;
    if (mexeu.current === 0) el.scrollTop = el.scrollHeight;
  }, [abreNoFim]);

  // As mensagens antigas entram por cima: a que a pessoa estava lendo fica no mesmo lugar.
  const primeira = trocas[0]?.chave;
  const antes = useRef<{ primeira: string | undefined; altura: number }>({ primeira: undefined, altura: 0 });
  useLayoutEffect(() => {
    const el = caixa.current;
    if (!el) return;
    const { primeira: anterior, altura } = antes.current;
    if (anterior !== undefined && anterior !== primeira && trocas.some((t) => t.chave === anterior)) {
      el.scrollTop += el.scrollHeight - altura;
    }
    antes.current = { primeira, altura: el.scrollHeight };
    // Também sem rolar: o app abre na revisão do dia, e a última mensagem pode estar bem abaixo.
    setLongeDoFim(el.scrollHeight - el.clientHeight - el.scrollTop > el.clientHeight);
  });

  return {
    caixa,
    encolhido,
    encolher: () => setEncolhido(true),
    irAoFim,
    aoRolar,
    aoMexer: () => (mexeu.current = Date.now()),
    longeDoFim,
  };
}
