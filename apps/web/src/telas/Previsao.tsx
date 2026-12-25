// A folha de uma entrada ou conta fixa num mês (RF01, RF03, RF06, RF07; docs/api.md, blocos 4 e 5): "Recebi" ou
// "Paguei", Editar, Excluir e, na entrada, "Não vai vir neste mês" e "Vem em outra data". Abre pela linha do Seu ano e por Ajustes.
import { fixaAtiva, formatarReais, hojeEmSaoPaulo, type LinhaMes, type Mes } from '@appfinanceiro/core';
import { useEffect, useState, type ReactNode } from 'react';
import { useComando, type RespostaDeMudanca } from '../comando';
import { useAvisar } from '../componentes/Aviso';
import { ErroDaLeitura } from '../componentes/ErroDaLeitura';
import { Folha } from '../componentes/Folha';
import { Campo, Formulario, lerValor, texto } from '../componentes/Formulario';
import { ComRascunho } from '../componentes/Rascunho';
import { Voltar } from '../componentes/Voltar';
import { mensagemDe } from '../consultas';
import type { FormaPagamento } from '../desejos-e-dividas';
import { diaEMes, mesComoTitulo, mesNaFrase, mesPorExtenso } from '../formatar';
import { useContasFixas, useEntradas, useMes, type ContaFixa, type Entrada } from '../leituras';
import { CabDaFolha } from './Cartoes';
import { noCampo } from './edicao';
import { FormContaFixa, FormEntrada } from './Novo';
import { CampoCartao, CampoForma } from './Pagamento';

type Previsao = { tipo: 'entrada'; item: Entrada } | { tipo: 'conta_fixa'; item: ContaFixa };

/** Qual previsão a folha mostra. O nome já vem de quem abre: a folha tem título antes de os dados chegarem. */
export interface QualPrevisao {
  tipo: Previsao['tipo'];
  id: number;
  nome: string;
}

const TEXTOS = {
  entrada: {
    recurso: 'entradas',
    botao: 'Recebi',
    marcar: 'Marcar como recebida',
    marcada: 'marcada como recebida',
    feita: 'recebida',
    pendente: 'ainda não caiu',
    naoMuda: 'O que já foi recebido não muda.',
    continua: 'O que já foi recebido continua em Lançamentos.',
    salva: 'Entrada salva',
    excluida: 'entrada excluída',
  },
  conta_fixa: {
    recurso: 'contas-fixas',
    botao: 'Paguei',
    marcar: 'Marcar como paga',
    marcada: 'marcada como paga',
    feita: 'paga',
    pendente: 'ainda não paga',
    naoMuda: 'O que já foi pago não muda.',
    continua: 'O que já foi pago continua em Lançamentos.',
    salva: 'Conta fixa salva',
    excluida: 'conta fixa excluída',
  },
} as const;

/** "R$ 3.000 · cai do dia 1 ao 5" ou "R$ 1.580 · vence dia 10". */
export function detalheDaEntrada(e: Entrada): string {
  const janela =
    e.dia_inicio === null || e.dia_fim === null
      ? null
      : e.dia_inicio === e.dia_fim
        ? `cai no dia ${e.dia_inicio}`
        : `cai do dia ${e.dia_inicio} ao ${e.dia_fim}`;
  return [
    formatarReais(e.valor_centavos),
    janela,
    e.mes && `só em ${mesPorExtenso(e.mes)}`,
    e.certeza === 'incerta' && 'incerta',
  ]
    .filter(Boolean)
    .join(' · ');
}

export function detalheDaConta(c: ContaFixa): string {
  return [
    formatarReais(c.valor_centavos),
    `vence dia ${c.dia_vencimento}`,
    c.valor_varia === 1 && 'o valor varia',
  ]
    .filter(Boolean)
    .join(' · ');
}

type Passo = 'ver' | 'baixa' | 'data' | 'editar' | 'excluir';

