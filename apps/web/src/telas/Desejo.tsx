// Os desejos do Seu ano (RF22–RF25; docs/api.md, blocos 3 e 5): a lista com o selo, o novo desejo com o "cabe?"
// enquanto a pessoa digita, "Comprei", "Mudar de mês" e "Desistir", todos com Desfazer. Quem responde é o servidor.
import {
  dividirParcelas,
  formatarReais,
  hojeEmSaoPaulo,
  listaMeses,
  mesDe,
  parcelasDe,
  somarMeses,
  type Data,
  type Mes,
} from '@appfinanceiro/core';
import { useState } from 'react';
import { useCabe, type Cabe, type PedidoCabe, type RespostaCabeApi } from '../cabe';
import { useAvisar } from '../componentes/Aviso';
import { ErroDaLeitura } from '../componentes/ErroDaLeitura';
import { Folha, useCamada } from '../componentes/Folha';
import { Campo, Formulario, lerInteiro, lerValor, texto } from '../componentes/Formulario';
import { ICONE, Icone } from '../componentes/Icone';
import { ComRascunho, useRascunho } from '../componentes/Rascunho';
import { SeloDoCabe } from '../componentes/Selo';
import { useConectado } from '../componentes/SemConexao';
import { Voltar } from '../componentes/Voltar';
import { mensagemDe } from '../consultas';
import { useComprarDesejo, useMudarDesejos, type FormaPagamento } from '../desejos-e-dividas';
import { mesComoTitulo, mesNaFrase, reaisSemSinal, resumoDasParcelas } from '../formatar';
import { useDesejos, useOndeCabe, type DesejoDaLista } from '../leituras';
import { CampoCartao, CampoForma } from './Pagamento';

const hojeAqui = () => hojeEmSaoPaulo(new Date());

/** "R$ 2.000 à vista" ou "R$ 33,34 + 2 × R$ 33,33". */
function precoDo(d: DesejoDaLista): string {
  const parcelas = resumoDasParcelas(parcelasDe({ ...d, primeiro_mes: d.mes }));
  return d.numero_parcelas === 1 ? `${parcelas} à vista` : parcelas;
}

function SeloDoDesejo({ desejo }: { desejo: DesejoDaLista }) {
  if (desejo.mes_passou) return <span className="selo neu">o mês passou</span>;
  return desejo.cabe && <SeloDoCabe resposta={desejo.cabe.resposta} />;
}

// ---------- a lista ----------

/** `aoIrPara` leva o Seu ano para o mês em que o desejo ficou. */
export function Desejos({ aoIrPara }: { aoIrPara: (mes: Mes) => void }) {
  const desejos = useDesejos();
  const conectado = useConectado();
  const folha = useCamada<{ novo: true } | { id: number }>();
  const planejados = desejos.data?.filter((d) => d.situacao === 'planejado');
  const idAberto = folha.aberta && 'id' in folha.aberta ? folha.aberta.id : null;
  const aberto = planejados?.find((d) => d.id === idAberto);

  return (
    <section aria-label="Desejos">
      <div className="desejos-cab">
        <h2>Desejos</h2>
        <button
          type="button"
          className="resp"
          disabled={!conectado}
          onClick={() => folha.abrir({ novo: true })}
        >
          Adicionar desejo
        </button>
      </div>
      {desejos.isError && planejados && (
        <p className="erro" role="alert">
          {mensagemDe(desejos.error)}
        </p>
      )}
      {planejados ? (
        planejados.length === 0 ? (
          <p className="fraco vazio">Nenhum desejo por aqui. Guarde um para ver em que mês cabe.</p>
        ) : (
          <div className="card lista">
            {planejados.map((d) => (
              <ItemDoDesejo key={d.id} desejo={d} aoTocar={() => folha.abrir({ id: d.id })} />
            ))}
          </div>
        )
      ) : desejos.isError ? (
        <ErroDaLeitura erro={desejos.error} aoTentar={() => void desejos.refetch()} />
      ) : desejos.fetchStatus === 'paused' ? (
        <p className="fraco vazio">Sem conexão, e os desejos ainda não foram abertos neste aparelho.</p>
      ) : (
        <div className="card lista" aria-busy="true">
          <span className="so-leitor">Carregando os desejos…</span>
          <div className="esq" style={{ height: 42, margin: '8px 0' }} />
        </div>
      )}
      {folha.aberta && 'novo' in folha.aberta && (
        <ComRascunho nome="desejo">
          <NovoDesejo aoFechar={folha.fechar} aoGuardar={aoIrPara} />
        </ComRascunho>
      )}
      {aberto && <FolhaDoDesejo key={aberto.id} desejo={aberto} aoFechar={folha.fechar} aoMudar={aoIrPara} />}
    </section>
  );
}

