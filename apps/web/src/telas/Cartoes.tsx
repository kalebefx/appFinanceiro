// Cartões e Parcelados, em Mais (RF14, RF16; docs/api.md, bloco 5): as listas, os formulários e o Excluir,
// com Desfazer. O número do cartão nunca é pedido. As parcelas vêm prontas do servidor (RN09).
import { formatarReais, hojeEmSaoPaulo, mesDe } from '@appfinanceiro/core';
import { useState, type ReactNode } from 'react';
import { useComando, type Leitura, type RespostaDeMudanca } from '../comando';
import { useAvisar } from '../componentes/Aviso';
import { Folha, useCamada } from '../componentes/Folha';
import { Campo, Formulario, lerDia, lerInteiro, lerValor, texto } from '../componentes/Formulario';
import { ICONE, Icone } from '../componentes/Icone';
import { ComRascunho, useRascunho } from '../componentes/Rascunho';
import { SemConexao } from '../componentes/SemConexao';
import { Voltar } from '../componentes/Voltar';
import { mensagemDe } from '../consultas';
import { mesPorExtenso, resumoDasParcelas } from '../formatar';
import {
  useBanco,
  useCartoes,
  useCategorias,
  useComprasParceladas,
  type Cartao,
  type CompraParcelada,
} from '../leituras';
import { FormDaParcela, nomeDaParcela } from './Pagamento';

/** O que a folha mostra: o formulário novo ou um item (para ver, editar ou excluir). */
export type NaFolha = { novo: true } | { id: number };

// Mudar o fechamento ou o vencimento leva os gastos no cartão para o mês da fatura nova (RN08).
const MUDA_CARTAO: readonly Leitura[] = ['cartoes', 'mes', 'lancamentos'];
const MUDA_COMPRA: readonly Leitura[] = ['compras-parceladas', 'mes'];

// ---------- a moldura das telas de cadastro (Dívidas também usa) ----------

export function TelaDeCadastro({
  titulo,
  aoVoltar,
  aoAdicionar,
  carregando,
  erro,
  aoTentarDeNovo,
  vazio,
  nota,
  children,
}: {
  titulo: string;
  aoVoltar: () => void;
  aoAdicionar: () => void;
  carregando: boolean;
  erro: unknown;
  aoTentarDeNovo: () => void;
  vazio: string | null;
  nota?: string;
  children: ReactNode;
}) {
  return (
    <main className="app">
      <SemConexao />
      <Voltar aoVoltar={aoVoltar} />
      <div className="cab">
        <h1>{titulo}</h1>
        <button type="button" className="btn-p" onClick={aoAdicionar}>
          <Icone d={ICONE.mais1} />
          Adicionar
        </button>
      </div>
      {erro !== null && (
        <div className="card estado" role="alert">
          <p>{mensagemDe(erro)}</p>
          <button type="button" className="btn sec" onClick={aoTentarDeNovo}>
            Tentar de novo
          </button>
        </div>
      )}
      {carregando ? (
        <div className="card lista" aria-busy="true">
          <span className="so-leitor">Carregando…</span>
          <div className="esq" style={{ height: 42, margin: '8px 0' }} />
        </div>
      ) : vazio !== null ? (
        <p className="fraco vazio">{vazio}</p>
      ) : (
        <div className="card lista">{children}</div>
      )}
      {nota && <p className="fraco nota">{nota}</p>}
    </main>
  );
}

export function ItemDaLista({
  icone,
  titulo,
  detalhe,
  aoTocar,
}: {
  icone: string;
  titulo: string;
  detalhe: string;
  aoTocar: () => void;
}) {
  return (
    <button type="button" className="item" onClick={aoTocar}>
      <span className="ico">
        <Icone d={icone} tamanho={20} />
      </span>
      <span className="txt">
        <b>{titulo}</b>
        <small>{detalhe}</small>
      </span>
      <Icone d={ICONE.seta} tamanho={16} />
    </button>
  );
}

/** Excluir com Desfazer: fecha a folha e mostra o aviso. */
function BotaoExcluir({
  caminho,
  invalida,
  texto: textoDoAviso,
  aoFechar,
}: {
  caminho: string;
  invalida: readonly Leitura[];
  texto: string;
  aoFechar: () => void;
}) {
  const comando = useComando(invalida);
  const avisar = useAvisar();
  async function excluir() {
    const r = await comando.executar<RespostaDeMudanca>('DELETE', caminho);
    if (!r) return;
    aoFechar();
    avisar({ texto: textoDoAviso, operacaoId: r.operacao_id });
  }
  return (
    <>
      <button
        type="button"
        className="btn link"
        disabled={comando.executando || !comando.conectado}
        aria-busy={comando.executando}
        onClick={() => void excluir()}
      >
        Excluir
      </button>
      {comando.erro && (
        <p className="erro" role="alert">
          {comando.erro.mensagem}
        </p>
      )}
    </>
  );
}

