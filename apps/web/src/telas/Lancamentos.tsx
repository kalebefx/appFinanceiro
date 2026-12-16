// Lançamentos: a lista do mês, com o filtro "a conferir" (RF10, RF21, RN03). Tocar num lançamento abre
// "Trocar categoria", "Conferir" e "Excluir". Os valores vêm do servidor; aqui só se formata e filtra.
import { formatarReais, hojeEmSaoPaulo, mesDe, somarMeses, type Data } from '@appfinanceiro/core';
import { useEffect, useState } from 'react';
import { useComando, type RespostaDeMudanca } from '../comando';
import { useAvisar } from '../componentes/Aviso';
import { Folha, useCamada } from '../componentes/Folha';
import { ICONE, Icone } from '../componentes/Icone';
import { SemConexao } from '../componentes/SemConexao';
import { mensagemDe } from '../consultas';
import { diaEMes, mesPorExtenso } from '../formatar';
import {
  useCartoes,
  useCategorias,
  useLancamentos,
  type Cartao,
  type Categoria,
  type Lancamento,
} from '../leituras';

type Filtro = 'tudo' | 'sai' | 'entra' | 'a_conferir';

const FILTROS: [Filtro, string][] = [
  ['tudo', 'Tudo'],
  ['sai', 'Gastos'],
  ['entra', 'Entradas'],
  ['a_conferir', 'A conferir'],
];

const FORMA: Record<string, string> = {
  pix: 'Pix',
  debito: 'Débito',
  cartao: 'Cartão',
  dinheiro: 'Dinheiro',
  outro: 'Outro',
};

const ORIGEM: Record<Lancamento['origem'], string> = {
  banco: 'veio do banco',
  chat: 'pelo chat',
  tela: 'anotado à mão',
};

const aConferir = (l: Lancamento) => l.conferido === 0;

export function Lancamentos({ aoNovo }: { aoNovo: () => void }) {
  const hoje = hojeEmSaoPaulo(new Date());
  const [mes, setMes] = useState(mesDe(hoje));
  const [filtro, setFiltro] = useState<Filtro>('tudo');
  const lista = useLancamentos(mes);
  const categorias = useCategorias();
  const cartoes = useCartoes();
  const detalhe = useCamada<number>();

  const itens = lista.data?.itens ?? [];
  const quantosAConferir = itens.filter(aConferir).length;
  const visiveis = itens.filter((l) =>
    filtro === 'tudo' ? true : filtro === 'a_conferir' ? aConferir(l) : l.sentido === filtro,
  );
  const aberto = detalhe.aberta === null ? undefined : itens.find((l) => l.id === detalhe.aberta);
  // O lançamento saiu da lista com a folha aberta (Desfazer, outro aparelho): a folha fecha de verdade,
  // para a casa dela não ficar no histórico.
  const sumiu = detalhe.aberta !== null && lista.data !== undefined && aberto === undefined;
  const fecharDetalhe = detalhe.fechar;
  useEffect(() => {
    if (sumiu) fecharDetalhe();
  }, [sumiu, fecharDetalhe]);

  return (
    <main className="app">
      <SemConexao />
      <div className="cab">
        <div>
          <h1>Lançamentos</h1>
          <div className="mes-nav">
            <button type="button" aria-label="Mês anterior" onClick={() => setMes(somarMeses(mes, -1))}>
              <Icone d={ICONE.volta} />
            </button>
            <p className="sub" aria-live="polite">
              {mesPorExtenso(mes).replace(/^./, (c) => c.toUpperCase())}
            </p>
            <button type="button" aria-label="Próximo mês" onClick={() => setMes(somarMeses(mes, 1))}>
              <Icone d={ICONE.seta} />
            </button>
          </div>
        </div>
        <button type="button" className="btn-p" onClick={aoNovo}>
          <Icone d={ICONE.mais1} />
          Novo
        </button>
      </div>

      <div className="pills" aria-label="Filtro">
        {FILTROS.map(([f, rotulo]) => (
          <button key={f} type="button" aria-pressed={f === filtro} onClick={() => setFiltro(f)}>
            {f === 'a_conferir' && quantosAConferir > 0 ? `${rotulo} (${quantosAConferir})` : rotulo}
          </button>
        ))}
      </div>

      {lista.data ? (
        <>
          {lista.isError && (
            <p className="erro" role="alert">
              {mensagemDe(lista.error)}
            </p>
          )}
          <Lista
            itens={visiveis}
            hoje={hoje}
            categorias={categorias.data}
            cartoes={cartoes.data}
            vazio={
              filtro === 'a_conferir'
                ? 'Nada para conferir.'
                : itens.length === 0
                  ? `Nada lançado em ${mesPorExtenso(mes)}.`
                  : 'Nada neste filtro.'
            }
            aoTocar={detalhe.abrir}
          />
        </>
      ) : lista.isError ? (
        <div className="card estado" role="alert">
          <p>{mensagemDe(lista.error)}</p>
          <button type="button" className="btn sec" onClick={() => void lista.refetch()}>
            Tentar de novo
          </button>
        </div>
      ) : lista.fetchStatus === 'paused' ? (
        <div className="card estado">
          <p>Sem conexão, e este mês ainda não foi aberto neste aparelho.</p>
        </div>
      ) : (
        <div className="card lista" aria-busy="true">
          <span className="so-leitor">Carregando os lançamentos…</span>
          <div className="esq" style={{ height: 42, margin: '8px 0' }} />
          <div className="esq" style={{ height: 42, margin: '8px 0' }} />
        </div>
      )}

      {aberto && (
        <DetalheDoLancamento
          lancamento={aberto}
          categorias={categorias.data ?? []}
          cartoes={cartoes.data}
          aoFechar={detalhe.fechar}
        />
      )}
    </main>
  );
}