export function FolhaDaPrevisao({
  qual,
  mes,
  aoFechar,
}: {
  qual: QualPrevisao;
  mes: Mes;
  aoFechar: () => void;
}) {
  const { tipo, id } = qual;
  const entradas = useEntradas();
  const contas = useContasFixas();
  const lista = tipo === 'entrada' ? entradas : contas;
  const entrada = entradas.data?.find((e) => e.id === id);
  const conta = contas.data?.find((c) => c.id === id);
  const previsao: Previsao | null =
    tipo === 'entrada' ? (entrada ? { tipo, item: entrada } : null) : conta ? { tipo, item: conta } : null;
  // Saiu da lista com a folha aberta (outro aparelho, Desfazer): a folha fecha de verdade, para a casa dela não ficar
  // no histórico. Só com a leitura terminada: a lista guardada pode ser de antes do cadastro.
  const sumiu = lista.data !== undefined && !lista.isError && lista.fetchStatus === 'idle' && !previsao;
  useEffect(() => {
    if (sumiu) aoFechar();
  }, [sumiu, aoFechar]);

  const [passo, setPasso] = useState<Passo>('ver');
  const avisar = useAvisar();
  const t = TEXTOS[tipo];
  const nome = previsao?.item.nome ?? qual.nome;
  const titulo = {
    ver: nome,
    baixa: nome,
    data: nome,
    editar: `Editar ${nome}`,
    excluir: `Excluir ${nome}?`,
  };

  function pronto(textoDoAviso: string, operacaoId: number) {
    aoFechar();
    avisar({ texto: textoDoAviso, operacaoId });
  }
  const aoCorrigir = {
    aoSalvar: (r: RespostaDeMudanca) => pronto(t.salva, r.operacao_id),
    semMudanca: aoFechar,
  };

  return (
    <Folha rotulo={nome} aoFechar={aoFechar} focar={previsao && passo}>
      {passo !== 'ver' && <Voltar aoVoltar={() => setPasso('ver')} />}
      <CabDaFolha titulo={titulo[passo]} aoFechar={aoFechar} />
      {!previsao && <SemDados lista={lista} />}
      {previsao && passo === 'ver' && (
        <Ver previsao={previsao} mes={mes} aoIrPara={setPasso} aoTerminar={pronto} />
      )}
      {previsao && passo === 'baixa' && <FormBaixa previsao={previsao} mes={mes} aoTerminar={pronto} />}
      {previsao?.tipo === 'entrada' && passo === 'data' && (
        <FormDataNova entrada={previsao.item} mes={mes} aoTerminar={pronto} />
      )}
      {previsao && passo === 'editar' && (
        <>
          <p className="sub">{t.naoMuda}</p>
          {previsao.tipo === 'entrada' ? (
            <ComRascunho nome="entrada" registro={previsao.item}>
              <FormEntrada entrada={previsao.item} {...aoCorrigir} />
            </ComRascunho>
          ) : (
            <ComRascunho nome="conta-fixa" registro={previsao.item}>
              <FormContaFixa conta={previsao.item} {...aoCorrigir} />
            </ComRascunho>
          )}
        </>
      )}
      {previsao && passo === 'excluir' && (
        <Excluir previsao={previsao} aoFicar={() => setPasso('ver')} aoTerminar={pronto} />
      )}
    </Folha>
  );
}

function SemDados({ lista }: { lista: ReturnType<typeof useEntradas> | ReturnType<typeof useContasFixas> }) {
  if (lista.isError) return <ErroDaLeitura erro={lista.error} aoTentar={() => void lista.refetch()} />;
  if (lista.fetchStatus === 'paused') {
    return <p>Sem conexão, e este cadastro ainda não foi aberto neste aparelho.</p>;
  }
  return (
    <div aria-busy="true">
      <span className="so-leitor">Carregando…</span>
      <div className="esq" style={{ height: 42 }} />
    </div>
  );
}

type AoTerminar = (texto: string, operacaoId: number) => void;

