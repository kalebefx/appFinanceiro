import { mensagemDe } from '../consultas';

/** A leitura que falhou e não deixou nada para mostrar: a mensagem e o "Tentar de novo". */
export function ErroDaLeitura({ erro, aoTentar }: { erro: unknown; aoTentar: () => void }) {
  return (
    <div className="card estado" role="alert">
      <p>{mensagemDe(erro)}</p>
      <button type="button" className="btn sec" onClick={aoTentar}>
        Tentar de novo
      </button>
    </div>
  );
}