function ItemDoDesejo({ desejo: d, aoTocar }: { desejo: DesejoDaLista; aoTocar: () => void }) {
  return (
    <button type="button" className="item desejo" onClick={aoTocar}>
      <span className="ico">
        <Icone d={ICONE.presente} tamanho={20} />
      </span>
      <span className="txt">
        <b>{d.descricao}</b>
        <small>
          {mesComoTitulo(d.mes, hojeAqui())} · <span className="preco">{precoDo(d)}</span>
        </small>
        <span className="desejo-estado">
          <SeloDoDesejo desejo={d} />
          {d.cabe?.motivo && <small>{d.cabe.motivo}</small>}
        </span>
      </span>
      <Icone d={ICONE.seta} tamanho={16} />
    </button>
  );
}

// ---------- novo desejo (POST /api/v1/cabe enquanto digita; POST /api/v1/desejos) ----------

const PARCELAS = 'Use de 1 a 72 parcelas.';
/** A opção "Primeiro mês em que cabe": quem diz qual é o mês é a resposta do "cabe?". */
const O_PRIMEIRO = '';

/** O que perguntar ao "cabe?", ou `null` enquanto falta algum campo. Quem divide as parcelas é o core (RN09). */
function pedidoDo(preco: string, parcelas: string, mes: Mes | typeof O_PRIMEIRO): PedidoCabe | null {
  const total = lerValor(preco, {});
  const n = lerInteiro(parcelas, 'numero_parcelas', {}, 1, 72, PARCELAS);
  if (total === null || n === null) return null;
  return { numero_parcelas: n, ...dividirParcelas(total, n), ...(mes === O_PRIMEIRO ? {} : { mes }) };
}

