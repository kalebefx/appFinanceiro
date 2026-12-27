// Os cartões do chat (RF29; docs/api.md, bloco 7; docs/agente.md, item 5): o número vem pronto do servidor, e a frase
// "Cabe", "Aperta" ou "Não cabe" é daqui, nunca do texto da IA. Nenhuma conta de dinheiro na tela.
import {
  formatarReais,
  hojeEmSaoPaulo,
  mesDe,
  somarMeses,
  type Mes,
  type ResumoMes,
} from '@appfinanceiro/core';
import { useState, type ReactNode } from 'react';
import type { RespostaCabeApi } from '../cabe';
import { useMudarDesejos } from '../desejos-e-dividas';
import type { CartaoDoChat as DadosDoCartao, DesejoGuardado } from '../fluxo';
import { diaEMes, mesPorExtenso, nomeDoMes, reaisSemSinal } from '../formatar';
import type { Lancamento } from '../leituras';
import { Feito } from './Feito';
import { Fita } from './Fita';

type Cartao<T extends DadosDoCartao['tipo']> = Extract<DadosDoCartao, { tipo: T }>;

/** "março"; fora dos 12 meses de agora, com o ano: "março de 2028". */
function em(mes: Mes): string {
  const agora = mesDe(hojeEmSaoPaulo(new Date()));
  return mes >= agora && mes <= somarMeses(agora, 11) ? nomeDoMes(mes).toLowerCase() : mesPorExtenso(mes);
}

/** De onde é o cartão, para guardar o desejo uma vez só, e o desejo que ele já virou. */
export interface OrigemDoCartao {
  /** `null` até a resposta acabar de chegar. */
  mensagemId: number | null;
  posicao: number;
  guardado: DesejoGuardado | undefined;
}

export function CartaoDoChat({
  cartao,
  origem,
  aoVerOAno,
}: {
  cartao: DadosDoCartao;
  origem: OrigemDoCartao;
  aoVerOAno: () => void;
}) {
  switch (cartao.tipo) {
    case 'cabe':
      return <CartaoCabe cartao={cartao} origem={origem} aoVerOAno={aoVerOAno} />;
    case 'meses':
      return <CartaoMeses meses={cartao.meses} aoVerOAno={aoVerOAno} />;
    case 'lancamentos':
      return <CartaoLancamentos cartao={cartao} />;
    case 'somas':
      return <CartaoSomas cartao={cartao} />;
    default:
      // Um cartão que esta versão da tela não conhece (o app aberto ainda é o antigo): diz, em vez de sumir.
      return <p className="fraco">Recarregue o app para ver esta resposta.</p>;
  }
}

// ---------- "cabe?" ----------

const ETIQUETA = {
  cabe: { classe: 'etq', texto: 'Cabe' },
  apertado: { classe: 'etq warn', texto: 'Aperta' },
  cabe_com_guardado: { classe: 'etq', texto: 'Cabe' },
  nao_cabe: { classe: 'etq bad', texto: 'Não cabe' },
} as const;

function CartaoCabe({
  cartao,
  origem,
  aoVerOAno,
}: {
  cartao: Cartao<'cabe'>;
  origem: OrigemDoCartao;
  aoVerOAno: () => void;
}) {
  const { resultado: r } = cartao;
  const daCompra = mesDoCartao(cartao);
  const foco = r.mes_que_aperta ?? daCompra;
  const linha = r.meses.find((m) => m.mes === foco);
  const doTitulo = r.resposta === 'apertado' ? foco : daCompra;
  const etiqueta = ETIQUETA[r.resposta];
  const primeiro = r.primeiro_mes_que_cabe;

  return (
    <div className="card cartao-chat" role="group" aria-label={`Cabe? ${cartao.descricao}`}>
      <p className="fraco">
        {cartao.descricao} · {preco(cartao)}
      </p>
      <p className="veredito">
        <span className={etiqueta.classe}>{etiqueta.texto}</span>
        {doTitulo && ` em ${em(doTitulo)}`}
        {r.guardado_necessario_centavos !== null &&
          ` usando ${formatarReais(r.guardado_necessario_centavos)} do Guardado`}
      </p>
      {linha && <p>{oQueMuda(linha)}</p>}
      {/* O cartão guardado antes desta regra não tem o `cobrir_antes`. */}
      {r.cobrir_antes && (
        <p>
          Parte da falta já vem de {em(r.cobrir_antes)}. Cubra esse mês com o Guardado primeiro e pergunte de
          novo.
        </p>
      )}
      {r.resposta === 'nao_cabe' && (
        <p>
          {primeiro ? `O primeiro mês em que cabe é ${em(primeiro)}.` : 'Nos próximos 12 meses, não cabe.'}
        </p>
      )}
      {r.resposta === 'cabe_com_guardado' && primeiro && (
        <p>Sem o Guardado, o primeiro mês em que cabe é {em(primeiro)}.</p>
      )}
      <BarrasDoCabe meses={r.meses} foco={foco} />
      <Guardar cartao={cartao} origem={origem}>
        <button type="button" className="resp" onClick={aoVerOAno}>
          Ver no ano
        </button>
      </Guardar>
    </div>
  );
}

