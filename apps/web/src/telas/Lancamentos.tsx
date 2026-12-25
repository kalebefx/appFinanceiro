// Lançamentos: a lista do mês, com o filtro "a conferir" (RF10, RF21, RN03). Tocar num lançamento abre
// "Trocar categoria", "Editar" (RF10, RF11), "É parcela de uma dívida" (RF20), "Conferir" e "Excluir". Os valores vêm do servidor; aqui
// só se formata e filtra.
import {
  formatarReais,
  hojeEmSaoPaulo,
  mesDe,
  somarMeses,
  type Data,
  type Parcela,
} from '@appfinanceiro/core';
import { useEffect, useState } from 'react';
import { useComando, type RespostaDeMudanca } from '../comando';
import { useAvisar } from '../componentes/Aviso';
import { Folha, useCamada } from '../componentes/Folha';
import { Campo, Formulario, lerValor, texto as lerTexto } from '../componentes/Formulario';
import { ICONE, Icone } from '../componentes/Icone';
import { ComRascunho, useRascunho } from '../componentes/Rascunho';
import { SemConexao } from '../componentes/SemConexao';
import { Voltar } from '../componentes/Voltar';
import { mensagemDe } from '../consultas';
import { useBaixaDeParcela, type FormaPagamento, type TipoDeParcela } from '../desejos-e-dividas';
import { diaEMes, mesPorExtenso } from '../formatar';
import {
  useCartoes,
  useCategorias,
  useComprasParceladas,
  useContasFuturas,
  useDividas,
  useLancamentos,
  useValoresAReceber,
  type Cartao,
  type Categoria,
  type Lancamento,
} from '../leituras';
import { faltaReceber } from './AReceber';
import { emAberto } from './Dividas';
import { noCampo, soOQueMudou } from './edicao';
import { LigarAFutura } from './ContaFutura';
import { CampoForma } from './Pagamento';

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
                  <span className="selo voce">a conferir</span>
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
  // Excluir o gasto que pagou uma dívida ou conta futura reabre ela; o do desejo comprado devolve o desejo (relido com
  // o mês).
  const comando = useComando([
    'mes',
    'lancamentos',
    'dividas',
    'contas-futuras',
    'compras-parceladas',
    'valores-a-receber',
  ]);
  const [passo, setPasso] = useState<'ver' | 'categoria' | TipoDeParcela | 'futura' | 'editar'>('ver');
  const trocando = passo === 'categoria';
  const dividas = useDividas();
  const comParcela = planos(dividas.data, emAberto);
  const carnes = planos(
    useComprasParceladas().data?.filter((c) => c.cartao_id === null),
    (c) => c.parcelas.filter((p) => !p.paga),
  );
  const aReceber = planos(useValoresAReceber().data, faltaReceber);
  const doTipo = categorias.filter((c) => c.tipo === (l.sentido === 'sai' ? 'gasto' : 'entrada'));
  const categoria = categorias.find((c) => c.id === l.categoria_id);
  const foraDaConta = l.estado !== 'interpretado';
  // Sem ligar, o Pix que paga a dívida conta no dia a dia, e a parcela prevista também. Se as dívidas não chegaram,
  // o botão aparece e o passo mostra o erro.
  const gastoSolto = l.sentido === 'sai' && !foraDaConta && l.ligacao_definida_por === null;
  const futuras = (useContasFuturas().data ?? []).filter((c) => !c.paga);
  const entrouSolto =
    l.sentido === 'entra' && !foraDaConta && l.ligacao_definida_por === null && l.cartao_id === null;
  const podeSerDivida = gastoSolto && (comParcela.length > 0 || (dividas.isError && !dividas.data));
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
    <Folha rotulo={l.descricao} aoFechar={aoFechar} focar={passo}>
      {passo !== 'ver' && <Voltar aoVoltar={() => setPasso('ver')} />}
      <div className="folha-cab">
        <h3>
          {trocando
            ? 'Em que categoria?'
            : passo === 'divida'
              ? 'É parcela de qual dívida?'
              : passo === 'compra_parcelada'
                ? 'É parcela de qual carnê?'
                : passo === 'valor_a_receber'
                  ? 'Quem pagou?'
                  : passo === 'futura'
                    ? 'Qual conta futura?'
                    : passo === 'editar'
                      ? `Editar ${l.descricao}`
                      : l.descricao}
        </h3>
        <button type="button" className="link" onClick={aoFechar}>
          Fechar
        </button>
      </div>
      <p className="sub">
        {formatarReais(l.valor_centavos)} · {diaEMes(l.data)} · {descrever(l, categorias, cartoes)}
      </p>

      {passo === 'editar' ? (
        <ComRascunho nome="lancamento" registro={l}>
          <FormLancamento lancamento={l} cartoes={cartoes} aoFechar={aoFechar} />
        </ComRascunho>
      ) : passo === 'divida' ? (
        <LigarAParcela
          tipo="divida"
          lancamentoId={l.id}
          planos={comParcela}
          erro={dividas.data ? null : dividas.error}
          aoFechar={aoFechar}
        />
      ) : passo === 'compra_parcelada' || passo === 'valor_a_receber' ? (
        <LigarAParcela
          tipo={passo}
          lancamentoId={l.id}
          planos={passo === 'compra_parcelada' ? carnes : aReceber}
          erro={null}
          aoFechar={aoFechar}
        />
      ) : passo === 'futura' ? (
        <LigarAFutura lancamentoId={l.id} contas={futuras} aoFechar={aoFechar} />
      ) : trocando && doTipo.length === 0 ? (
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
          <button type="button" className="btn sec" onClick={() => setPasso('categoria')}>
            {categoria ? `Trocar categoria (${categoria.nome})` : 'Escolher categoria'}
          </button>
          <button type="button" className="btn sec" onClick={() => setPasso('editar')}>
            Editar
          </button>
          {podeSerDivida && (
            <button type="button" className="btn sec" onClick={() => setPasso('divida')}>
              É parcela de uma dívida
            </button>
          )}
          {gastoSolto && carnes.length > 0 && (
            <button type="button" className="btn sec" onClick={() => setPasso('compra_parcelada')}>
              É parcela de um carnê
            </button>
          )}
          {entrouSolto && aReceber.length > 0 && (
            <button type="button" className="btn sec" onClick={() => setPasso('valor_a_receber')}>
              É de quem me deve
            </button>
          )}
          {gastoSolto && futuras.length > 0 && (
            <button type="button" className="btn sec" onClick={() => setPasso('futura')}>
              É uma conta futura
            </button>
          )}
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
      {!comando.conectado && passo !== 'editar' && (
        <p className="fraco">Sem conexão. Dá para mudar quando a internet voltar.</p>
      )}
    </Folha>
  );
}

