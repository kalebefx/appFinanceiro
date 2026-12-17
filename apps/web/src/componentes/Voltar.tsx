// O "‹ Mais" das telas de dentro de Mais (protótipo).
import { ICONE, Icone } from './Icone';

export function Voltar({ para, aoVoltar }: { para: string; aoVoltar: () => void }) {
  return (
    <button type="button" className="voltar" onClick={aoVoltar}>
      <Icone d={ICONE.volta} tamanho={20} />
      {para}
    </button>
  );
}