/** O mês da compra. No cartão de crédito o pedido não diz: é o primeiro em que a compra muda a sobra. */
function mesDoCartao({ pedido, resultado: r }: Cartao<'cabe'>): Mes | undefined {
  return (
    pedido.mes ??
    r.meses.find((m) => m.livre_depois_centavos !== m.livre_antes_centavos)?.mes ??
    r.meses[0]?.mes
  );
}

function preco({ pedido, total_centavos }: Cartao<'cabe'>): string {
  const n = pedido.numero_parcelas;
  if (total_centavos !== undefined) return `${formatarReais(total_centavos)}${n > 1 ? ` em ${n}x` : ''}`;
  const parcela = formatarReais(pedido.valor_parcela_centavos);
  return n > 1 ? `${n}x de ${parcela}` : parcela;
}

/** Os dois números do servidor, o de antes e o de depois da compra, numa frase. */
function oQueMuda(m: RespostaCabeApi['meses'][number]): string {
  const { livre_antes_centavos: antes, livre_depois_centavos: depois } = m;
  if (depois >= 0) {
    return `A sobra de ${em(m.mes)} vai de ${formatarReais(antes)} para ${formatarReais(depois)}.`;
  }
  if (antes >= 0) {
    return `Em ${em(m.mes)} sobram ${formatarReais(antes)}. Com a compra, faltariam ${reaisSemSinal(depois)}.`;
  }
  return `Em ${em(m.mes)} já faltam ${reaisSemSinal(antes)}. Com a compra, faltariam ${reaisSemSinal(depois)}.`;
}

const ALTURA_MAXIMA = 40;

/** Um desenho dos 12 meses depois da compra: para cima sobra, para baixo falta. As frases acima já dizem tudo. */
function BarrasDoCabe({ meses, foco }: { meses: RespostaCabeApi['meses']; foco: Mes | undefined }) {
  const doze = meses.slice(0, 12);
  const maior = Math.max(1, ...doze.map((m) => Math.abs(m.livre_depois_centavos)));
  const altura = (v: number) => Math.max(3, Math.round((Math.abs(v) / maior) * ALTURA_MAXIMA));
  // Cada lado do zero só ocupa o que o mês mais alto dele precisa.
  const altoDe = (ms: typeof doze) => Math.max(0, ...ms.map((m) => altura(m.livre_depois_centavos)));
  const cima = altoDe(doze.filter((m) => m.livre_depois_centavos >= 0));
  const baixo = altoDe(doze.filter((m) => m.livre_depois_centavos < 0));
  return (
    <div className="mini" aria-hidden="true">
      {doze.map((m) => {
        const v = m.livre_depois_centavos;
        return (
          <span key={m.mes} className={m.mes === foco ? 'alvo' : undefined}>
            <span className="cima" style={{ height: cima }}>
              {v >= 0 && <i className={m.situacao} style={{ height: altura(v) }} />}
            </span>
            {baixo > 0 && (
              <span className="baixo" style={{ height: baixo + 5 }}>
                {v < 0 && <i className={m.situacao} style={{ height: altura(v) }} />}
              </span>
            )}
            {nomeDoMes(m.mes).charAt(0)}
          </span>
        );
      })}
    </div>
  );
}

