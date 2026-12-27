// A folha de uma conta futura (RF15, RN12; docs/api.md, blocos 4 e 5): o IPVA, a matrícula. "Paguei", Editar e
// Excluir, com Desfazer. Abre pela linha do Seu ano e por Ajustes.
import { formatarReais, hojeEmSaoPaulo } from '@appfinanceiro/core';
import { useEffect, useState } from 'react';
import { useComando, type RespostaDeMudanca } from '../comando';
import { useAvisar } from '../componentes/Aviso';
import { ErroDaLeitura } from '../componentes/ErroDaLeitura';
import { Folha } from '../componentes/Folha';
import { Campo, Formulario, lerValor, texto } from '../componentes/Formulario';
import { ComRascunho } from '../componentes/Rascunho';
import { Voltar } from '../componentes/Voltar';
import type { FormaPagamento } from '../desejos-e-dividas';
import { diaEMes, mesPorExtenso } from '../formatar';
import { useContasFuturas, type ContaFutura } from '../leituras';
import { CabDaFolha } from './Cartoes';
import { noCampo } from './edicao';
import { FormContaFutura } from './Novo';
import { CampoCartao, CampoForma } from './Pagamento';
import type { QualPrevisao } from './Previsao';

export interface QualFutura {
  tipo: 'conta_futura';
  id: number;
  nome: string;
}

/** O que uma linha do mês, ou da lista em Ajustes, pode abrir. */
export type QualLinha = QualPrevisao | QualFutura;

/** "R$ 900 · vence em 15 de março de 2027". */
export function detalheDaFutura(c: ContaFutura): string {
  const quando = `${Number(c.vencimento.slice(8))} de ${mesPorExtenso(c.vencimento.slice(0, 7))}`;
  return `${formatarReais(c.valor_centavos)} · ${c.paga ? 'paga' : `vence em ${quando}`}`;
}

type AoTerminar = (texto: string, operacaoId: number) => void;

export function FolhaDaFutura({ id, nome, aoFechar }: { id: number; nome: string; aoFechar: () => void }) {
  const lista = useContasFuturas();
  const conta = lista.data?.find((c) => c.id === id);
  // Saiu da lista com a folha aberta (outro aparelho, Desfazer): fecha, como na folha da previsão.
  const sumiu = lista.data !== undefined && !lista.isError && lista.fetchStatus === 'idle' && !conta;
  useEffect(() => {
    if (sumiu) aoFechar();
  }, [sumiu, aoFechar]);

  const [passo, setPasso] = useState<'ver' | 'editar' | 'pagar'>('ver');
  const comando = useComando(['mes', 'contas-futuras']);
  const avisar = useAvisar();
  const desligado = comando.executando || !comando.conectado;
  const titulo = conta?.descricao ?? nome;

  function pronto(textoDoAviso: string, operacaoId: number) {
    aoFechar();
    avisar({ texto: textoDoAviso, operacaoId });
  }

  async function excluir() {
    const r = await comando.executar<RespostaDeMudanca>('DELETE', `/api/v1/contas-futuras/${id}`);
    if (r) pronto(`${titulo}: conta futura excluída`, r.operacao_id);
  }

  return (
    <Folha rotulo={titulo} aoFechar={aoFechar} focar={conta && passo}>
      {passo !== 'ver' && <Voltar aoVoltar={() => setPasso('ver')} />}
      <CabDaFolha titulo={passo === 'editar' ? `Editar ${titulo}` : titulo} aoFechar={aoFechar} />
      {!conta &&
        (lista.isError ? (
          <ErroDaLeitura erro={lista.error} aoTentar={() => void lista.refetch()} />
        ) : lista.fetchStatus === 'paused' ? (
          <p>Sem conexão, e este cadastro ainda não foi aberto neste aparelho.</p>
        ) : (
          <div aria-busy="true">
            <span className="so-leitor">Carregando…</span>
            <div className="esq" style={{ height: 42 }} />
          </div>
        ))}
      {conta && passo === 'editar' && (
        <>
          {conta.paga && <p className="sub">O que já foi pago não muda.</p>}
          <ComRascunho nome="conta-futura" registro={conta}>
            <FormContaFutura
              conta={conta}
              aoSalvar={(r) => pronto('Conta futura salva', r.operacao_id)}
              semMudanca={aoFechar}
            />
          </ComRascunho>
        </>
      )}
      {conta && passo === 'pagar' && <FormPagamento conta={conta} aoTerminar={pronto} />}
      {conta && passo === 'ver' && (
        <>
          <p className="sub">{detalheDaFutura(conta)}</p>
          {conta.paga ? (
            <p>Para corrigir o que foi pago, vá em Lançamentos.</p>
          ) : (
            <button type="button" className="btn" disabled={desligado} onClick={() => setPasso('pagar')}>
              Paguei
            </button>
          )}
          <button type="button" className="btn sec" disabled={desligado} onClick={() => setPasso('editar')}>
            Editar
          </button>
          <button
            type="button"
            className="btn link"
            disabled={desligado}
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
          {!comando.conectado && (
            <p className="fraco">Sem conexão. Dá para mudar quando a internet voltar.</p>
          )}
        </>
      )}
    </Folha>
  );
}