export function NovoDesejo({ aoFechar, aoGuardar }: { aoFechar: () => void; aoGuardar: (mes: Mes) => void }) {
  const hoje = hojeAqui();
  const atual = mesDe(hoje);
  const comando = useMudarDesejos();
  const avisar = useAvisar();
  const { inicial } = useRascunho();
  const [preco, setPreco] = useState(() => inicial('preco', ''));
  const [parcelas, setParcelas] = useState(() => inicial('numero_parcelas', '1'));
  const [mes, setMes] = useState<Mes | typeof O_PRIMEIRO>(() => {
    const guardado = inicial('mes', O_PRIMEIRO);
    // O mês virou desde o rascunho: o que passou não está mais na lista.
    return guardado >= atual ? guardado : O_PRIMEIRO;
  });

  const pedido = pedidoDo(preco, parcelas, mes);
  const cabe = useCabe(pedido);
  // O "primeiro mês em que cabe" pode ser outro e pode ficar apertado: aí se pergunta por aquele mês, para o selo
  // e a sobra serem os dele.
  const primeiro = mes === O_PRIMEIRO ? (cabe.resposta?.primeiro_mes_que_cabe ?? null) : null;
  const outroMes = primeiro !== null && primeiro !== atual;
  // RN16: antes de esperar outro mês, dá para usar o Guardado. Nada é reservado sem o toque da pessoa.
  const usavel = mes === O_PRIMEIRO ? null : (cabe.resposta?.guardado_necessario_centavos ?? null);
  const [querUsar, setQuerUsar] = useState<number | null>(null);
  const noPrimeiro = useCabe(pedido && outroMes ? { ...pedido, mes: primeiro } : null);

  async function aoEnviar(form: HTMLFormElement) {
    const campos: Record<string, string> = {};
    const descricao = texto(form, 'descricao').trim();
    if (!descricao) campos.descricao = 'Diga o que você quer.';
    const total = lerValor(preco, campos, 'total_centavos');
    const n = lerInteiro(parcelas, 'numero_parcelas', campos, 1, 72, PARCELAS);
    const escolhido = mes === O_PRIMEIRO ? primeiro : mes;
    // Sem a resposta do "cabe?" (ou sem nenhum mês que aguente), não dá para saber qual é o primeiro.
    if (total !== null && n !== null && escolhido === null) {
      campos.mes = cabe.calculando ? 'Espere a conta terminar, ou escolha o mês.' : 'Escolha o mês.';
    }
    if (Object.keys(campos).length > 0 || total === null || n === null || escolhido === null) {
      return comando.recusar(campos);
    }
    const r = await comando.guardar({
      descricao,
      mes: escolhido,
      total_centavos: total,
      ...(n > 1 ? { numero_parcelas: n } : {}),
      ...(usavel !== null && querUsar === usavel ? { usar_guardado_centavos: usavel } : {}),
    });
    if (!r) return;
    aoFechar();
    aoGuardar(escolhido);
    avisar({
      texto: `${descricao}: guardado em ${mesNaFrase(escolhido, hoje)}`,
      operacaoId: r.operacao_id,
    });
  }

  return (
    <Folha rotulo="Novo desejo" aoFechar={aoFechar}>
      <div className="folha-cab">
        <h3>Novo desejo</h3>
        <button type="button" className="link" onClick={aoFechar}>
          Fechar
        </button>
      </div>
      <Formulario comando={comando} botao="Guardar desejo" aoEnviar={(f) => void aoEnviar(f)}>
        <Campo rotulo="O que você quer" nome="descricao" comando={comando}>
          <input
            name="descricao"
            placeholder="Ex.: Tênis de corrida"
            autoComplete="off"
            defaultValue={inicial('descricao', '')}
          />
        </Campo>
        <div className="duas">
          <Campo rotulo="Preço (R$)" nome="total_centavos" comando={comando}>
            <input
              name="preco"
              inputMode="decimal"
              placeholder="0,00"
              autoComplete="off"
              value={preco}
              onChange={(e) => setPreco(e.target.value)}
            />
          </Campo>
          <Campo rotulo="Parcelas" nome="numero_parcelas" comando={comando}>
            <input
              name="numero_parcelas"
              inputMode="numeric"
              autoComplete="off"
              value={parcelas}
              onChange={(e) => setParcelas(e.target.value)}
            />
          </Campo>
        </div>
        <Campo rotulo="Mês" nome="mes" comando={comando}>
          <select name="mes" value={mes} onChange={(e) => setMes(e.target.value)}>
            <option value={O_PRIMEIRO}>Primeiro mês em que cabe</option>
            {listaMeses(atual, somarMeses(atual, 11)).map((m) => (
              <option key={m} value={m}>
                {mesComoTitulo(m, hoje)}
              </option>
            ))}
          </select>
        </Campo>
        <RespostaDoCabe
          cabe={outroMes ? noPrimeiro : cabe}
          mes={mes === O_PRIMEIRO ? (primeiro ?? atual) : mes}
          temPedido={pedido !== null}
          hoje={hoje}
        />
        {usavel !== null ? (
          <label className="chk">
            <input
              type="checkbox"
              checked={querUsar === usavel}
              onChange={(e) => setQuerUsar(e.target.checked ? usavel : null)}
            />
            <span>Usar {formatarReais(usavel)} do Guardado</span>
          </label>
        ) : (
          mes === O_PRIMEIRO &&
          cabe.resposta?.resposta === 'cabe_com_guardado' && (
            <button type="button" className="btn sec" onClick={() => setMes(atual)}>
              Em {mesNaFrase(atual, hoje)}, cabe usando{' '}
              {formatarReais(cabe.resposta.guardado_necessario_centavos ?? 0)} do Guardado
            </button>
          )
        )}
      </Formulario>
    </Folha>
  );
}

