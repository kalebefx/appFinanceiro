// Em Mais, a revisão do dia (RF27, RF46): o horário em que ela avisa no celular e "Ligar as notificações".
// O horário vai pelo PATCH /configuracao (com Desfazer); a assinatura do push vai pelo PUT /sessao/push.
import { useEffect, useState } from 'react';
import { mensagemDe } from '../consultas';
import { useAvisar } from '../componentes/Aviso';
import { ICONE, Icone } from '../componentes/Icone';
import { useComando, type RespostaDeMudanca } from '../comando';
import { useConfiguracao } from '../leituras';
import { ligarNotificacoes, situacaoDoPush, type SituacaoDoPush } from '../push';

export function AjustesDaRevisao() {
  return (
    <>
      <h2>Revisão do dia</h2>
      <div className="card menu ajustes">
        <Horario />
        <Notificacoes />
      </div>
    </>
  );
}

function Horario() {
  const configuracao = useConfiguracao();
  const comando = useComando(['configuracao']);
  const avisar = useAvisar();
  const [editado, setEditado] = useState<string | null>(null);
  const atual = configuracao.data?.horario_notificacao;
  const valor = editado ?? atual ?? '';

  async function salvar() {
    if (!valor || valor === atual) return;
    const r = await comando.executar<RespostaDeMudanca>('PATCH', '/api/v1/configuracao', {
      horario_notificacao: valor,
    });
    if (r) {
      setEditado(null);
      avisar({ texto: `A revisão avisa às ${valor}`, operacaoId: r.operacao_id });
    }
  }

  return (
    <div className="linha-m ajuste">
      <span className="ico">
        <Icone d={ICONE.relogio} tamanho={18} />
      </span>
      {configuracao.isError && !configuracao.data ? (
        <>
          <span className="t">Horário</span>
          <span className="erro">{mensagemDe(configuracao.error)}</span>
        </>
      ) : (
        <>
          <label className="t" htmlFor="horario-revisao">
            Horário
          </label>
          <>
            <input
              id="horario-revisao"
              type="time"
              value={valor}
              disabled={!configuracao.data}
              onChange={(e) => setEditado(e.target.value)}
            />
            {editado !== null && editado !== atual && (
              <button
                type="button"
                className="btn link"
                disabled={comando.executando || !comando.conectado}
                onClick={() => void salvar()}
              >
                Salvar
              </button>
            )}
          </>
        </>
      )}
      {comando.erro && (
        <p className="erro" role="alert">
          {comando.erro.mensagem}
        </p>
      )}
    </div>
  );
}

const TEXTO_DA_SITUACAO: Record<SituacaoDoPush, string> = {
  ligado: 'Ligadas neste celular',
  desligado: 'Desligadas',
  bloqueado: 'Bloqueadas. Dá para liberar nas configurações do navegador.',
  sem_suporte: 'Este navegador não recebe notificações. No iPhone, instale o app na tela de início antes.',
};

function Notificacoes() {
  const [situacao, setSituacao] = useState(situacaoDoPush);
  const [ligando, setLigando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const avisar = useAvisar();

  // A pessoa pode liberar ou bloquear nas configurações do navegador e voltar: relê ao voltar para o app.
  useEffect(() => {
    const reler = () => {
      if (document.visibilityState === 'visible') setSituacao(situacaoDoPush());
    };
    document.addEventListener('visibilitychange', reler);
    return () => document.removeEventListener('visibilitychange', reler);
  }, []);

  async function ligar() {
    setLigando(true);
    setErro(null);
    try {
      await ligarNotificacoes();
      avisar({ texto: 'Notificações ligadas', operacaoId: null });
    } catch (e) {
      setErro(mensagemDe(e));
    } finally {
      setSituacao(situacaoDoPush());
      setLigando(false);
    }
  }

  const podeLigar = situacao === 'desligado' || situacao === 'ligado';
  return (
    <div className="linha-m ajuste">
      <span className="ico">
        <Icone d={ICONE.sino} tamanho={18} />
      </span>
      <span className="t">
        Notificações
        <small>{TEXTO_DA_SITUACAO[situacao]}</small>
      </span>
      {podeLigar && (
        <button type="button" className="btn link" disabled={ligando} onClick={() => void ligar()}>
          {ligando ? 'Ligando…' : situacao === 'ligado' ? 'Ligar de novo' : 'Ligar as notificações'}
        </button>
      )}
      {erro && (
        <p className="erro" role="alert">
          {erro}
        </p>
      )}
    </div>
  );
}