export function CabDaFolha({ titulo, aoFechar }: { titulo: string; aoFechar: () => void }) {
  return (
    <div className="folha-cab">
      <h3>{titulo}</h3>
      <button type="button" className="link" onClick={aoFechar}>
        Fechar
      </button>
    </div>
  );
}

// ---------- cartões (/api/v1/cartoes) ----------

const diasDoCartao = (c: Cartao) => `Fecha dia ${c.dia_fechamento} · vence dia ${c.dia_vencimento}`;

export function Cartoes({ aoVoltar }: { aoVoltar: () => void }) {
  const cartoes = useCartoes();
  const folha = useCamada<NaFolha>();
  const idAberto = folha.aberta && 'id' in folha.aberta ? folha.aberta.id : null;
  const aberto = cartoes.data?.find((c) => c.id === idAberto);

  return (
    <>
      <TelaDeCadastro
        titulo="Cartões"
        aoVoltar={aoVoltar}
        aoAdicionar={() => folha.abrir({ novo: true })}
        carregando={cartoes.isPending && !cartoes.isError}
        erro={cartoes.isError ? cartoes.error : null}
        aoTentarDeNovo={() => void cartoes.refetch()}
        vazio={cartoes.data?.length === 0 ? 'Nenhum cartão ainda.' : null}
        nota="O app nunca guarda o número do cartão."
      >
        {cartoes.data?.map((c) => (
          <ItemDaLista
            key={c.id}
            icone={ICONE.cartao}
            titulo={c.apelido}
            detalhe={diasDoCartao(c)}
            aoTocar={() => folha.abrir({ id: c.id })}
          />
        ))}
      </TelaDeCadastro>
      {folha.aberta && 'novo' in folha.aberta && (
        <Folha rotulo="Novo cartão" aoFechar={folha.fechar}>
          <CabDaFolha titulo="Novo cartão" aoFechar={folha.fechar} />
          <ComRascunho nome="cartao">
            <FormCartao aoFechar={folha.fechar} />
          </ComRascunho>
        </Folha>
      )}
      {aberto && <FolhaDoCartao cartao={aberto} aoFechar={folha.fechar} />}
    </>
  );
}

function FolhaDoCartao({ cartao, aoFechar }: { cartao: Cartao; aoFechar: () => void }) {
  const [editando, setEditando] = useState(false);
  return (
    <Folha rotulo={cartao.apelido} aoFechar={aoFechar} focar={editando}>
      <CabDaFolha titulo={editando ? `Editar ${cartao.apelido}` : cartao.apelido} aoFechar={aoFechar} />
      {editando ? (
        <ComRascunho nome="cartao" registro={cartao}>
          <FormCartao cartao={cartao} aoFechar={aoFechar} />
        </ComRascunho>
      ) : (
        <>
          <p className="sub">
            {diasDoCartao(cartao)}
            {cartao.limite_centavos !== null && ` · limite ${formatarReais(cartao.limite_centavos)}`}
          </p>
          <p className="fraco">
            A compra antes do fechamento entra na fatura do mês; no dia do fechamento ou depois, na seguinte.
          </p>
          <button type="button" className="btn sec" onClick={() => setEditando(true)}>
            Editar
          </button>
          <BotaoExcluir
            caminho={`/api/v1/cartoes/${cartao.id}`}
            invalida={MUDA_CARTAO}
            texto={`${cartao.apelido} excluído`}
            aoFechar={aoFechar}
          />
        </>
      )}
    </Folha>
  );
}

/** Os cartões que o banco mostrou e que ainda não são de outro cadastro. Sem banco ligado, nenhum. */
function useCartoesDoBanco(cartao: Cartao | undefined): { id: number; nome: string }[] {
  const conexoes = useBanco().data ?? [];
  const usados = (useCartoes().data ?? []).filter((c) => c.id !== cartao?.id).map((c) => c.conta_banco_id);
  return conexoes.flatMap((b) =>
    b.contas
      .filter((c) => c.tipo === 'cartao' && !usados.includes(c.id))
      .map((c) => ({ id: c.id, nome: `${b.banco_nome} · ${c.nome}` })),
  );
}