function RespostaDoCabe({
  cabe,
  mes,
  temPedido,
  hoje,
}: {
  cabe: Cabe;
  mes: Mes;
  temPedido: boolean;
  hoje: Data;
}) {
  const conectado = useConectado();
  return (
    <div className="cabe-resposta" role="status">
      {!temPedido ? (
        <p className="fraco">Digite o preço para ver se cabe.</p>
      ) : cabe.erro ? (
        <p className="erro">{Object.values(cabe.erro.campos)[0] ?? cabe.erro.mensagem}</p>
      ) : cabe.resposta ? (
        <>
          <SeloDoCabe resposta={cabe.resposta.resposta} />
          <p>{fraseDoCabe(cabe.resposta, mes, hoje)}</p>
        </>
      ) : (
        <p className="fraco">{conectado ? 'Fazendo a conta…' : 'Sem conexão para fazer a conta.'}</p>
      )}
    </div>
  );
}

/** "Cabe em janeiro. A sobra do mês vai de R$ 420 para R$ 320." Os números são os da resposta (RF22, RF23). */
function fraseDoCabe(r: RespostaCabeApi, mes: Mes, hoje: Data): string {
  // Quando algo aperta, a sobra que importa é a do mês que aperta; senão, a do mês da compra.
  const olhado = r.mes_que_aperta ?? mes;
  const sobra = r.meses.find((m) => m.mes === olhado);
  const deAte =
    sobra &&
    `vai de ${formatarReais(sobra.livre_antes_centavos)} para ${formatarReais(sobra.livre_depois_centavos)}`;
  const nome = mesNaFrase(mes, hoje);
  const nomeDoOlhado = mesNaFrase(olhado, hoje);

  if (r.resposta === 'cabe') return `Cabe em ${nome}.${deAte ? ` A sobra do mês ${deAte}.` : ''}`;
  if (r.resposta === 'apertado') {
    const quem = olhado === mes ? 'o mês' : nomeDoOlhado;
    return `Cabe em ${nome}, mas ${quem} fica apertado${deAte ? `: a sobra ${deAte}` : ''}.`;
  }
  const falta = sobra
    ? `em ${nomeDoOlhado} faltariam ${reaisSemSinal(sobra.livre_depois_centavos)}`
    : `${nomeDoOlhado} não aguenta`;
  if (r.resposta === 'cabe_com_guardado' && r.guardado_necessario_centavos !== null) {
    const sem = r.primeiro_mes_que_cabe
      ? ` Sem ele, o primeiro mês em que cabe é ${mesNaFrase(r.primeiro_mes_que_cabe, hoje)}.`
      : '';
    return `Cabe em ${nome} usando ${formatarReais(r.guardado_necessario_centavos)} do Guardado: ${falta}.${sem}`;
  }
  if (r.cobrir_antes !== null) {
    const antes = mesNaFrase(r.cobrir_antes, hoje);
    return `Não cabe: ${falta}, com a falta que já vem de ${antes}. Cubra ${antes} com o Guardado primeiro e veja de novo.`;
  }
  const saida = r.primeiro_mes_que_cabe
    ? `O primeiro mês em que cabe é ${mesNaFrase(r.primeiro_mes_que_cabe, hoje)}.`
    : 'Nenhum dos próximos 12 meses aguenta.';
  return `Não cabe: ${falta}. ${saida}`;
}

