// O mês negativo mostra uma saída em um toque, com Desfazer (RF47): usar o Guardado ou mover um desejo para o primeiro
// mês em que ele cabe. O botão do Guardado só cobre a falta do próprio mês: a que vem de antes se cobre lá, senão o
// mesmo dinheiro ficaria preso duas vezes quando aquele mês fechasse (RN14, RN18). Quem diz se cobre e onde cabe é o servidor. Sem vermelho: ele fica só no tracinho da fita.
import { formatarReais, hojeEmSaoPaulo, somarMeses, type DetalheMes } from '@appfinanceiro/core';
import { useComando, type RespostaDeMudanca } from '../comando';
import { useAvisar } from '../componentes/Aviso';
import { useMudarDesejos } from '../desejos-e-dividas';
import { mesNaFrase } from '../formatar';
import { useDesejos, useGuardado, useOndeCabe, type DesejoDaLista } from '../leituras';

export function SaidasDoMes({ detalhe }: { detalhe: DetalheMes }) {
  const { mes, livre_centavos, buraco_anterior_centavos: buraco } = detalhe;
  const falta = -livre_centavos;
  const guardado = useGuardado();
  const desejos = useDesejos();
  const comando = useComando(['guardado', 'mes']);
  const avisar = useAvisar();
  const hoje = hojeEmSaoPaulo(new Date());
  const guardadoHoje = guardado.data?.valor_centavos ?? 0;
  const cobre = buraco === 0 && guardadoHoje >= falta;
  const cobreAntes = buraco < 0 && guardadoHoje >= -buraco;
  const anterior = mesNaFrase(somarMeses(mes, -1), hoje);
  // Os desejos que pesam neste mês e fazem parte do aperto dele.
  const daqui = (desejos.data ?? []).filter(
    (d) =>
      d.situacao === 'planejado' &&
      d.cabe?.mes_que_aperta === mes &&
      (d.cabe.resposta === 'nao_cabe' || d.cabe.resposta === 'cabe_com_guardado'),
  );
  if (!cobre && !cobreAntes && daqui.length === 0) return null;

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
      {cobreAntes && (
        <p className="fraco">
          Este mês já começa com a falta de {anterior}. Para usar o Guardado, cubra {anterior} primeiro.
        </p>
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
