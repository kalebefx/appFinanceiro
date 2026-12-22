// O que o chat fez, com Desfazer ali mesmo (RF12, RNF05, RN28) e, num lançamento, "Trocar categoria" (RF56).
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { pedir } from '../api';
import { MUDA_PELO_CHAT, useComando, type Leitura, type RespostaDeMudanca } from '../comando';
import { mensagemDe } from '../consultas';
import { useCategorias, type Lancamento } from '../leituras';
import { useAvisar } from './Aviso';
import { Folha, useCamada } from './Folha';
import { ICONE, Icone } from './Icone';

/** O Desfazer muda também o que o histórico do chat conta. */
const MUDA_O_HISTORICO: readonly Leitura[] = [...MUDA_PELO_CHAT, 'mensagens'];

export function Feito({
  operacaoId,
  descricao,
  lancamentoId,
  desfeita = false,
  aoDesfazer,
}: {
  operacaoId: number;
  descricao: string;
  lancamentoId?: number | undefined;
  /** Já foi desfeita antes (o histórico diz). */
  desfeita?: boolean | undefined;
  aoDesfazer?: () => void;
}) {
  const comando = useComando(MUDA_O_HISTORICO);
  const trocar = useCamada<number>();
  const [aqui, setDesfeito] = useState(false);
  const desfeito = aqui || desfeita;
  const desligado = comando.executando || !comando.conectado;

  async function desfazer() {
    const r = await comando.executar<RespostaDeMudanca>('POST', `/api/v1/operacoes/${operacaoId}/desfazer`);
    if (!r) return;
    setDesfeito(true);
    aoDesfazer?.();
  }

  return (
    <div className="rev-i">
      <span className="ok">
        <Icone d={ICONE.check} />
      </span>
      <div className="txt">
        <b className={desfeito ? 'desfeito' : undefined}>{descricao}</b>
        {desfeito ? (
          <small>Desfeito</small>
        ) : (
          <div className="acoes">
            <button
              type="button"
              className="link"
              disabled={desligado}
              aria-busy={comando.executando}
              aria-label={`Desfazer: ${descricao}`}
              onClick={() => void desfazer()}
            >
              Desfazer
            </button>
            {lancamentoId !== undefined && (
              <button
                type="button"
                className="link"
                disabled={desligado}
                aria-label={`Trocar categoria: ${descricao}`}
                onClick={() => trocar.abrir(lancamentoId)}
              >
                Trocar categoria
              </button>
            )}
          </div>
        )}
        {comando.erro && (
          <small className="erro" role="alert">
            {comando.erro.mensagem}
          </small>
        )}
      </div>
      {/* Fora da conversa: dentro dela, a folha rolaria e ficaria presa na mensagem. */}
      {trocar.aberta !== null &&
        createPortal(<TrocarCategoria id={trocar.aberta} aoFechar={trocar.fechar} />, document.body)}
    </div>
  );
}

function TrocarCategoria({ id, aoFechar }: { id: number; aoFechar: () => void }) {
  // O evento do chat só traz o id: a categoria de agora e o lado (gasto ou entrada) vêm do lançamento.
  const lancamento = useQuery({
    queryKey: ['lancamentos', 'um', id],
    queryFn: () => pedir<Lancamento>('GET', `/api/v1/lancamentos/${id}`),
  });
  const categorias = useCategorias();
  const comando = useComando(MUDA_PELO_CHAT);
  const avisar = useAvisar();
  const erro = lancamento.error ?? categorias.error;
  const l = lancamento.data;
  const doTipo = categorias.data?.filter((c) => c.tipo === (l?.sentido === 'entra' ? 'entrada' : 'gasto'));

  async function escolher(categoriaId: number, nome: string) {
    const r = await comando.executar<RespostaDeMudanca>('PATCH', `/api/v1/lancamentos/${id}`, {
      categoria_id: categoriaId,
    });
    if (!r) return;
    aoFechar();
    avisar({ texto: `Categoria: ${nome}`, operacaoId: r.operacao_id });
  }

  return (
    <Folha rotulo="Trocar categoria" aoFechar={aoFechar} focar={l !== undefined && doTipo !== undefined}>
      <div className="folha-cab">
        <h3>Em que categoria?</h3>
        <button type="button" className="link" onClick={aoFechar}>
          Fechar
        </button>
      </div>
      {l && doTipo ? (
        <>
          <p className="sub">{l.descricao}</p>
          <div className="chips">
            {doTipo.map((c) => (
              <button
                key={c.id}
                type="button"
                className="chip"
                aria-pressed={c.id === l.categoria_id}
                disabled={comando.executando || !comando.conectado}
                onClick={() => void escolher(c.id, c.nome)}
              >
                {c.nome}
              </button>
            ))}
          </div>
        </>
      ) : erro ? (
        <p className="erro" role="alert">
          {mensagemDe(erro)}
        </p>
      ) : (
        <div className="esq" style={{ height: 44 }} aria-busy="true">
          <span className="so-leitor">Carregando as categorias…</span>
        </div>
      )}
      {comando.erro && (
        <p className="erro" role="alert">
          {comando.erro.mensagem}
        </p>
      )}
    </Folha>
  );
}
