// O mês negativo mostra uma saída em um toque, com Desfazer (RF47): usar o Guardado ou mover um desejo para o primeiro
// mês em que ele cabe. Quem diz se cobre e onde cabe é o servidor. Sem vermelho: ele fica só no tracinho da fita.
import { formatarReais, hojeEmSaoPaulo, type DetalheMes } from '@appfinanceiro/core';
import { useComando, type RespostaDeMudanca } from '../comando';
import { useAvisar } from '../componentes/Aviso';
import { useMudarDesejos } from '../desejos-e-dividas';
import { mesNaFrase } from '../formatar';
import { useDesejos, useGuardado, useOndeCabe, type DesejoDaLista } from '../leituras';

export function SaidasDoMes({ detalhe }: { detalhe: DetalheMes }) {
  const { mes, livre_centavos } = detalhe;
  const falta = -livre_centavos;
  const guardado = useGuardado();
  const desejos = useDesejos();
  const comando = useComando(['guardado', 'mes']);
  const avisar = useAvisar();
  const hoje = hojeEmSaoPaulo(new Date());
  const cobre = (guardado.data?.valor_centavos ?? 0) >= falta;
  // Os desejos que pesam neste mês e fazem parte do aperto dele.
  const daqui = (desejos.data ?? []).filter(
    (d) =>
      d.situacao === 'planejado' &&
      d.cabe?.mes_que_aperta === mes &&
      (d.cabe.resposta === 'nao_cabe' || d.cabe.resposta === 'cabe_com_guardado'),
  );
  if (!cobre && daqui.length === 0) return null;

  async function usar() {
    const r = await comando.executar<RespostaDeMudanca>('POST', '/api/v1/reservas', {
      mes,
      valor_centavos: falta,
    });
    if (!r) return;
    avisar({
      texto: `${formatarReais(falta)} do Guardado em ${mesNaFrase(mes, hoje)}`,
      operacaoId: r.operacao_id,
    });
  }

  return (
    <div className="respostas" role="group" aria-label="O que dá para fazer">
      {cobre && (
        <button
          type="button"
          className="resp pri"
          disabled={comando.executando || !comando.conectado}
          aria-busy={comando.executando}
          onClick={() => void usar()}
        >
          Usar {formatarReais(falta)} do Guardado
        </button>
      )}
      {daqui.map((d) => (
        <MoverDesejo key={d.id} desejo={d} />
      ))}
      {comando.erro && (
        <p className="erro" role="alert">
          {comando.erro.mensagem}
        </p>
      )}
    </div>
  );
}

function MoverDesejo({ desejo }: { desejo: DesejoDaLista }) {
  const onde = useOndeCabe(desejo.id);
  const desejos = useMudarDesejos();
  const avisar = useAvisar();
  const hoje = hojeEmSaoPaulo(new Date());
  const destino = onde.data?.find((m) => m.resposta === 'cabe' || m.resposta === 'apertado')?.mes;
  if (destino === undefined) return null;

  async function mover(para: string) {
    const r = await desejos.mudarDeMes(desejo.id, para);
    if (!r) return;
    avisar({
      texto: `${desejo.descricao} foi para ${mesNaFrase(para, hoje)}`,
      operacaoId: r.operacao_id,
    });
  }

  return (
    <>
      <button
        type="button"
        className="resp"
        disabled={desejos.executando || !desejos.conectado}
        aria-busy={desejos.executando}
        onClick={() => void mover(destino)}
      >
        Mover {desejo.descricao} para {mesNaFrase(destino, hoje)}
      </button>
      {desejos.erro && (
        <p className="erro" role="alert">
          {desejos.erro.mensagem}
        </p>
      )}
    </>
  );
}
