// A revisão do dia na aba Chat (RF27, RF28; docs/agente.md, item 7): o que a busca e a IA fizeram, cada um
// com Desfazer; cada pergunta com os botões; "Está tudo certo"; "IA pausada" sem tom de erro. O chat entra
// em volta dela na S03. Os textos e valores vêm prontos do servidor.
import { formatarReais, hojeEmSaoPaulo, mesDe, type DetalheMes } from '@appfinanceiro/core';
import { useQuery } from '@tanstack/react-query';
import { pedir } from '../api';
import { useComando, type Leitura, type RespostaDeMudanca } from '../comando';
import { useAvisar } from '../componentes/Aviso';
import { Avisos } from '../componentes/Avisos';
import { ICONE, Icone } from '../componentes/Icone';
import { SemConexao } from '../componentes/SemConexao';
import { mensagemDe } from '../consultas';
import { diaEMes, nomeDoMes, reaisSemSinal } from '../formatar';
import { useRevisao, type PerguntaDaRevisao, type Revisao as DadosDaRevisao } from '../leituras';

// Responder, desfazer ou dar tudo por certo muda a revisão, o mês e a lista.
const MUDA_REVISAO: readonly Leitura[] = ['revisao', 'mes', 'lancamentos', 'estado'];

export function Revisao({ aoVerOAno }: { aoVerOAno: () => void }) {
  const hoje = hojeEmSaoPaulo(new Date());
  const revisao = useRevisao(hoje);

  return (
    <main className="app">
      <SemConexao />
      <Avisos />
      <SobraDoMes aoVerOAno={aoVerOAno} />
      <p className="dia">Hoje, {diaEMes(hoje)}</p>
      {revisao.data ? (
        <>
          {revisao.isError && (
            <p className="erro" role="alert">
              {mensagemDe(revisao.error)}
            </p>
          )}
          <Conteudo revisao={revisao.data} hoje={hoje} />
        </>
      ) : revisao.isError ? (
        <div className="card estado" role="alert">
          <p>{mensagemDe(revisao.error)}</p>
          <button type="button" className="btn sec" onClick={() => void revisao.refetch()}>
            Tentar de novo
          </button>
        </div>
      ) : revisao.fetchStatus === 'paused' ? (
        <div className="card estado">
          <p>Sem conexão, e a revisão de hoje ainda não foi aberta neste aparelho.</p>
        </div>
      ) : (
        <div className="msg-ia" aria-busy="true">
          <span className="so-leitor">Carregando a revisão…</span>
          <div className="esq" style={{ height: 56 }} />
        </div>
      )}
    </main>
  );
}

/** "Dezembro: sobram R$ 420 · ver o ano ›", como no topo do chat do protótipo. */
function SobraDoMes({ aoVerOAno }: { aoVerOAno: () => void }) {
  const mes = mesDe(hojeEmSaoPaulo(new Date()));
  const detalhe = useQuery({
    queryKey: ['mes', mes],
    queryFn: () => pedir<DetalheMes>('GET', `/api/v1/meses/${mes}`),
  });
  const livre = detalhe.data?.livre_centavos;
  return (
    <button type="button" className="sobra-linha" onClick={aoVerOAno}>
      <span>
        {nomeDoMes(mes)}
        {livre === undefined ? '' : livre < 0 ? ': faltam ' : ': sobram '}
        {livre !== undefined && <b>{livre < 0 ? reaisSemSinal(livre) : formatarReais(livre)}</b>}
      </span>
      <span className="ver">ver o ano ›</span>
    </button>
  );
}