function Lista({
  itens,
  hoje,
  categorias,
  cartoes,
  vazio,
  aoTocar,
}: {
  itens: Lancamento[];
  hoje: Data;
  categorias: Categoria[] | undefined;
  cartoes: Cartao[] | undefined;
  vazio: string;
  aoTocar: (id: number) => void;
}) {
  if (itens.length === 0) return <p className="fraco vazio">{vazio}</p>;
  // O servidor manda do dia mais novo para o mais velho; aqui só se agrupa por dia.
  const dias: { data: Data; itens: Lancamento[] }[] = [];
  for (const l of itens) {
    const ultimo = dias[dias.length - 1];
    if (ultimo?.data === l.data) ultimo.itens.push(l);
    else dias.push({ data: l.data, itens: [l] });
  }
  return (
    <div className="card lista">
      {dias.map((dia) => (
        <section key={dia.data} aria-label={diaEMes(dia.data)}>
          <h3 className="grupo">{dia.data === hoje ? `Hoje, ${diaEMes(dia.data)}` : diaEMes(dia.data)}</h3>
          {dia.itens.map((l) => (
            <button key={l.id} type="button" className="item" onClick={() => aoTocar(l.id)}>
              <span className={l.sentido === 'entra' ? 'ico ent' : 'ico'}>
                <Icone
                  d={aConferir(l) ? ICONE.duvida : l.sentido === 'entra' ? ICONE.entra : ICONE.sacola}
                  tamanho={20}
                />
              </span>
              <span className="txt">
                <b>{l.descricao}</b>
                <small>{descrever(l, categorias, cartoes)}</small>
              </span>
              <span className="val">
                <b className={l.sentido === 'entra' ? 'pos' : undefined}>
                  {l.sentido === 'entra'
                    ? `+ ${formatarReais(l.valor_centavos)}`
                    : formatarReais(l.valor_centavos)}
                </b>
                {aConferir(l) ? (
                  <span className="selo warn">a conferir</span>
                ) : l.estado !== 'interpretado' ? (
                  <span className="selo neu">não conta</span>
                ) : null}
              </span>
            </button>
          ))}
        </section>
      ))}
    </div>
  );
}

