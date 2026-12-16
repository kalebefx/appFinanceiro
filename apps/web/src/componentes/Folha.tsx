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

/** A folha: véu, Esc fecha e o foco vai para o primeiro campo ou botão. */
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
    const aoTeclar = (e: KeyboardEvent) => e.key === 'Escape' && aoFechar();
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [aoFechar]);
  useEffect(() => {
    folha.current?.querySelector<HTMLElement>('input, select, button.linha-m, button.chip, .btn')?.focus();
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