/**
 * Corrige o que foi lançado (RF10, RF11): só o que mudou vai no PATCH. O que pode mudar no que veio do banco é o servidor
 * que diz, com a mensagem no campo.
 */
function FormLancamento({
  lancamento: l,
  cartoes,
  aoFechar,
}: {
  lancamento: Lancamento;
  cartoes: Cartao[] | undefined;
  aoFechar: () => void;
}) {
  const comando = useComando(['mes', 'lancamentos']);
  const avisar = useAvisar();
  const { inicial } = useRascunho();
  const saiu = l.sentido === 'sai';
  const [forma, setForma] = useState(
    () => inicial('forma_pagamento', l.forma_pagamento ?? 'outro') as FormaPagamento,
  );
  const noCartao = saiu && forma === 'cartao';

  async function aoEnviar(form: HTMLFormElement) {
    const campos: Record<string, string> = {};
    const descricao = lerTexto(form, 'descricao').trim();
    if (!descricao) campos.descricao = 'Diga o que foi.';
    const valor = lerValor(lerTexto(form, 'valor'), campos);
    const data = lerTexto(form, 'data');
    if (!data) campos.data = 'Escolha a data.';
    const cartao = noCartao ? Number(lerTexto(form, 'cartao_id')) : null;
    if (noCartao && !cartao) campos.cartao_id = 'Escolha o cartão.';
    if (Object.keys(campos).length > 0 || valor === null) return comando.recusar(campos);

    const mudou = soOQueMudou<Lancamento>(l, {
      valor_centavos: valor,
      data,
      descricao,
      ...(saiu ? { forma_pagamento: forma, cartao_id: cartao } : {}),
    });
    if (Object.keys(mudou).length === 0) return aoFechar();
    const r = await comando.executar<RespostaDeMudanca<Lancamento>>(
      'PATCH',
      `/api/v1/lancamentos/${l.id}`,
      mudou,
    );
    if (!r) return;
    aoFechar();
    // Mudou de mês (a data, ou a fatura do cartão): ele sai da lista que está aberta.
    const mes = r.item?.mes_caixa;
    const foi = mes && mes !== l.mes_caixa ? `. Agora conta em ${mesPorExtenso(mes)}` : '';
    avisar({ texto: `Lançamento corrigido${foi}`, operacaoId: r.operacao_id });
  }

  return (
    <Formulario comando={comando} botao="Salvar" aoEnviar={(f) => void aoEnviar(f)}>
      <Campo rotulo="O que foi" nome="descricao" comando={comando}>
        <input name="descricao" autoComplete="off" defaultValue={inicial('descricao', l.descricao)} />
      </Campo>
      <div className="duas">
        <Campo rotulo="Valor (R$)" nome="valor_centavos" comando={comando}>
          <input
            name="valor"
            inputMode="decimal"
            autoComplete="off"
            defaultValue={inicial('valor', noCampo(l.valor_centavos))}
          />
        </Campo>
        <Campo rotulo="Data" nome="data" comando={comando}>
          <input name="data" type="date" defaultValue={inicial('data', l.data)} />
        </Campo>
      </div>
      {saiu && <CampoForma comando={comando} forma={forma} aoMudar={setForma} />}
      {noCartao && (
        <Campo rotulo="Cartão" nome="cartao_id" comando={comando}>
          {/* Os cartões chegaram: o campo recomeça, para achar o do rascunho. */}
          <select
            key={String(cartoes === undefined)}
            name="cartao_id"
            defaultValue={inicial('cartao_id', String(l.cartao_id ?? ''))}
          >
            <option value="">Escolha o cartão</option>
            {/* O cartão que já foi excluído não vem na lista, mas o gasto continua nele. */}
            {l.cartao_id !== null && !cartoes?.some((c) => c.id === l.cartao_id) && (
              <option value={l.cartao_id}>O mesmo cartão</option>
            )}
            {cartoes?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.apelido}
              </option>
            ))}
          </select>
        </Campo>
      )}
    </Formulario>
  );
}

