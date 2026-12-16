// Banco, em Mais (RF44, RF45, RF59, RF65; docs/api.md, bloco 6): cada conexão com a última atualização, o
// status e a autorização; ligar pelo id do item copiado do Meu Pluggy, desligar e renovar. Sem as chaves da
// Pluggy no servidor, a tela diz isso, e lançar à mão continua funcionando (RNF08).
// "Atualizar agora" roda a busca de todos os bancos de uma vez (RF44); a busca roda no servidor, e o estado
// diz quando ela termina.
import { formatarReais, hojeEmSaoPaulo } from '@appfinanceiro/core';
import { useQuery } from '@tanstack/react-query';
import { ErroDaApi, pedir } from '../api';
import { useComando, type Leitura, type RespostaDeMudanca } from '../comando';
import { useAvisar } from '../componentes/Aviso';
import { Folha, useCamada } from '../componentes/Folha';
import { Campo, Formulario, texto } from '../componentes/Formulario';
import { ICONE, Icone } from '../componentes/Icone';
import { SemConexao } from '../componentes/SemConexao';
import { Voltar } from '../componentes/Voltar';
import { mensagemDe } from '../consultas';
import { dataCurta, diaDoCarimbo, quando } from '../formatar';
import { useBanco, useEstado, type Conexao } from '../leituras';

const MUDA_BANCO: readonly Leitura[] = ['banco'];

/** O status que a Pluggy manda, dito para a pessoa. `aviso`: pede algo dela (selo âmbar). */
const STATUS: Record<string, { texto: string; aviso: boolean }> = {
  UPDATED: { texto: 'ligado', aviso: false },
  UPDATING: { texto: 'atualizando', aviso: false },
  OUTDATED: { texto: 'desatualizado', aviso: true },
  LOGIN_ERROR: { texto: 'precisa entrar de novo', aviso: true },
  WAITING_USER_INPUT: { texto: 'esperando você no banco', aviso: true },
};

export function Banco({ aoVoltar }: { aoVoltar: () => void }) {
  const banco = useBanco();
  const ligar = useCamada<true>();
  const naoConfigurado = banco.error instanceof ErroDaApi && banco.error.codigo === 'BANCO_FORA';

  return (
    <main className="app">
      <SemConexao />
      <Voltar para="Mais" aoVoltar={aoVoltar} />
      <div className="cab">
        <h1>Banco</h1>
        {banco.data && (
          <button type="button" className="btn-p" onClick={() => ligar.abrir(true)}>
            <Icone d={ICONE.mais1} />
            Ligar um banco
          </button>
        )}
      </div>

      {banco.data ? (
        banco.data.length === 0 ? (
          <div className="card estado">
            <p>Nenhum banco ligado. Com o banco ligado, os gastos chegam sozinhos uma vez por dia.</p>
            <button type="button" className="btn" onClick={() => ligar.abrir(true)}>
              Ligar um banco
            </button>
          </div>
        ) : (
          <>
            <AtualizarAgora />
            {banco.data.map((c) => (
              <CartaoDaConexao key={c.id} conexao={c} />
            ))}
          </>
        )
      ) : naoConfigurado ? (
        <div className="card estado">
          <p>{mensagemDe(banco.error)}</p>
          <p className="fraco">Lançar à mão continua funcionando.</p>
        </div>
      ) : banco.isError ? (
        <div className="card estado" role="alert">
          <p>{mensagemDe(banco.error)}</p>
          <button type="button" className="btn sec" onClick={() => void banco.refetch()}>
            Tentar de novo
          </button>
        </div>
      ) : (
        <div className="card" aria-busy="true">
          <span className="so-leitor">Carregando o banco…</span>
          <div className="esq" style={{ height: 90 }} />
        </div>
      )}

      {ligar.aberta && (
        <Folha rotulo="Ligar um banco" aoFechar={ligar.fechar}>
          <div className="folha-cab">
            <h3>Ligar um banco</h3>
            <button type="button" className="link" onClick={ligar.fechar}>
              Fechar
            </button>
          </div>
          <FormLigar aoFechar={ligar.fechar} />
        </Folha>
      )}
    </main>
  );
}

function CartaoDaConexao({ conexao: c }: { conexao: Conexao }) {
  const status = STATUS[c.status_pluggy] ?? { texto: c.status_pluggy.toLowerCase(), aviso: true };
  return (
    <section className="card conexao" aria-label={c.banco_nome}>
      <div className="conexao-cab">
        <span className="ico destaque">
          <Icone d={ICONE.banco} />
        </span>
        <div className="txt">
          <b>{c.banco_nome}</b>
          <p className="fraco">Ligado pelo Meu Pluggy</p>
        </div>
        <span className={status.aviso ? 'selo warn' : 'selo'}>{status.texto}</span>
      </div>
      <div className="conta">
        <span>Última atualização</span>
        <span>{c.ultima_atualizacao_pluggy_em ? quando(c.ultima_atualizacao_pluggy_em) : 'ainda não'}</span>
      </div>
      <div className="conta">
        <span>Trazendo desde</span>
        <span>{dataCurta(c.data_inicio)}</span>
      </div>
      {c.contas.map((conta) => (
        <div key={conta.id} className="conta">
          <span>{conta.nome}</span>
          <span>{conta.saldo_centavos === null ? '' : formatarReais(conta.saldo_centavos)}</span>
        </div>
      ))}
      {c.ultima_busca?.erro && <p className="erro">A última busca falhou: {c.ultima_busca.erro}</p>}
      {c.autorizacao_vence_em && (
        <p className="fraco autorizacao">
          A autorização vence dia {diaDoCarimbo(c.autorizacao_vence_em)}. Sem renovar, os gastos param de
          chegar, e lançar à mão continua funcionando.
        </p>
      )}
      <Renovar conexaoId={c.id} />
      <Desligar conexao={c} />
    </section>
  );
}

