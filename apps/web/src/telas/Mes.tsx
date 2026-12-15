// A tela do mês: o livre, a fita e as linhas do GET /api/v1/meses/{mes} (RF20, RN02–RN05, RN13, RN14).
// Todo número vem pronto do servidor (packages/core); aqui só se formata.
import {
  formatarReais,
  hojeEmSaoPaulo,
  mesDe,
  type DetalheMes,
  type LinhaMes,
  type Mes as TipoMes,
  type Situacao,
} from '@appfinanceiro/core';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { pedir } from '../api';
import { Aviso, type DadosDoAviso } from '../componentes/Aviso';
import { Fita } from '../componentes/Fita';
import { SemConexao } from '../componentes/SemConexao';
import { mensagemDe } from '../consultas';
import { nomeDoMes, reaisSemSinal } from '../formatar';
import { ICONE, Icone, Novo } from './Novo';

const SELO: Record<Situacao, { classe: string; texto: string }> = {
  cabe: { classe: 'selo', texto: 'cabe' },
  apertado: { classe: 'selo warn', texto: 'apertado' },
  negativo: { classe: 'selo bad', texto: 'ajustar' },
};

export function Mes() {
  const mes = mesDe(hojeEmSaoPaulo(new Date()));
  const detalhe = useQuery({
    queryKey: ['mes', mes],
    queryFn: () => pedir<DetalheMes>('GET', `/api/v1/meses/${mes}`),
  });
  const [novoAberto, setNovoAberto] = useState(false);
  const [aviso, setAviso] = useState<DadosDoAviso | null>(null);

  // A folha "Novo" entra no histórico: o "voltar" do Android ou do navegador fecha a folha, em vez de
  // sair do app. Fechar pela tela (Fechar, Esc, véu, salvar) também volta uma casa no histórico.
  // Já pediu para voltar e o popstate ainda não chegou: um segundo toque não volta outra casa (sairia do app).
  const voltando = useRef(false);
  useEffect(() => {
    const aoVoltar = () => {
      voltando.current = false;
      setNovoAberto(false);
    };
    window.addEventListener('popstate', aoVoltar);
    return () => window.removeEventListener('popstate', aoVoltar);
  }, []);
  const fecharNovo = useCallback(() => {
    if (voltando.current) return;
    if ((window.history.state as { novo?: boolean } | null)?.novo) {
      voltando.current = true;
      window.history.back();
    } else setNovoAberto(false);
  }, []);
  const abrirNovo = () => {
    window.history.pushState({ novo: true }, '');
    setNovoAberto(true);
  };

  return (
    <main className="app">
      <SemConexao />
      <div className="cab">
        <div>
          <h1>{nomeDoMes(mes)}</h1>
          <p className="sub">{mes.slice(0, 4)} · o que sobra no mês</p>
        </div>
        <button type="button" className="btn-p" onClick={abrirNovo}>
          <Icone d="M12 5v14M5 12h14" />
          Novo
        </button>
      </div>

      {detalhe.data ? (
        <>
          {detalhe.isError && (
            <p className="erro" role="alert">
              {mensagemDe(detalhe.error)}
            </p>
          )}
          <Conteudo detalhe={detalhe.data} mes={mes} aoCadastrar={abrirNovo} />
        </>
      ) : detalhe.isError ? (
        <div className="card estado" role="alert">
          <p>{mensagemDe(detalhe.error)}</p>
          <button type="button" className="btn sec" onClick={() => void detalhe.refetch()}>
            Tentar de novo
          </button>
        </div>
      ) : detalhe.fetchStatus === 'paused' ? (
        <div className="card estado">
          <p>Sem conexão, e ainda não há dados guardados neste aparelho. Abra com internet uma vez.</p>
        </div>
      ) : (
        <Carregando />
      )}

      {novoAberto && (
        <Novo aoFechar={fecharNovo} aoSalvar={(texto, operacaoId) => setAviso({ texto, operacaoId })} />
      )}
      <Aviso aviso={aviso} aoMudar={setAviso} />
    </main>
  );
}