// ---------- a folha do desejo ----------

type Passo = 'ver' | 'comprei' | 'mudar';

function FolhaDoDesejo({
  desejo: d,
  aoFechar,
  aoMudar,
}: {
  desejo: DesejoDaLista;
  aoFechar: () => void;
  aoMudar: (mes: Mes) => void;
}) {
  // O mês passou: o que falta é escolher outro (foco da revisão 3 da S03).
  const [passo, setPasso] = useState<Passo>(d.mes_passou ? 'mudar' : 'ver');
  const comando = useMudarDesejos();
  const avisar = useAvisar();
  const desligado = comando.executando || !comando.conectado;
  const hoje = hojeAqui();

  async function desistir() {
    const r = await comando.desistir(d.id);
    if (!r) return;
    aoFechar();
    avisar({ texto: `${d.descricao}: saiu da lista`, operacaoId: r.operacao_id });
  }

  const aUsar = d.cabe?.guardado_necessario_centavos ?? 0;
  async function usarGuardado() {
    const r = await comando.usarGuardado(d.id, aUsar);
    if (!r) return;
    aoFechar();
    avisar({ texto: `${formatarReais(aUsar)} do Guardado para ${d.descricao}`, operacaoId: r.operacao_id });
  }

  async function mudarPara(mes: Mes) {
    const r = await comando.mudarDeMes(d.id, mes);
    if (!r) return;
    aoFechar();
    aoMudar(mes);
    avisar({ texto: `${d.descricao} foi para ${mesNaFrase(mes, hoje)}`, operacaoId: r.operacao_id });
  }

  function verDeNovo() {
    comando.limpar();
    setPasso('ver');
  }

  return (
    <Folha rotulo={d.descricao} aoFechar={aoFechar} focar={passo}>
      {passo !== 'ver' && <Voltar aoVoltar={verDeNovo} />}
      <div className="folha-cab">
        {/* Nos passos sem campo, o foco vai para o título; no "Comprei", para o primeiro campo. */}
        <h3 tabIndex={-1} {...(passo === 'mudar' ? { 'data-foco': true } : {})}>
          {passo === 'mudar' ? `Mudar ${d.descricao} de mês` : d.descricao}
        </h3>
        <button type="button" className="link" onClick={aoFechar}>
          Fechar
        </button>
      </div>
      <div className="desejo-resumo">
        <p className="sub">
          {mesComoTitulo(d.mes, hoje)} · {precoDo(d)}
        </p>
        <SeloDoDesejo desejo={d} />
      </div>
      {passo === 'ver' && d.cabe?.motivo && <p className="fraco">{d.cabe.motivo}</p>}
      {passo === 'comprei' && <FormComprei desejo={d} aoFechar={aoFechar} />}
      {passo === 'mudar' && (
        <OsMesesDoDesejo desejo={d} hoje={hoje} desligado={desligado} aoEscolher={(m) => void mudarPara(m)} />
      )}
      {passo === 'ver' && (
        <>
          <button type="button" className="btn" disabled={desligado} onClick={() => setPasso('comprei')}>
            Comprei
          </button>
          {aUsar > 0 && (
            <button
              type="button"
              className="btn sec"
              disabled={desligado}
              aria-busy={comando.executando}
              onClick={() => void usarGuardado()}
            >
              Usar {formatarReais(aUsar)} do Guardado
            </button>
          )}
          <button type="button" className="btn sec" disabled={desligado} onClick={() => setPasso('mudar')}>
            Mudar de mês
          </button>
          <button
            type="button"
            className="btn link"
            disabled={desligado}
            aria-busy={comando.executando}
            onClick={() => void desistir()}
          >
            Desistir
          </button>
        </>
      )}
      {comando.erro && (
        <p className="erro" role="alert">
          {comando.erro.mensagem}
        </p>
      )}
      {!comando.conectado && passo !== 'comprei' && (
        <p className="fraco">Sem conexão. Dá para mudar quando a internet voltar.</p>
      )}
    </Folha>
  );
}

