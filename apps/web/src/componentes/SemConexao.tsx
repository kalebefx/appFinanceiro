import { useSyncExternalStore } from 'react';

function assinar(aviso: () => void): () => void {
  window.addEventListener('online', aviso);
  window.addEventListener('offline', aviso);
  return () => {
    window.removeEventListener('online', aviso);
    window.removeEventListener('offline', aviso);
  };
}

/** `true` quando o aparelho tem internet. Sem internet, a tela mostra o guardado e não deixa salvar. */
export function useConectado(): boolean {
  return useSyncExternalStore(assinar, () => navigator.onLine);
}

/** O aviso de sem conexão (RNF01). Some sozinho quando a internet volta. */
export function SemConexao({ texto = 'Sem conexão. Mostrando os últimos dados.' }: { texto?: string }) {
  const conectado = useConectado();
  if (conectado) return null;
  return (
    <p className="sem-conexao" role="status">
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M2 8.8a15 15 0 0 1 4.2-2.7M10.7 5.1A15 15 0 0 1 22 8.8M5 12.9a10 10 0 0 1 5.2-2.4M16.9 11.2a10 10 0 0 1 2.1 1.7M8.5 16.4a5 5 0 0 1 7 0M12 20h.01M2 2l20 20" />
      </svg>
      {texto}
    </p>
  );
}