/** "Alimentação · Cartão Nubank · veio do banco". */
function descrever(
  l: Lancamento,
  categorias: Categoria[] | undefined,
  cartoes: Cartao[] | undefined,
): string {
  const categoria = categorias?.find((c) => c.id === l.categoria_id)?.nome ?? 'Sem categoria';
  const cartao = cartoes?.find((c) => c.id === l.cartao_id)?.apelido;
  const forma = l.forma_pagamento
    ? cartao
      ? `Cartão ${cartao}`
      : (FORMA[l.forma_pagamento] ?? l.forma_pagamento)
    : null;
  return [categoria, forma, ORIGEM[l.origem]].filter(Boolean).join(' · ');
}

// ---------- a folha do lançamento ----------

function DetalheDoLancamento({
  lancamento: l,
  categorias,
  cartoes,
  aoFechar,
}: {
  lancamento: Lancamento;
  categorias: Categoria[];
  cartoes: Cartao[] | undefined;
  aoFechar: () => void;
}) {
  const avisar = useAvisar();
  const comando = useComando(['mes', 'lancamentos']);
  const [trocando, setTrocando] = useState(false);
  const doTipo = categorias.filter((c) => c.tipo === (l.sentido === 'sai' ? 'gasto' : 'entrada'));
  const categoria = categorias.find((c) => c.id === l.categoria_id);
  const foraDaConta = l.estado !== 'interpretado';
  const desligado = comando.executando || !comando.conectado;

  async function executar(
    metodo: 'PATCH' | 'POST' | 'DELETE',
    caminho: string,
    corpo: unknown,
    texto: string,
  ) {
    const r = await comando.executar<RespostaDeMudanca>(metodo, caminho, corpo);
    if (!r) return;
    aoFechar();
    avisar({ texto, operacaoId: r.operacao_id });
  }

  const base = `/api/v1/lancamentos/${l.id}`;

  return (
    <Folha rotulo={l.descricao} aoFechar={aoFechar} focar={trocando}>
      <div className="folha-cab">
        <h3>{trocando ? 'Em que categoria?' : l.descricao}</h3>
        <button type="button" className="link" onClick={aoFechar}>
          Fechar
        </button>
      </div>
      <p className="sub">
        {formatarReais(l.valor_centavos)} · {diaEMes(l.data)} · {descrever(l, categorias, cartoes)}
      </p>

      {trocando && doTipo.length === 0 ? (
        <p className="erro">Nenhuma categoria de {l.sentido === 'sai' ? 'gasto' : 'entrada'} cadastrada.</p>
      ) : trocando ? (
        <div className="chips">
          {doTipo.map((c) => (
            <button
              key={c.id}
              type="button"
              className="chip"
              aria-pressed={c.id === l.categoria_id}
              disabled={desligado}
              onClick={() => void executar('PATCH', base, { categoria_id: c.id }, `Categoria: ${c.nome}`)}
            >
              {c.nome}
            </button>
          ))}
        </div>
      ) : (
        <>
          {foraDaConta && <p className="fraco">Este lançamento está fora da conta: não mexe na sobra.</p>}
          <button type="button" className="btn sec" onClick={() => setTrocando(true)}>
            {categoria ? `Trocar categoria (${categoria.nome})` : 'Escolher categoria'}
          </button>
          {l.conferido === 0 && (
            <button
              type="button"
              className="btn"
              disabled={desligado}
              aria-busy={comando.executando}
              onClick={() => void executar('POST', `${base}/conferir`, undefined, 'Conferido')}
            >
              Conferir
            </button>
          )}
          {!foraDaConta && (
            <button
              type="button"
              className="btn link"
              disabled={desligado}
              onClick={() =>
                void executar(
                  'DELETE',
                  base,
                  undefined,
                  l.origem === 'banco' ? 'Tirado da conta' : 'Lançamento excluído',
                )
              }
            >
              Excluir
            </button>
          )}
        </>
      )}
      {comando.erro && (
        <p className="erro" role="alert">
          {comando.erro.mensagem}
        </p>
      )}
      {!comando.conectado && <p className="fraco">Sem conexão. Dá para mudar quando a internet voltar.</p>}
    </Folha>
  );
}