function Ver({
  previsao,
  mes,
  aoIrPara,
  aoTerminar,
}: {
  previsao: Previsao;
  mes: Mes;
  aoIrPara: (passo: Passo) => void;
  aoTerminar: AoTerminar;
}) {
  const { tipo, item } = previsao;
  const t = TEXTOS[tipo];
  const hoje = hojeEmSaoPaulo(new Date());
  const comando = useComando(['mes', t.recurso, 'revisao']);
  const desligado = comando.executando || !comando.conectado;
  const detalhe = useMes(mes);
  const linha = detalhe.data?.linhas.find((l) => l.tipo === tipo && l.ligado_a === item.id);
  const naoVem =
    previsao.tipo === 'entrada' && linha?.estado !== 'real'
      ? previsao.item.excecoes.find((e) => e.mes === mes && e.tipo === 'nao_vai_vir')
      : undefined;
  const novaData =
    previsao.tipo === 'entrada' && linha?.estado !== 'real'
      ? previsao.item.excecoes.find((e) => e.mes === mes)?.data_nova
      : undefined;
  // "Chegou um lançamento parecido" (RN03): marcar aqui contaria o mesmo dinheiro duas vezes.
  const pendente = linha !== undefined && !naoVem && linha.estado !== 'real' && linha.estado !== 'a_conferir';

  const pausada = previsao.tipo === 'conta_fixa' && !fixaAtiva(previsao.item, mes);

  /** "Pausar" e "Reativar", do mês da folha em diante (RF68, RN24). */
  async function mudarStatus() {
    const r = await comando.executar<RespostaDeMudanca>(
      'POST',
      `/api/v1/contas-fixas/${item.id}/${pausada ? 'reativar' : 'pausar'}`,
      { desde_mes: mes },
    );
    if (r)
      aoTerminar(
        `${item.nome}: ${pausada ? 'ativa' : 'pausada'} a partir de ${mesNaFrase(mes, hoje)}`,
        r.operacao_id,
      );
  }

  /** "Não vai vir neste mês" e a volta (RF06, RN05). */
  async function marcar() {
    const excecoes = `/api/v1/entradas/${item.id}/excecoes`;
    const r = naoVem
      ? await comando.executar<RespostaDeMudanca>('DELETE', `${excecoes}/${naoVem.id}`)
      : await comando.executar<RespostaDeMudanca>('POST', excecoes, { mes, tipo: 'nao_vai_vir' });
    if (r)
      aoTerminar(`${item.nome}: ${naoVem ? 'vem' : 'não vem'} em ${mesNaFrase(mes, hoje)}`, r.operacao_id);
  }

  return (
    <>
      <p className="sub">
        {previsao.tipo === 'entrada' ? detalheDaEntrada(previsao.item) : detalheDaConta(previsao.item)}
      </p>
      {detalhe.data ? (
        <p>
          <b>{mesComoTitulo(mes, hoje)}:</b>{' '}
          {naoVem
            ? 'não vem. Está fora da conta do mês.'
            : novaData
              ? `vem em ${diaEMes(novaData)}.`
              : pausada && !linha
                ? 'pausada. Está fora da conta do mês.'
                : situacao(tipo, linha)}
        </p>
      ) : (
        detalhe.isError && <p className="erro">{mensagemDe(detalhe.error)}</p>
      )}
      {pendente && (
        <button type="button" className="btn" disabled={desligado} onClick={() => aoIrPara('baixa')}>
          {t.botao}
        </button>
      )}
      <button type="button" className="btn sec" disabled={desligado} onClick={() => aoIrPara('editar')}>
        Editar
      </button>
      {tipo === 'entrada' && (pendente || naoVem) && (
        <button
          type="button"
          className="btn sec"
          disabled={desligado}
          aria-busy={comando.executando}
          onClick={() => void marcar()}
        >
          {naoVem ? 'Vai vir neste mês' : 'Não vai vir neste mês'}
        </button>
      )}
      {tipo === 'entrada' && pendente && (
        <button type="button" className="btn sec" disabled={desligado} onClick={() => aoIrPara('data')}>
          Vem em outra data
        </button>
      )}
      {tipo === 'conta_fixa' && (
        <button
          type="button"
          className="btn sec"
          disabled={desligado}
          aria-busy={comando.executando}
          onClick={() => void mudarStatus()}
        >
          {pausada ? 'Reativar' : 'Pausar'}
        </button>
      )}
      <button type="button" className="btn link" disabled={desligado} onClick={() => aoIrPara('excluir')}>
        Excluir
      </button>
      <Problema comando={comando} />
    </>
  );
}

function situacao(tipo: Previsao['tipo'], linha: LinhaMes | undefined): string {
  if (!linha) return 'fora da conta do mês.';
  const t = TEXTOS[tipo];
  switch (linha.estado) {
    case 'real':
      return `${t.feita}, ${formatarReais(linha.real_centavos ?? linha.previsto_centavos)}. Para corrigir, vá em Lançamentos.`;
    case 'a_conferir':
      return 'chegou um lançamento parecido. Responda na revisão do dia, no Chat.';
    case 'incerto':
      return 'incerta, só conta quando cair.';
    default:
      return `${t.pendente}.`;
  }
}