/** Os 12 meses do `onde-cabe` (RF24): cada um com o selo e, quando não cabe folgado, o motivo. */
function OsMesesDoDesejo({
  desejo,
  hoje,
  desligado,
  aoEscolher,
}: {
  desejo: DesejoDaLista;
  hoje: Data;
  desligado: boolean;
  aoEscolher: (mes: Mes) => void;
}) {
  const onde = useOndeCabe(desejo.id);
  if (onde.isError) return <ErroDaLeitura erro={onde.error} aoTentar={() => void onde.refetch()} />;
  if (!onde.data) {
    if (onde.fetchStatus === 'paused') return null;
    return (
      <div aria-busy="true">
        <span className="so-leitor">Vendo em que meses cabe…</span>
        <div className="esq" style={{ height: 54 }} />
      </div>
    );
  }
  return (
    <div className="card menu">
      {onde.data.map((m) => (
        <button
          key={m.mes}
          type="button"
          className="linha-m"
          disabled={desligado || m.mes === desejo.mes}
          onClick={() => aoEscolher(m.mes)}
        >
          <span className="t">
            {mesComoTitulo(m.mes, hoje)}
            {m.mes === desejo.mes && ' · agora'}
            {m.motivo && <small>{m.motivo}</small>}
          </span>
          <SeloDoCabe resposta={m.resposta} />
        </button>
      ))}
    </div>
  );
}

/** "Comprei" (RF25). Parcelado fora do cartão é carnê: cada parcela se marca em Ajustes, Parcelados (RN09). */
function FormComprei({ desejo, aoFechar }: { desejo: DesejoDaLista; aoFechar: () => void }) {
  const comando = useComprarDesejo();
  const avisar = useAvisar();
  const parcelado = desejo.numero_parcelas > 1;
  const [forma, setForma] = useState<FormaPagamento>(parcelado ? 'cartao' : 'pix');
  const noCartao = forma === 'cartao';

  async function aoEnviar(form: HTMLFormElement) {
    const campos: Record<string, string> = {};
    const data = texto(form, 'data');
    if (!data) campos.data = 'Escolha a data.';
    const cartao = noCartao ? Number(texto(form, 'cartao_id')) : 0;
    if (noCartao && !cartao) campos.cartao_id = 'Escolha o cartão.';
    const custou = texto(form, 'valor').trim();
    const valor = custou === '' ? null : lerValor(custou, campos);
    if (Object.keys(campos).length > 0) return comando.recusar(campos);

    const r = await comando.comprar(desejo.id, {
      data,
      forma_pagamento: forma,
      ...(cartao ? { cartao_id: cartao } : {}),
      ...(valor === null ? {} : { valor_centavos: valor }),
    });
    if (!r) return;
    aoFechar();
    avisar({ texto: `${desejo.descricao}: comprado`, operacaoId: r.operacao_id });
  }

  return (
    <Formulario comando={comando} botao="Marcar como comprado" aoEnviar={(f) => void aoEnviar(f)}>
      <div className="duas">
        <Campo rotulo="Data da compra" nome="data" comando={comando}>
          <input name="data" type="date" defaultValue={hojeAqui()} />
        </Campo>
        <Campo rotulo="Quanto custou (R$)" nome="valor_centavos" comando={comando}>
          <input name="valor" inputMode="decimal" autoComplete="off" />
        </Campo>
      </div>
      <p className="fraco">Sem o valor, vale o preço do desejo.</p>
      <CampoForma comando={comando} forma={forma} aoMudar={setForma} />
      {parcelado && !noCartao && (
        <p className="fraco">Fora do cartão, vira carnê: marque cada parcela paga em Ajustes, Parcelados.</p>
      )}
      {noCartao && <CampoCartao comando={comando} />}
    </Formulario>
  );
}