/** O endereço vem do servidor; o link abre o Meu Pluggy fora do app. */
function Renovar({ conexaoId }: { conexaoId: number }) {
  const endereco = useQuery({
    queryKey: ['banco', conexaoId, 'renovar'],
    queryFn: () => pedir<{ url: string }>('GET', `/api/v1/banco/conexoes/${conexaoId}/renovar`),
  });
  if (endereco.isError) return <p className="erro">{mensagemDe(endereco.error)}</p>;
  if (!endereco.data) return null;
  return (
    <a className="btn sec" href={endereco.data.url} target="_blank" rel="noopener noreferrer">
      Renovar a autorização
    </a>
  );
}

function Desligar({ conexao }: { conexao: Conexao }) {
  const comando = useComando(MUDA_BANCO);
  const avisar = useAvisar();
  async function desligar() {
    const r = await comando.executar<RespostaDeMudanca>('DELETE', `/api/v1/banco/conexoes/${conexao.id}`);
    if (r) avisar({ texto: `${conexao.banco_nome} desligado`, operacaoId: r.operacao_id });
  }
  return (
    <>
      <button
        type="button"
        className="btn link"
        disabled={comando.executando || !comando.conectado}
        aria-busy={comando.executando}
        onClick={() => void desligar()}
      >
        Desligar o banco
      </button>
      {comando.erro && (
        <p className="erro" role="alert">
          {comando.erro.mensagem}
        </p>
      )}
    </>
  );
}

function FormLigar({ aoFechar }: { aoFechar: () => void }) {
  const comando = useComando(MUDA_BANCO);
  const avisar = useAvisar();
  const hoje = hojeEmSaoPaulo(new Date());

  async function aoEnviar(form: HTMLFormElement) {
    const item = texto(form, 'item_id_pluggy').trim();
    if (!item) return comando.recusar({ item_id_pluggy: 'Cole o id do banco copiado do Meu Pluggy.' });
    const inicio = texto(form, 'data_inicio');
    const r = await comando.executar<RespostaDeMudanca<Conexao>>('POST', '/api/v1/banco/conexoes', {
      item_id_pluggy: item,
      ...(inicio ? { data_inicio: inicio } : {}),
    });
    if (!r) return;
    aoFechar();
    avisar({ texto: `${r.item?.banco_nome ?? 'Banco'} ligado`, operacaoId: r.operacao_id });
  }

  return (
    <Formulario comando={comando} botao="Ligar" aoEnviar={(f) => void aoEnviar(f)}>
      <p className="fraco">
        No Meu Pluggy, abra a conta ligada e copie o id dela. O app só lê: nunca move dinheiro.
      </p>
      <Campo rotulo="Id do banco no Meu Pluggy" nome="item_id_pluggy" comando={comando}>
        <input name="item_id_pluggy" autoComplete="off" spellCheck={false} />
      </Campo>
      <Campo rotulo="Trazer lançamentos desde" nome="data_inicio" comando={comando}>
        <input name="data_inicio" type="date" max={hoje} defaultValue={`${hoje.slice(0, 7)}-01`} />
      </Campo>
    </Formulario>
  );
}

/** "Atualizar agora": com uma busca já rodando, o servidor responde 409 com a mensagem pronta, que aparece aqui. */
function AtualizarAgora() {
  const comando = useComando(['estado']);
  const avisar = useAvisar();
  const estado = useEstado();
  const busca = estado.data?.ultima_busca;
  const rodando = busca?.resultado === 'rodando';

  async function atualizar() {
    const r = await comando.executar<{ execucao_id: number }>('POST', '/api/v1/banco/atualizar');
    if (r) avisar({ texto: 'Buscando no banco', operacaoId: null });
  }

  return (
    <div className="card atualizar">
      <div className="conta">
        <span>Última busca</span>
        <span>
          {rodando ? 'buscando agora' : busca ? quando(busca.fim_em ?? busca.inicio_em) : 'ainda não'}
        </span>
      </div>
      {busca?.resultado === 'falhou' && busca.erro && (
        <p className="erro">A última busca falhou: {busca.erro}</p>
      )}
      <button
        type="button"
        className="btn sec"
        disabled={rodando || comando.executando || !comando.conectado}
        aria-busy={rodando || comando.executando}
        onClick={() => void atualizar()}
      >
        <Icone d={ICONE.atualizar} />
        {rodando ? 'Buscando…' : 'Atualizar agora'}
      </button>
      {comando.erro && (
        <p className="erro" role="alert">
          {comando.erro.mensagem}
        </p>
      )}
    </div>
  );
}
