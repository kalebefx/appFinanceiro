// O "‹ Voltar" das telas de dentro de Ajustes.
import { ICONE, Icone } from './Icone';

export function Voltar({ aoVoltar }: { aoVoltar: () => void }) {
  return (
    <button type="button" className="voltar" onClick={aoVoltar}>
      <Icone d={ICONE.volta} tamanho={20} />
      Voltar
    </button>
  );
}