/** O que tem parcela em aberto, com a próxima dela. */
interface Plano {
  id: number;
  descricao: string;
  pessoa?: string;
  proxima: Parcela;
}

function planos<T extends { id: number; descricao: string; pessoa?: string }>(
  itens: T[] | undefined,
  abertas: (item: T) => Parcela[],
): Plano[] {
  return (itens ?? []).flatMap((item) => {
    const [proxima] = abertas(item);
    const { id, descricao, pessoa } = item;
    return proxima ? [{ id, descricao, proxima, ...(pessoa === undefined ? {} : { pessoa }) }] : [];
  });
}

const LIGADO: Record<TipoDeParcela, { a: string; nota: string }> = {
  divida: {
    a: 'à dívida',
    nota: 'Ligado, ele conta como a parcela, no mês dela, e não no dia a dia.',
  },
  compra_parcelada: {
    a: 'ao carnê',
    nota: 'Ligado, ele conta como a parcela, no mês dela, e não no dia a dia.',
  },
  valor_a_receber: {
    a: 'a',
    nota: 'O dinheiro continua no mês em que entrou. Se veio só uma parte, o resto continua a receber.',
  },
};

/** Liga o lançamento à primeira parcela em aberto (RF20, RF53, RN09, RN11). Fica com o valor e a data dele. */
function LigarAParcela({
  tipo,
  lancamentoId,
  planos,
  erro,
  aoFechar,
}: {
  tipo: TipoDeParcela;
  lancamentoId: number;
  planos: Plano[];
  erro: unknown;
  aoFechar: () => void;
}) {
  const comando = useBaixaDeParcela(tipo);
  const avisar = useAvisar();
  const { a, nota } = LIGADO[tipo];

  async function ligar({ id, descricao, proxima: { numero, mes } }: Plano) {
    const r = await comando.ligarLancamento(id, lancamentoId, numero);
    if (!r) return;
    aoFechar();
    // Com o mês: ligado, o gasto vai para o mês da parcela (RN06) e pode sair da lista que está aberta.
    avisar({
      texto: `Ligado ${a} ${descricao}: ${numero}ª parcela, ${mesPorExtenso(mes)}`,
      operacaoId: r.operacao_id,
    });
  }

  if (erro) return <p className="erro">{mensagemDe(erro)}</p>;
  return (
    <>
      <div className="card menu">
        {planos.map((p) => (
          <button
            key={p.id}
            type="button"
            className="linha-m"
            disabled={comando.executando || !comando.conectado}
            onClick={() => void ligar(p)}
          >
            <span className="t">
              {p.descricao}
              <small>
                {p.proxima.numero}ª parcela, {mesPorExtenso(p.proxima.mes)}
                {p.pessoa && ` · ${p.pessoa}`}
              </small>
            </span>
            <span className="n">{formatarReais(p.proxima.valor_centavos)}</span>
          </button>
        ))}
      </div>
      <p className="fraco">{nota}</p>
      {comando.erro && (
        <p className="erro" role="alert">
          {comando.erro.mensagem}
        </p>
      )}
    </>
  );
}
