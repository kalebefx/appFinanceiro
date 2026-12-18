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
import { pedir } from '../api';
import { Fita } from '../componentes/Fita';
import { ICONE, Icone } from '../componentes/Icone';
import { SemConexao } from '../componentes/SemConexao';
import { mensagemDe } from '../consultas';
import { nomeDoMes, reaisSemSinal } from '../formatar';

const SELO: Record<Situacao, { classe: string; texto: string }> = {
  cabe: { classe: 'selo', texto: 'cabe' },
  apertado: { classe: 'selo warn', texto: 'apertado' },
  negativo: { classe: 'selo bad', texto: 'ajustar' },
};

export function Mes({ aoNovo }: { aoNovo: () => void }) {
  const mes = mesDe(hojeEmSaoPaulo(new Date()));
  const detalhe = useQuery({
    queryKey: ['mes', mes],
    queryFn: () => pedir<DetalheMes>('GET', `/api/v1/meses/${mes}`),
  });

  return (
    <main className="app">
      <SemConexao />
      <div className="cab">
        <div>
          <h1>{nomeDoMes(mes)}</h1>
          <p className="sub">{mes.slice(0, 4)} · o que sobra no mês</p>
        </div>
        <button type="button" className="btn-p" onClick={aoNovo}>
          <Icone d={ICONE.mais1} />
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
          <Conteudo detalhe={detalhe.data} mes={mes} aoCadastrar={aoNovo} />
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

const ICONE_DA_LINHA: Record<LinhaMes['tipo'], string> = {
  entrada: ICONE.entra,
  conta_fixa: ICONE.cal,
  parcela: ICONE.camadas,
  divida: ICONE.pessoa,
  desejo: ICONE.presente,
  fatura_sem_registro: ICONE.cartao,
  dia_a_dia: ICONE.sacola,
};

function Linha({ linha }: { linha: LinhaMes }) {
  const { detalhe, selo, destaque } = descrever(linha);
  const entra = linha.tipo === 'entrada';
  const valor =
    linha.tipo === 'dia_a_dia' ? linha.previsto_centavos : (linha.real_centavos ?? linha.previsto_centavos);
  const icone = ICONE_DA_LINHA[linha.tipo];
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
  if (linha.tipo === 'fatura_sem_registro') {
    // RN10: a parte do pagamento da fatura que nenhuma compra explica.
    return { detalhe: 'Pagamento da fatura sem compra registrada', selo: 'a conferir', destaque: true };
  }
  const entrada = linha.tipo === 'entrada';
  switch (linha.estado as string) {
    case 'a_conferir':
      // RN03: um lançamento do banco ocupou esta linha e ainda falta a pessoa dizer se é ela.
      return { detalhe: 'Chegou um lançamento parecido, falta conferir', selo: 'a conferir', destaque: true };
    case 'real':
      if (linha.tipo === 'desejo') return { detalhe: 'Comprado', selo: null };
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
      if (linha.tipo === 'parcela' || linha.tipo === 'divida')
        return { detalhe: 'Parcela do mês', selo: null };
      if (linha.tipo === 'desejo') return { detalhe: 'Desejo planejado', selo: null };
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