function Conteudo({
  detalhe,
  mes,
  aoCadastrar,
}: {
  detalhe: DetalheMes;
  mes: TipoMes;
  aoCadastrar: () => void;
}) {
  const temCadastro = detalhe.linhas.some((l) => l.tipo === 'entrada' || l.tipo === 'conta_fixa');
  if (!temCadastro) {
    return (
      <div className="card estado">
        <p>Cadastre o salário e as contas fixas para ver a sobra do mês.</p>
        <button type="button" className="btn" onClick={aoCadastrar}>
          Cadastrar
        </button>
      </div>
    );
  }

  const selo = SELO[detalhe.situacao];
  const falta = detalhe.livre_centavos < 0;
  const nome = nomeDoMes(mes).toLowerCase();

  return (
    <>
      <section className="card foco" aria-label="Sobra do mês">
        <div className="foco-cab">
          <h2>Sobra</h2>
          <span className="tag">este mês</span>
          <span className={selo.classe}>{selo.texto}</span>
        </div>
        <p className="grande">{reaisSemSinal(detalhe.livre_centavos)}</p>
        <p className="rot">{falta ? 'faltam neste mês' : 'livres depois das contas'}</p>
        <Fita resumo={detalhe} />
        <details>
          <summary>Ver a conta de {nome}</summary>
          <LinhaDaConta
            rotulo="Entra (o que é certo)"
            valor={formatarReais(detalhe.entradas_certas_centavos)}
          />
          <LinhaDaConta rotulo="Contas fixas" valor={saida(detalhe.fixas_centavos)} />
          {detalhe.parcelas_centavos > 0 && (
            <LinhaDaConta rotulo="Parcelas" valor={saida(detalhe.parcelas_centavos)} />
          )}
          {detalhe.futuras_centavos > 0 && (
            <LinhaDaConta rotulo="Contas futuras" valor={saida(detalhe.futuras_centavos)} />
          )}
          <LinhaDaConta rotulo="Dia a dia" valor={saida(detalhe.dia_a_dia_centavos)} />
          {detalhe.desejos_centavos > 0 && (
            <LinhaDaConta rotulo="Desejos" valor={saida(detalhe.desejos_centavos)} />
          )}
          {detalhe.buraco_anterior_centavos < 0 && (
            <LinhaDaConta rotulo="Faltou no mês anterior" valor={saida(detalhe.buraco_anterior_centavos)} />
          )}
          <p className="fraco conta-nota">
            {falta
              ? `Falta: ${reaisSemSinal(detalhe.livre_centavos)}.`
              : `Livre: ${formatarReais(detalhe.livre_centavos)}. Abaixo de ${formatarReais(detalhe.folga_centavos)}, o mês fica apertado.`}
          </p>
        </details>
      </section>

      <h2>Linha a linha</h2>
      <div className="card lista">
        {detalhe.linhas.map((linha, i) => (
          <Linha key={`${linha.tipo}-${linha.ligado_a ?? i}`} linha={linha} />
        ))}
      </div>
    </>
  );
}

function saida(c: number): string {
  return `− ${reaisSemSinal(c)}`;
}

function LinhaDaConta({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className="conta">
      <span>{rotulo}</span>
      <span>{valor}</span>
    </div>
  );
}

function Linha({ linha }: { linha: LinhaMes }) {
  const { detalhe, selo, destaque } = descrever(linha);
  const entra = linha.tipo === 'entrada';
  const valor =
    linha.tipo === 'dia_a_dia' ? linha.previsto_centavos : (linha.real_centavos ?? linha.previsto_centavos);
  const icone = entra ? ICONE.entra : linha.tipo === 'conta_fixa' ? ICONE.cal : ICONE.sacola;
  return (
    <div className="item">
      <span className={entra ? 'ico ent' : 'ico'}>
        <Icone d={icone} tamanho={20} />
      </span>
      <span className="txt">
        <b>{linha.descricao}</b>
        <small>{detalhe}</small>
      </span>
      <span className="val">
        {/* Entrada incerta não conta na sobra (RN05): fica sem o verde de "entrou". */}
        <b className={entra && linha.estado !== 'incerto' ? 'pos' : undefined}>
          {entra ? formatarReais(valor) : saida(valor)}
        </b>
        {selo && <span className={destaque ? 'selo warn' : 'selo neu'}>{selo}</span>}
      </span>
    </div>
  );
}

// O texto de cada linha, pela situação que o servidor mandou. Sem culpa: "ainda não", nunca "atrasou".
// Conta fixa que passou do vencimento ganha o selo âmbar "venceu", o mesmo do protótipo para o que vence.
function descrever(linha: LinhaMes): { detalhe: string; selo: string | null; destaque?: boolean } {
  if (linha.tipo === 'dia_a_dia') {
    return linha.real_centavos === null
      ? { detalhe: 'Reservado para o mês', selo: null }
      : { detalhe: `${formatarReais(linha.real_centavos)} gastos até agora`, selo: null };
  }
  const entrada = linha.tipo === 'entrada';
  switch (linha.estado as string) {
    case 'real':
      return { detalhe: entrada ? 'Recebida' : 'Paga', selo: null };
    case 'atrasado':
      return entrada
        ? { detalhe: 'Ainda não caiu', selo: 'a receber' }
        : { detalhe: 'Já venceu, ainda não paga', selo: 'venceu', destaque: true };
    case 'incerto':
      return { detalhe: 'Incerta, só conta quando cair', selo: 'incerta' };
    case 'a_receber':
      return { detalhe: 'A receber', selo: 'a receber' };
    default:
      return { detalhe: entrada ? 'Prevista' : 'Ainda não paga', selo: entrada ? null : 'a pagar' };
  }
}

function Carregando() {
  return (
    <div className="card foco" aria-busy="true">
      <span className="so-leitor">Carregando o mês…</span>
      <div className="esq" style={{ height: 22, width: '40%' }} />
      <div className="esq" style={{ height: 46, width: '55%', marginTop: 14 }} />
      <div className="esq" style={{ height: 8, marginTop: 18 }} />
    </div>
  );
}
