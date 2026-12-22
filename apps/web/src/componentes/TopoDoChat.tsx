// O topo do Chat no visual 4.2: a data, a sobra do mês com o risco do logo, a fita e a linha do banco (RF27, RF44,
// RNF11). Encolhido, fica só a sobra, a fita e, se o banco falhou, a linha dele.
import { formatarReais, hojeEmSaoPaulo, mesDe, type DetalheMes, type Mes } from '@appfinanceiro/core';
import { useQuery } from '@tanstack/react-query';
import { pedir } from '../api';
import { useComando } from '../comando';
import { mensagemDe } from '../consultas';
import { nomeDoMes, quando, reaisSemSinal } from '../formatar';
import { useEstado } from '../leituras';
import { classeDoMes } from './CartaoDoChat';
import { Fita } from './Fita';
import { ICONE, Icone } from './Icone';
import { SimboloDoLogo } from './Logo';
import { SemConexao } from './SemConexao';

export function TopoDoChat({
  encolhido,
  aoVerMes,
  aoNovo,
}: {
  encolhido: boolean;
  aoVerMes: (mes: Mes) => void;
  aoNovo: () => void;
}) {
  const hoje = hojeEmSaoPaulo(new Date());
  const mes = mesDe(hoje);
  const detalhe = useQuery({
    queryKey: ['mes', mes],
    queryFn: () => pedir<DetalheMes>('GET', `/api/v1/meses/${mes}`),
  });
  const estado = useEstado();
  const bancoFalhou = estado.data?.ultima_busca?.resultado === 'falhou';
  const d = detalhe.data;
  const verMes = () => aoVerMes(mes);
  // Sem salário, conta nem gasto, "sobram R$ 0" não diz nada: o primeiro passo diz.
  const vazio = d !== undefined && d.livre_centavos === 0 && d.linhas.every((l) => l.tipo === 'dia_a_dia');

  return (
    <header className={`chat-top${encolhido ? ' encolhe' : ''}${bancoFalhou ? ' banco-falhou' : ''}`}>
      <SemConexao />
      <p className="hoje">
        <SimboloDoLogo tamanho={22} />
        {diaDaSemana(hoje)}
        <button type="button" className="link" onClick={verMes}>
          Outro mês ›
        </button>
      </p>
      <h1 className="ola">
        {vazio ? 'Oi. Quanto entra por mês?' : `Oi. Em ${nomeDoMes(mes).toLowerCase()} `}
        {vazio ? null : d ? (
          <button type="button" className={classeDoMes(d)} onClick={verMes}>
            {d.livre_centavos < 0 ? 'faltam' : 'sobram'}{' '}
            <b>{d.livre_centavos < 0 ? reaisSemSinal(d.livre_centavos) : formatarReais(d.livre_centavos)}</b>
          </button>
        ) : (
          '…'
        )}
      </h1>
      {vazio && (
        <p className="comeco">
          Cadastre o salário e as contas fixas, e eu digo o que sobra.
          <button type="button" className="btn-p" onClick={aoNovo}>
            <Icone d={ICONE.mais1} tamanho={18} />
            Cadastrar
          </button>
        </p>
      )}
      {d && !vazio && <Fita resumo={d} />}
      {!d && detalhe.isError && (
        <p className="erro">
          {mensagemDe(detalhe.error)}{' '}
          <button type="button" className="link" onClick={() => void detalhe.refetch()}>
            Tentar de novo
          </button>
        </p>
      )}
      <div className="fita-rodape">
        <EstadoDoBanco />
        {!vazio && (
          <button type="button" className="link de-onde" onClick={verMes}>
            De onde vem ›
          </button>
        )}
      </div>
    </header>
  );
}

/** "Terça, 22 de dezembro". */
function diaDaSemana(data: string): string {
  const texto = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${data}T12:00:00Z`));
  return texto.replace('-feira', '').replace(/^./, (c) => c.toUpperCase());
}

function EstadoDoBanco() {
  const comando = useComando(['estado']);
  const busca = useEstado().data?.ultima_busca;
  // Nenhuma busca ainda: não há banco ligado, e a linha não inventa um estado.
  if (!busca) return <span className="banco-st" />;
  if (busca.resultado === 'rodando') {
    return (
      <span className="banco-st" role="status">
        Buscando no banco…
      </span>
    );
  }
  if (busca.resultado !== 'falhou') {
    return (
      <span className="banco-st">
        <i />
        Banco atualizado {quandoFoi(busca.fim_em ?? busca.inicio_em)}
      </span>
    );
  }
  return (
    <span className="banco-st falhou">
      <Icone d={ICONE.duvida} tamanho={16} />
      <b>Banco não atualizou</b>
      <button
        type="button"
        className="link"
        disabled={comando.executando || !comando.conectado}
        aria-busy={comando.executando}
        onClick={() => void comando.executar('POST', '/api/v1/banco/atualizar')}
      >
        Tentar de novo
      </button>
      {comando.erro && (
        <small className="erro" role="alert">
          {comando.erro.mensagem}
        </small>
      )}
    </span>
  );
}

/** "às 06:02" no mesmo dia; senão, "em 21/12, 06:02". */
function quandoFoi(carimbo: string): string {
  const texto = quando(carimbo);
  const foiHoje = hojeEmSaoPaulo(new Date(carimbo)) === hojeEmSaoPaulo(new Date());
  return foiHoje ? `às ${texto.split(', ')[1] ?? texto}` : `em ${texto}`;
}
