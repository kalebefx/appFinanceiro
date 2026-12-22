// A folha que sobe por baixo (protótipo) e as camadas que entram no histórico: o "voltar" do Android ou do
// navegador fecha a folha ou a tela de dentro de Mais, em vez de sair do app.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

let proximaCamada = 0;

function camadasAbertas(): string[] {
  return (window.history.state as { camadas?: string[] } | null)?.camadas ?? [];
}

/**
 * Algo aberto por cima (folha, tela de dentro) que o "voltar" fecha. Abrir põe uma casa no histórico com
 * o nome desta camada; o `popstate` fecha toda camada que não está mais no histórico. Fechar pela tela volta
 * uma casa, se esta camada for a de cima. Já pediu para voltar e o `popstate` ainda não chegou: um
 * segundo toque não volta outra casa (sairia do app).
 */
export function useCamada<T>() {
  const [id] = useState(() => `camada-${++proximaCamada}`);
  const [aberta, setAberta] = useState<T | null>(null);
  const voltando = useRef(false);

  useEffect(() => {
    const aoVoltar = () => {
      if (camadasAbertas().includes(id)) return;
      voltando.current = false;
      setAberta(null);
    };
    window.addEventListener('popstate', aoVoltar);
    return () => window.removeEventListener('popstate', aoVoltar);
  }, [id]);

  // A tela saiu com a camada aberta (ex.: a pessoa trocou de aba): tira a casa dela do histórico, para o
  // próximo "voltar" não ficar sem efeito.
  useEffect(
    () => () => {
      const camadas = camadasAbertas();
      if (!voltando.current && camadas[camadas.length - 1] === id) window.history.back();
    },
    [id],
  );

  const abrir = useCallback(
    (valor: T) => {
      const camadas = camadasAbertas();
      if (!camadas.includes(id)) window.history.pushState({ camadas: [...camadas, id] }, '');
      setAberta(() => valor);
    },
    [id],
  );

  const fechar = useCallback(() => {
    if (voltando.current) return;
    const camadas = camadasAbertas();
    if (camadas[camadas.length - 1] === id) {
      voltando.current = true;
      window.history.back();
    } else setAberta(null);
  }, [id]);

  return { aberta, abrir, fechar };
}

const FOCAVEIS =
  'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary';

/**
 * A folha: véu, Esc fecha e o foco vai para o que tiver `data-foco` (o título) ou para o primeiro campo ou botão.
 * O Tab não sai dela, e ao fechar o foco volta ao botão que a abriu.
 */
export function Folha({
  rotulo,
  aoFechar,
  focar,
  children,
}: {
  rotulo: string;
  aoFechar: () => void;
  /** Muda quando o conteúdo troca (ex.: o passo da folha), para o foco ir de novo ao primeiro campo. */
  focar?: unknown;
  children: ReactNode;
}) {
  const folha = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') aoFechar();
      if (e.key === 'Tab') prenderOTab(e, folha.current);
    };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [aoFechar]);
  // Antes do foco entrar na folha: quem estava com ele é quem a abriu.
  useEffect(() => {
    const quemAbriu = document.activeElement;
    return () => {
      if (quemAbriu instanceof HTMLElement && quemAbriu.isConnected) quemAbriu.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    const alvo =
      folha.current?.querySelector<HTMLElement>('[data-foco]') ??
      folha.current?.querySelector<HTMLElement>('input, select, button.linha-m, button.chip, .btn');
    alvo?.focus();
  }, [focar]);

  return (
    <>
      <div className="veu" onClick={aoFechar} aria-hidden="true" />
      <div className="folha" role="dialog" aria-modal="true" aria-label={rotulo} ref={folha}>
        <div className="alca" aria-hidden="true" />
        {children}
      </div>
    </>
  );
}

/** Na última parada, o Tab volta para a primeira; na primeira, o Shift+Tab vai para a última. */
function prenderOTab(e: KeyboardEvent, folha: HTMLElement | null) {
  const paradas = Array.from(folha?.querySelectorAll<HTMLElement>(FOCAVEIS) ?? []);
  const [primeira] = paradas;
  const ultima = paradas[paradas.length - 1];
  if (!folha || !primeira || !ultima) return;
  const aqui = document.activeElement;
  const fora = !folha.contains(aqui);
  // O título com foco (tabindex -1) não é parada: dali, o Shift+Tab também sairia da folha.
  const noComeco = aqui === primeira || !paradas.includes(aqui as HTMLElement);
  if (e.shiftKey ? fora || noComeco : fora || aqui === ultima) {
    e.preventDefault();
    (e.shiftKey ? ultima : primeira).focus();
  }
}