function FormCartao({ cartao, aoFechar }: { cartao?: Cartao; aoFechar: () => void }) {
  const comando = useComando(MUDA_CARTAO);
  const avisar = useAvisar();
  const { inicial } = useRascunho();
  const doBanco = useCartoesDoBanco(cartao);
  const [escolhida, setEscolhida] = useState(() =>
    inicial('conta_banco_id', String(cartao?.conta_banco_id ?? '')),
  );
  // A conta do rascunho só vale se ainda está livre.
  const contaBanco = doBanco.some((c) => String(c.id) === escolhida) ? escolhida : '';

  async function aoEnviar(form: HTMLFormElement) {
    const campos: Record<string, string> = {};
    const apelido = texto(form, 'apelido').trim();
    if (!apelido) campos.apelido = 'Dê um apelido.';
    const fechamento = lerDia(texto(form, 'dia_fechamento'), 'dia_fechamento', campos);
    const vencimento = lerDia(texto(form, 'dia_vencimento'), 'dia_vencimento', campos);
    const textoLimite = texto(form, 'limite').trim();
    const limite = textoLimite === '' ? null : lerValor(textoLimite, campos, 'limite_centavos');
    if (Object.keys(campos).length > 0) return comando.recusar(campos);

    const corpo = {
      apelido,
      dia_fechamento: fechamento,
      dia_vencimento: vencimento,
      limite_centavos: limite,
      // Sem o campo na tela (banco desligado ou fora do ar), a ligação fica como está.
      ...(doBanco.length > 0 ? { conta_banco_id: contaBanco ? Number(contaBanco) : null } : {}),
    };
    const r = cartao
      ? await comando.executar<RespostaDeMudanca>('PATCH', `/api/v1/cartoes/${cartao.id}`, corpo)
      : await comando.executar<RespostaDeMudanca>('POST', '/api/v1/cartoes', corpo);
    if (!r) return;
    aoFechar();
    avisar({ texto: `${apelido} salvo`, operacaoId: r.operacao_id });
  }

  return (
    <Formulario comando={comando} botao="Salvar" aoEnviar={(f) => void aoEnviar(f)}>
      <Campo rotulo="Apelido" nome="apelido" comando={comando}>
        <input
          name="apelido"
          placeholder="Ex.: Nubank"
          autoComplete="off"
          defaultValue={inicial('apelido', cartao?.apelido ?? '')}
        />
      </Campo>
      <div className="duas">
        <Campo rotulo="Fecha dia" nome="dia_fechamento" comando={comando}>
          <input
            name="dia_fechamento"
            inputMode="numeric"
            autoComplete="off"
            defaultValue={inicial('dia_fechamento', String(cartao?.dia_fechamento ?? ''))}
          />
        </Campo>
        <Campo rotulo="Vence dia" nome="dia_vencimento" comando={comando}>
          <input
            name="dia_vencimento"
            inputMode="numeric"
            autoComplete="off"
            defaultValue={inicial('dia_vencimento', String(cartao?.dia_vencimento ?? ''))}
          />
        </Campo>
      </div>
      <Campo rotulo="Limite (opcional)" nome="limite_centavos" comando={comando}>
        <input
          name="limite"
          inputMode="decimal"
          placeholder="0,00"
          autoComplete="off"
          defaultValue={inicial(
            'limite',
            cartao?.limite_centavos != null ? formatarReais(cartao.limite_centavos).slice(3) : '',
          )}
        />
      </Campo>
      {doBanco.length > 0 && (
        <>
          <Campo rotulo="Qual é no banco" nome="conta_banco_id" comando={comando}>
            <select name="conta_banco_id" value={contaBanco} onChange={(e) => setEscolhida(e.target.value)}>
              <option value="">Nenhum destes</option>
              {doBanco.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
          </Campo>
          <p className="fraco">As compras que o banco já trouxe entram na fatura certa na próxima busca.</p>
        </>
      )}
      <p className="fraco">Nunca pedimos o número do cartão.</p>
    </Formulario>
  );
}

// ---------- parcelados (/api/v1/compras-parceladas) ----------

function detalheDaCompra(c: CompraParcelada, cartoes: Cartao[] | undefined): string {
  const ultima = c.parcelas[c.parcelas.length - 1];
  const cartao = c.cartao_id === null ? 'sem cartão' : cartoes?.find((k) => k.id === c.cartao_id)?.apelido;
  return [
    `${c.numero_parcelas}x: ${resumoDasParcelas(c.parcelas)}`,
    cartao,
    ultima ? `até ${mesPorExtenso(ultima.mes)}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function Parcelados({ aoVoltar }: { aoVoltar: () => void }) {
  const compras = useComprasParceladas();
  const cartoes = useCartoes();
  const folha = useCamada<NaFolha>();
  const idAberto = folha.aberta && 'id' in folha.aberta ? folha.aberta.id : null;
  const aberta = compras.data?.find((c) => c.id === idAberto);

  return (
    <>
      <TelaDeCadastro
        titulo="Parcelados"
        aoVoltar={aoVoltar}
        aoAdicionar={() => folha.abrir({ novo: true })}
        carregando={compras.isPending && !compras.isError}
        erro={compras.isError ? compras.error : null}
        aoTentarDeNovo={() => void compras.refetch()}
        vazio={compras.data?.length === 0 ? 'Nenhuma compra parcelada ainda.' : null}
        nota="Cada parcela pesa no mês dela. No cartão, o mês sai da fatura da compra."
      >
        {compras.data?.map((c) => (
          <ItemDaLista
            key={c.id}
            icone={ICONE.camadas}
            titulo={c.descricao}
            detalhe={detalheDaCompra(c, cartoes.data)}
            aoTocar={() => folha.abrir({ id: c.id })}
          />
        ))}
      </TelaDeCadastro>
      {folha.aberta && 'novo' in folha.aberta && (
        <Folha rotulo="Nova compra parcelada" aoFechar={folha.fechar}>
          <CabDaFolha titulo="Nova compra parcelada" aoFechar={folha.fechar} />
          <ComRascunho nome="parcelado">
            <FormParcelado cartoes={cartoes.data ?? []} aoFechar={folha.fechar} />
          </ComRascunho>
        </Folha>
      )}
      {aberta && (
        <FolhaDaCompra
          key={aberta.id}
          compra={aberta}
          detalhe={detalheDaCompra(aberta, cartoes.data)}
          aoFechar={folha.fechar}
        />
      )}
    </>
  );
}

/** A compra aberta. O carnê (sem cartão) se marca à mão, parcela por parcela (RN09); a do cartão sai na fatura. */
function FolhaDaCompra({
  compra: c,
  detalhe,
  aoFechar,
}: {
  compra: CompraParcelada;
  detalhe: string;
  aoFechar: () => void;
}) {
  const [pagando, setPagando] = useState(false);
  const abertas = c.parcelas.filter((p) => !p.paga);
  return (
    <Folha rotulo={c.descricao} aoFechar={aoFechar} focar={pagando}>
      {pagando && <Voltar aoVoltar={() => setPagando(false)} />}
      <CabDaFolha titulo={c.descricao} aoFechar={aoFechar} />
      {pagando ? (
        <FormDaParcela tipo="compra_parcelada" plano={c} abertas={abertas} aoFechar={aoFechar} />
      ) : (
        <>
          <p className="sub">{detalhe}</p>
          {c.cartao_id === null && abertas.length > 0 && (
            <button type="button" className="btn" onClick={() => setPagando(true)}>
              Paguei esta parcela
            </button>
          )}
          <div className="card menu">
            {c.parcelas.map((p) => (
              <div key={p.numero} className="conta parcela">
                <span>
                  {nomeDaParcela(p)} {p.paga && <span className="selo">paga</span>}
                </span>
                <span>{formatarReais(p.valor_centavos)}</span>
              </div>
            ))}
          </div>
          <BotaoExcluir
            caminho={`/api/v1/compras-parceladas/${c.id}`}
            invalida={MUDA_COMPRA}
            texto={`${c.descricao} excluída`}
            aoFechar={aoFechar}
          />
        </>
      )}
    </Folha>
  );
}

function FormParcelado({ cartoes, aoFechar }: { cartoes: Cartao[]; aoFechar: () => void }) {
  const comando = useComando(MUDA_COMPRA);
  const avisar = useAvisar();
  const categorias = useCategorias();
  const deGasto = (categorias.data ?? []).filter((c) => c.tipo === 'gasto');
  const { inicial } = useRascunho();
  const [valorDe, setValorDe] = useState(() =>
    inicial('valor_de', 'total') === 'parcela' ? 'parcela' : 'total',
  );
  const [escolhido, setEscolhido] = useState(() => inicial('cartao_id', ''));
  // O cartão do rascunho só vale se ainda está na lista.
  const cartao = cartoes.some((c) => String(c.id) === escolhido) ? escolhido : '';
  const campoValor = valorDe === 'total' ? 'total_centavos' : 'valor_parcela_centavos';

  async function aoEnviar(form: HTMLFormElement) {
    const campos: Record<string, string> = {};
    const descricao = texto(form, 'descricao').trim();
    if (!descricao) campos.descricao = 'Diga o que foi.';
    const valor = lerValor(texto(form, 'valor'), campos, campoValor);
    const n = lerInteiro(
      texto(form, 'numero_parcelas'),
      'numero_parcelas',
      campos,
      2,
      72,
      'Use de 2 a 72 parcelas.',
    );
    const quando = texto(form, cartao ? 'data_compra' : 'primeiro_mes');
    if (!quando) campos[cartao ? 'data_compra' : 'primeiro_mes'] = 'Escolha a data.';
    const categoria = Number(texto(form, 'categoria_id'));
    if (Object.keys(campos).length > 0) return comando.recusar(campos);

    const r = await comando.executar<RespostaDeMudanca<CompraParcelada>>(
      'POST',
      '/api/v1/compras-parceladas',
      {
        descricao,
        numero_parcelas: n,
        [campoValor]: valor,
        ...(cartao ? { cartao_id: Number(cartao), data_compra: quando } : { primeiro_mes: quando }),
        ...(categoria ? { categoria_id: categoria } : {}),
      },
    );
    if (!r) return;
    aoFechar();
    avisar({
      texto: r.item ? `${descricao}: ${resumoDasParcelas(r.item.parcelas)}` : `${descricao} salva`,
      operacaoId: r.operacao_id,
    });
  }

  return (
    <Formulario comando={comando} botao="Salvar" aoEnviar={(f) => void aoEnviar(f)}>
      <Campo rotulo="O que foi" nome="descricao" comando={comando}>
        <input
          name="descricao"
          placeholder="Ex.: Fone"
          autoComplete="off"
          defaultValue={inicial('descricao', '')}
        />
      </Campo>
      <input type="hidden" name="valor_de" value={valorDe} />
      <div className="seg" role="group" aria-label="O valor é">
        <button type="button" aria-pressed={valorDe === 'total'} onClick={() => setValorDe('total')}>
          Valor total
        </button>
        <button type="button" aria-pressed={valorDe === 'parcela'} onClick={() => setValorDe('parcela')}>
          Valor da parcela
        </button>
      </div>
      <div className="duas">
        <Campo
          rotulo={valorDe === 'total' ? 'Total (R$)' : 'Cada parcela (R$)'}
          nome={campoValor}
          comando={comando}
        >
          <input
            name="valor"
            inputMode="decimal"
            placeholder="0,00"
            autoComplete="off"
            defaultValue={inicial('valor', '')}
          />
        </Campo>
        <Campo rotulo="Parcelas" nome="numero_parcelas" comando={comando}>
          <input
            name="numero_parcelas"
            inputMode="numeric"
            placeholder="Ex.: 3"
            autoComplete="off"
            defaultValue={inicial('numero_parcelas', '')}
          />
        </Campo>
      </div>
      <Campo rotulo="Cartão" nome="cartao_id" comando={comando}>
        <select name="cartao_id" value={cartao} onChange={(e) => setEscolhido(e.target.value)}>
          <option value="">Sem cartão (carnê, boleto)</option>
          {cartoes.map((c) => (
            <option key={c.id} value={c.id}>
              {c.apelido}
            </option>
          ))}
        </select>
      </Campo>
      {cartao ? (
        <Campo rotulo="Data da compra" nome="data_compra" comando={comando}>
          <input
            name="data_compra"
            type="date"
            defaultValue={inicial('data_compra', hojeEmSaoPaulo(new Date()))}
          />
        </Campo>
      ) : (
        <Campo rotulo="Mês da 1ª parcela" nome="primeiro_mes" comando={comando}>
          <input
            name="primeiro_mes"
            type="month"
            defaultValue={inicial('primeiro_mes', mesDe(hojeEmSaoPaulo(new Date())))}
          />
        </Campo>
      )}
      <Campo rotulo="Categoria (opcional)" nome="categoria_id" comando={comando}>
        {/* As categorias chegaram: o campo recomeça, para achar a do rascunho. */}
        <select
          key={String(categorias.isPending)}
          name="categoria_id"
          defaultValue={inicial('categoria_id', '')}
        >
          <option value="">Sem categoria</option>
          {deGasto.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
        </select>
      </Campo>
    </Formulario>
  );
}