/** "Paguei": cria o lançamento ligado. Conta no mês em que o dinheiro saiu, e não no do vencimento (RN12). */
function FormPagamento({ conta, aoTerminar }: { conta: ContaFutura; aoTerminar: AoTerminar }) {
  const comando = useComando(['mes', 'lancamentos', 'contas-futuras', 'revisao']);
  const [forma, setForma] = useState<FormaPagamento>('pix');
  const noCartao = forma === 'cartao';

  async function aoEnviar(form: HTMLFormElement) {
    const campos: Record<string, string> = {};
    const valor = lerValor(texto(form, 'valor'), campos);
    const data = texto(form, 'data');
    if (!data) campos.data = 'Escolha a data.';
    const cartao = noCartao ? Number(texto(form, 'cartao_id')) : 0;
    if (noCartao && !cartao) campos.cartao_id = 'Escolha o cartão.';
    if (Object.keys(campos).length > 0 || valor === null) return comando.recusar(campos);
    const r = await comando.executar<RespostaDeMudanca>('POST', '/api/v1/baixas', {
      tipo: 'conta_futura',
      id: conta.id,
      valor_centavos: valor,
      data,
      forma_pagamento: forma,
      ...(cartao ? { cartao_id: cartao } : {}),
    });
    if (r) aoTerminar(`${conta.descricao}: marcada como paga`, r.operacao_id);
  }

  return (
    <Formulario comando={comando} botao="Marcar como paga" aoEnviar={(f) => void aoEnviar(f)}>
      <p className="sub">Conta no mês em que o dinheiro saiu.</p>
      <div className="duas">
        <Campo rotulo="Valor (R$)" nome="valor_centavos" comando={comando}>
          <input
            name="valor"
            inputMode="decimal"
            autoComplete="off"
            defaultValue={noCampo(conta.valor_centavos)}
          />
        </Campo>
        <Campo rotulo="Data" nome="data" comando={comando}>
          <input name="data" type="date" defaultValue={hojeEmSaoPaulo(new Date())} />
        </Campo>
      </div>
      <CampoForma comando={comando} forma={forma} aoMudar={setForma} />
      {noCartao && <CampoCartao comando={comando} />}
      <p className="fraco">
        Já veio do banco? Em Lançamentos, toque nele e ligue à conta futura, para não contar duas vezes.
      </p>
    </Formulario>
  );
}

/** Liga um gasto que já existe à conta futura escolhida. Fica com o valor e a data dele (RN12). */
export function LigarAFutura({
  lancamentoId,
  contas,
  aoFechar,
}: {
  lancamentoId: number;
  contas: ContaFutura[];
  aoFechar: () => void;
}) {
  const comando = useComando(['mes', 'lancamentos', 'contas-futuras', 'revisao']);
  const avisar = useAvisar();

  async function ligar(c: ContaFutura) {
    const r = await comando.executar<RespostaDeMudanca>('POST', '/api/v1/baixas', {
      tipo: 'conta_futura',
      id: c.id,
      lancamento_id: lancamentoId,
    });
    if (!r) return;
    aoFechar();
    avisar({ texto: `Ligado à conta futura ${c.descricao}`, operacaoId: r.operacao_id });
  }

  return (
    <>
      <div className="card menu">
        {contas.map((c) => (
          <button
            key={c.id}
            type="button"
            className="linha-m"
            disabled={comando.executando || !comando.conectado}
            onClick={() => void ligar(c)}
          >
            <span className="t">
              {c.descricao}
              <small>vence em {diaEMes(c.vencimento)}</small>
            </span>
            <span className="n">{formatarReais(c.valor_centavos)}</span>
          </button>
        ))}
      </div>
      <p className="fraco">Ligado, ele conta como essa conta, e não no dia a dia.</p>
      {comando.erro && (
        <p className="erro" role="alert">
          {comando.erro.mensagem}
        </p>
      )}
    </>
  );
}
