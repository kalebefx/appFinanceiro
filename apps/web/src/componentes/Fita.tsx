// A fita da sobra (a assinatura do protótipo): o que fica reservado, os desejos e o livre do mês.
// As larguras saem dos valores do servidor pelo flex-grow; a tela não soma nada.
import { formatarReais, type ResumoMes } from '@appfinanceiro/core';
import { reaisSemSinal } from '../formatar';

export function Fita({ resumo }: { resumo: ResumoMes }) {
  const livre = resumo.livre_centavos;
  const falta = livre < 0;
  const reservas = [
    resumo.fixas_centavos,
    resumo.parcelas_centavos,
    resumo.futuras_centavos,
    resumo.dia_a_dia_centavos,
    Math.abs(resumo.buraco_anterior_centavos),
  ].filter((v) => v > 0);
  const rotuloLivre = falta ? `Falta ${reaisSemSinal(livre)}` : `Livre ${formatarReais(livre)}`;

  return (
    <div>
      <div className="fita" role="img" aria-label={`Fita da sobra: ${rotuloLivre}`}>
        {reservas.map((v, i) => (
          <i key={i} className="res" style={{ flexGrow: v }} />
        ))}
        {resumo.desejos_centavos > 0 && <i className="des" style={{ flexGrow: resumo.desejos_centavos }} />}
        {livre > 0 && <i className="liv" style={{ flexGrow: livre }} />}
        {falta && (
          // O tracinho vermelho marca onde acabam as entradas e o que veio do Guardado; o que passa dele é o que falta.
          <span className="regua" aria-hidden="true">
            <span style={{ flexGrow: resumo.entradas_certas_centavos }} />
            {resumo.guardado_centavos > 0 && <span style={{ flexGrow: resumo.guardado_centavos }} />}
            <b className="teto" />
            <span style={{ flexGrow: -livre }} />
          </span>
        )}
      </div>
      <div className="leg">
        <span>
          <i className="res" />
          Contas e dia a dia
        </span>
        {resumo.desejos_centavos > 0 && (
          <span>
            <i className="des" />
            Desejos {formatarReais(resumo.desejos_centavos)}
          </span>
        )}
        <span>
          <i className={falta ? 'teto' : 'liv'} />
          {rotuloLivre}
        </span>
      </div>
    </div>
  );
}