/** "Recebi" e "Paguei" (RF03): cria o lançamento ligado, no mês da folha, mesmo com a data em outro (RN06). */
function FormBaixa({
  previsao: { tipo, item },
  mes,
  aoTerminar,
}: {
  previsao: Previsao;
  mes: Mes;
  aoTerminar: AoTerminar;
}) {
  const comando = useComando(['mes', 'lancamentos', 'revisao']);
  const [forma, setForma] = useState<FormaPagamento>('pix');
  const hoje = hojeEmSaoPaulo(new Date());
  const t = TEXTOS[tipo];
  const saida = tipo === 'conta_fixa';
  const noCartao = saida && forma === 'cartao';

  async function aoEnviar(form: HTMLFormElement) {
    const campos: Record<string, string> = {};
    const valor = lerValor(texto(form, 'valor'), campos);
    const data = texto(form, 'data');
    if (!data) campos.data = 'Escolha a data.';
    const cartao = noCartao ? Number(texto(form, 'cartao_id')) : 0;
    if (noCartao && !cartao) campos.cartao_id = 'Escolha o cartão.';
    if (Object.keys(campos).length > 0 || valor === null) return comando.recusar(campos);

    const r = await comando.executar<RespostaDeMudanca>('POST', '/api/v1/baixas', {
      tipo,
      id: item.id,
      mes,
      valor_centavos: valor,
      data,
      ...(saida ? { forma_pagamento: forma } : {}),
      ...(cartao ? { cartao_id: cartao } : {}),
    });
    if (r) aoTerminar(`${item.nome}: ${t.marcada}`, r.operacao_id);
  }

  return (
    <Formulario comando={comando} botao={t.marcar} aoEnviar={(f) => void aoEnviar(f)}>
      <p className="sub">Conta em {mesNaFrase(mes, hoje)}, mesmo com a data em outro mês.</p>
      <div className="duas">
        <Campo rotulo="Valor (R$)" nome="valor_centavos" comando={comando}>
          <input
            name="valor"
            inputMode="decimal"
            autoComplete="off"
            defaultValue={noCampo(item.valor_centavos)}
          />
        </Campo>
        <Campo rotulo="Data" nome="data" comando={comando}>
          <input name="data" type="date" defaultValue={hoje} />
        </Campo>
      </div>
      {saida && <CampoForma comando={comando} forma={forma} aoMudar={setForma} />}
      {noCartao && <CampoCartao comando={comando} />}
    </Formulario>
  );
}

/** A data nova da entrada que atrasou (RF06, RN05): continua na conta do mês e deixa de aparecer atrasada. */
function FormDataNova({ entrada, mes, aoTerminar }: { entrada: Entrada; mes: Mes; aoTerminar: AoTerminar }) {
  const comando = useComando(['mes', 'entradas', 'revisao']);
  const hoje = hojeEmSaoPaulo(new Date());

  async function aoEnviar(form: HTMLFormElement) {
    const data = texto(form, 'data_nova');
    if (!data) return comando.recusar({ data_nova: 'Escolha a data.' });
    const r = await comando.executar<RespostaDeMudanca>('POST', `/api/v1/entradas/${entrada.id}/excecoes`, {
      mes,
      tipo: 'data_nova',
      data_nova: data,
    });
    if (r) aoTerminar(`${entrada.nome}: vem em ${diaEMes(data)}`, r.operacao_id);
  }

  return (
    <Formulario comando={comando} botao="Salvar a data" aoEnviar={(f) => void aoEnviar(f)}>
      <p className="sub">Só em {mesNaFrase(mes, hoje)}. Continua na conta desse mês.</p>
      <Campo rotulo="Quando vem" nome="data_nova" comando={comando}>
        <input name="data_nova" type="date" min={`${mes}-01`} />
      </Campo>
    </Formulario>
  );
}

function Excluir({
  previsao: { tipo, item },
  aoFicar,
  aoTerminar,
}: {
  previsao: Previsao;
  aoFicar: () => void;
  aoTerminar: AoTerminar;
}) {
  const t = TEXTOS[tipo];
  const comando = useComando(['mes', t.recurso]);

  async function excluir() {
    const r = await comando.executar<RespostaDeMudanca>('DELETE', `/api/v1/${t.recurso}/${item.id}`);
    if (r) aoTerminar(`${item.nome}: ${t.excluida}`, r.operacao_id);
  }

  return (
    <>
      {/* O foco começa na explicação, e não no botão: um Enter repetido não exclui. */}
      <p className="sub" tabIndex={-1} data-foco>
        Sai da conta de todos os meses. {t.continua}
      </p>
      <button
        type="button"
        className="btn"
        disabled={comando.executando || !comando.conectado}
        aria-busy={comando.executando}
        onClick={() => void excluir()}
      >
        Excluir
      </button>
      <button type="button" className="btn link" onClick={aoFicar}>
        Não excluir
      </button>
      <Problema comando={comando} />
    </>
  );
}

function Problema({ comando }: { comando: ReturnType<typeof useComando> }): ReactNode {
  return (
    <>
      {comando.erro && (
        <p className="erro" role="alert">
          {comando.erro.mensagem}
        </p>
      )}
      {!comando.conectado && <p className="fraco">Sem conexão. Dá para mudar quando a internet voltar.</p>}
    </>
  );
}