function Conteudo({ revisao, hoje }: { revisao: DadosDaRevisao; hoje: string }) {
  const nadaNovo = revisao.feito.length === 0 && revisao.perguntas.length === 0;
  return (
    <div className="msg-ia">
      {revisao.ia_pausada && <p className="fraco pausada">IA pausada. O que ela não sabe fica para você.</p>}
      {nadaNovo ? (
        <p>{revisao.a_conferir > 0 ? 'Nada novo hoje.' : 'Nada para conferir hoje.'}</p>
      ) : (
        <>
          <p>
            <b>Resumo de hoje</b>
          </p>
          <div className="rev">
            {revisao.feito.map((f) => (
              <Feito key={f.operacao_id} operacaoId={f.operacao_id} descricao={f.descricao} />
            ))}
            {revisao.perguntas.map((p) => (
              <Pergunta key={p.id} pergunta={p} />
            ))}
          </div>
        </>
      )}
      {/* Decisão de 16/12/2026: aparece sempre que houver lançamento do banco ainda não conferido. */}
      {revisao.a_conferir > 0 && <TudoCerto hoje={hoje} />}
    </div>
  );
}

function Feito({ operacaoId, descricao }: { operacaoId: number; descricao: string }) {
  const comando = useComando(MUDA_REVISAO);
  const avisar = useAvisar();
  async function desfazer() {
    const r = await comando.executar<RespostaDeMudanca>('POST', `/api/v1/operacoes/${operacaoId}/desfazer`);
    if (r) avisar({ texto: 'Desfeito', operacaoId: null });
  }
  return (
    <div className="rev-i">
      <span className="ok">
        <Icone d={ICONE.check} />
      </span>
      <div className="txt">
        <b>{descricao}</b>
        {comando.erro && (
          <small className="erro" role="alert">
            {comando.erro.mensagem}
          </small>
        )}
      </div>
      <button
        type="button"
        className="link"
        disabled={comando.executando || !comando.conectado}
        aria-busy={comando.executando}
        aria-label={`Desfazer: ${descricao}`}
        onClick={() => void desfazer()}
      >
        Desfazer
      </button>
    </div>
  );
}

function Pergunta({ pergunta }: { pergunta: PerguntaDaRevisao }) {
  const comando = useComando(MUDA_REVISAO);
  const avisar = useAvisar();
  async function responder(resposta: string) {
    const r = await comando.executar<RespostaDeMudanca>(
      'POST',
      `/api/v1/perguntas/${pergunta.id}/responder`,
      { resposta },
    );
    if (r) avisar({ texto: `Anotado: ${resposta}`, operacaoId: r.operacao_id });
  }
  return (
    <div className="rev-i duv">
      <span className="ok">
        <Icone d={ICONE.duvida} />
      </span>
      <div className="txt">
        <b>{pergunta.texto}</b>
        <div className="respostas" role="group" aria-label={pergunta.texto}>
          {pergunta.opcoes.map((o) => (
            <button
              key={o}
              type="button"
              className="resp"
              disabled={comando.executando || !comando.conectado}
              onClick={() => void responder(o)}
            >
              {o}
            </button>
          ))}
        </div>
        {comando.erro && (
          <small className="erro" role="alert">
            {comando.erro.mensagem}
          </small>
        )}
      </div>
    </div>
  );
}

function TudoCerto({ hoje }: { hoje: string }) {
  const comando = useComando(MUDA_REVISAO);
  const avisar = useAvisar();
  async function confirmar() {
    const r = await comando.executar<RespostaDeMudanca<{ conferidos: number }>>(
      'POST',
      '/api/v1/revisao/tudo-certo',
      { dia: hoje },
    );
    if (!r) return;
    const n = r.item?.conferidos;
    avisar({
      texto:
        n === undefined ? 'Tudo certo' : n === 1 ? '1 lançamento conferido' : `${n} lançamentos conferidos`,
      operacaoId: r.operacao_id,
    });
  }
  return (
    <>
      <button
        type="button"
        className="resp pri tudo-certo"
        disabled={comando.executando || !comando.conectado}
        aria-busy={comando.executando}
        onClick={() => void confirmar()}
      >
        Está tudo certo
      </button>
      {comando.erro && (
        <p className="erro" role="alert">
          {comando.erro.mensagem}
        </p>
      )}
    </>
  );
}