/** "Guardar como desejo" (RF29), com o "Ver no ano" ao lado. */
function Guardar({
  cartao,
  origem,
  children,
}: {
  cartao: Cartao<'cabe'>;
  origem: OrigemDoCartao;
  children: ReactNode;
}) {
  const desejos = useMudarDesejos();
  // O toque daqui vale sobre o histórico, que ainda pode ser o de antes dele.
  const [aqui, setAqui] = useState<DesejoGuardado | null>();
  const guardado = aqui === undefined ? origem.guardado : aqui;
  const mes = cartao.resultado.primeiro_mes_que_cabe;
  const { pedido, total_centavos } = cartao;

  // O que já é um desejo não vira outro; e um cartão antigo pode apontar um mês que já passou.
  const podeGuardar =
    mes !== null && pedido.desejo_id === undefined && mes >= mesDe(hojeEmSaoPaulo(new Date()));

  const agora = mesDe(hojeEmSaoPaulo(new Date()));
  const usar = cartao.resultado.guardado_necessario_centavos;
  const mesDaCompra = mesDoCartao(cartao);
  const podeUsar =
    usar !== null && mesDaCompra !== undefined && pedido.desejo_id === undefined && mesDaCompra >= agora;

  async function guardar(noMes: Mes, usando: number | null = null) {
    const r = await desejos.guardar({
      descricao: cartao.descricao,
      mes: noMes,
      numero_parcelas: pedido.numero_parcelas,
      ...(total_centavos === undefined
        ? { valor_parcela_centavos: pedido.valor_parcela_centavos }
        : { total_centavos }),
      ...(origem.mensagemId === null
        ? {}
        : { cartao: { mensagem_id: origem.mensagemId, posicao: origem.posicao } }),
      ...(usando === null ? {} : { usar_guardado_centavos: usando }),
    });
    if (r) setAqui({ mes: noMes, operacao_id: r.operacao_id });
  }

  return (
    <>
      {guardado && (
        <Feito
          key={guardado.operacao_id}
          operacaoId={guardado.operacao_id}
          descricao={`Guardado em ${em(guardado.mes)}`}
          aoDesfazer={() => setAqui(null)}
        />
      )}
      <div className="respostas">
        {podeUsar && !guardado && (
          <button
            type="button"
            className="resp pri"
            disabled={desejos.executando || !desejos.conectado || origem.mensagemId === null}
            aria-busy={desejos.executando}
            onClick={() => void guardar(mesDaCompra, usar)}
          >
            Usar o Guardado e guardar em {em(mesDaCompra)}
          </button>
        )}
        {podeGuardar && !guardado && (
          <button
            type="button"
            className={podeUsar ? 'resp' : 'resp pri'}
            disabled={desejos.executando || !desejos.conectado || origem.mensagemId === null}
            aria-busy={desejos.executando}
            onClick={() => void guardar(mes)}
          >
            Guardar como desejo em {em(mes)}
          </button>
        )}
        {children}
      </div>
      {desejos.erro && (
        <p className="erro" role="alert">
          {Object.values(desejos.erro.campos)[0] ?? desejos.erro.mensagem}
        </p>
      )}
    </>
  );
}

// ---------- os outros cartões ----------

const sobramOuFaltam = (m: ResumoMes) =>
  m.livre_centavos < 0
    ? `faltam ${reaisSemSinal(m.livre_centavos)}`
    : `sobram ${formatarReais(m.livre_centavos)}`;

function CartaoMeses({ meses, aoVerOAno }: { meses: ResumoMes[]; aoVerOAno: () => void }) {
  const [unico, segundo] = meses;
  return (
    <div className="card cartao-chat" role="group" aria-label="Sobra dos meses">
      {unico && !segundo ? (
        <>
          <p className="veredito">
            Em {em(unico.mes)} <span className={classeDoMes(unico)}>{sobramOuFaltam(unico)}</span>
          </p>
          <Fita resumo={unico} />
        </>
      ) : (
        meses.map((m) => (
          <div key={m.mes} className="conta">
            <span>
              {em(m.mes).replace(/^./, (c) => c.toUpperCase())}
              {m.situacao === 'apertado' && <span className="selo warn">apertado</span>}
            </span>
            <span>{sobramOuFaltam(m)}</span>
          </div>
        ))
      )}
      <div className="respostas">
        <button type="button" className="resp" onClick={aoVerOAno}>
          Ver no ano
        </button>
      </div>
    </div>
  );
}

/** O risco da etiqueta: verde no mês que cabe, âmbar no apertado, cinza no que falta. */
export function classeDoMes(m: ResumoMes): string {
  return m.livre_centavos < 0 ? 'etq bad' : m.situacao === 'apertado' ? 'etq warn' : 'etq';
}

function CartaoLancamentos({ cartao }: { cartao: Cartao<'lancamentos'> }) {
  return (
    <div className="card cartao-chat" role="group" aria-label="Lançamentos encontrados">
      {cartao.itens.map((l) => (
        <div key={l.id} className="conta">
          <span>
            {l.descricao}
            <small>{detalheDoLancamento(l)}</small>
          </span>
          <span>
            {l.sentido === 'entra' && '+ '}
            {formatarReais(l.valor_centavos)}
          </span>
        </div>
      ))}
      {cartao.ha_mais && <p className="fraco">Há mais na aba Lançamentos.</p>}
    </div>
  );
}

const detalheDoLancamento = (l: Lancamento) =>
  l.estado === 'interpretado' ? diaEMes(l.data) : `${diaEMes(l.data)} · não conta`;

function CartaoSomas({ cartao }: { cartao: Cartao<'somas'> }) {
  const porMes = cartao.agrupar === 'mes';
  return (
    <div
      className="card cartao-chat"
      role="group"
      aria-label={porMes ? 'Gastos por mês' : 'Gastos por categoria'}
    >
      <p className="fraco">{porMes ? 'Gastos por mês' : 'Gastos por categoria'}</p>
      {cartao.grupos.map((g) => (
        <div key={g.rotulo} className="conta">
          <span>{porMes ? mesPorExtenso(g.rotulo).replace(/^./, (c) => c.toUpperCase()) : g.rotulo}</span>
          <span>{formatarReais(g.total_centavos)}</span>
        </div>
      ))}
    </div>
  );
}
