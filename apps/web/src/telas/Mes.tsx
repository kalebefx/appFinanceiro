// A conta de um mês, dentro do Seu ano: o livre, a fita e as linhas do GET /api/v1/meses/{mes} (RF20, RN02–RN05,
// RN13, RN14).
// Todo número vem pronto do servidor (packages/core); aqui só se formata.
import {
  formatarReais,
  hojeEmSaoPaulo,
  mesDe,
  type Centavos,
  type DetalheMes,
  type LinhaMes,
  type Mes,
  type ResumoMes,
} from '@appfinanceiro/core';
import { ErroDaLeitura } from '../componentes/ErroDaLeitura';
import { Fita } from '../componentes/Fita';
import { useCamada } from '../componentes/Folha';
import { ICONE, Icone } from '../componentes/Icone';
import { SeloDoMes } from '../componentes/Selo';
import { mensagemDe } from '../consultas';
import { mesComoTitulo, nomeDoMes, reaisSemSinal, saida } from '../formatar';
import { useContasFixas, useEntradas, useMes } from '../leituras';
import { FolhaDaFutura, type QualLinha } from './ContaFutura';
import { FolhaDaPrevisao } from './Previsao';
import { SaidasDoMes } from './SaidasDoMes';

/** O mês escolhido no Seu ano, com o carregando e o erro dele. */
export function MesEscolhido({ mes, aoCadastrar }: { mes: Mes; aoCadastrar: () => void }) {
  const detalhe = useMes(mes);
  if (detalhe.data) {
    return (
      <>
        {detalhe.isError && (
          <p className="erro" role="alert">
            {mensagemDe(detalhe.error)}
          </p>
        )}
        <Conteudo detalhe={detalhe.data} mes={mes} aoCadastrar={aoCadastrar} />
      </>
    );
  }
  if (detalhe.isError) return <ErroDaLeitura erro={detalhe.error} aoTentar={() => void detalhe.refetch()} />;
  if (detalhe.fetchStatus === 'paused') {
    return (
      <div className="card estado">
        <p>Sem conexão, e este mês ainda não foi aberto neste aparelho.</p>
      </div>
    );
  }
  return <Carregando />;
}

/** Algum valor pesa neste mês. A sobra zero, sozinha, não diz isso: a conta pode fechar em zero. */
export function temConta(m: ResumoMes): boolean {
  return [
    m.entradas_certas_centavos,
    m.fixas_centavos,
    m.parcelas_centavos,
    m.futuras_centavos,
    m.dia_a_dia_centavos,
    m.desejos_centavos,
    m.livre_centavos,
  ].some((centavos) => centavos !== 0);
}

/** Sem `ligado_a`, o cadastro foi excluído e só o que já foi pago ficou: não vale como cadastro. */
const daPrevisao = (l: LinhaMes) => (l.tipo === 'entrada' || l.tipo === 'conta_fixa') && l.ligado_a !== null;

export function Conteudo({
  detalhe,
  mes,
  aoCadastrar,
}: {
  detalhe: DetalheMes;
  mes: Mes;
  aoCadastrar: () => void;
}) {
  const folha = useCamada<QualLinha>();
  // A entrada marcada "não vai vir" não tem linha no mês, mas já está cadastrada.
  const entradas = useEntradas();
  const contas = useContasFixas();
  const temCadastro =
    detalhe.linhas.some(daPrevisao) || Boolean(entradas.data?.length) || Boolean(contas.data?.length);
  const pedido = !temCadastro && (
    <div className="card estado">
      <p>Cadastre o salário e as contas fixas para ver a sobra do mês.</p>
      <button type="button" className="btn" onClick={aoCadastrar}>
        Cadastrar
      </button>
    </div>
  );
  // Só com gastos, a conta do mês já existe: ela aparece, e o pedido continua em cima.
  if (pedido && !temConta(detalhe)) return pedido;

  const hoje = hojeEmSaoPaulo(new Date());
  const falta = detalhe.livre_centavos < 0;
  const nome = nomeDoMes(mes).toLowerCase();

  return (
    <>
      {pedido}
      <section className="card foco" aria-label="Sobra do mês">
        <div className="foco-cab">
          <h2>{mesComoTitulo(mes, hoje)}</h2>
          {mes === mesDe(hoje) && <span className="tag">este mês</span>}
          <SeloDoMes situacao={detalhe.situacao} />
        </div>
        <p className="grande">{reaisSemSinal(detalhe.livre_centavos)}</p>
        <p className="rot">{falta ? 'faltam neste mês' : 'livres depois das contas'}</p>
        <Fita resumo={detalhe} />
        {falta && mes >= mesDe(hoje) && <SaidasDoMes detalhe={detalhe} />}
        <details>
          <summary>
            Ver a conta de {nome}
            <Icone d={ICONE.seta} tamanho={16} />
          </summary>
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
          {detalhe.guardado_centavos > 0 && (
            <LinhaDaConta rotulo="Do Guardado" valor={`+ ${formatarReais(detalhe.guardado_centavos)}`} />
          )}
          {detalhe.buraco_anterior_centavos < 0 && (
            <LinhaDaConta rotulo="Faltou no mês anterior" valor={saida(-detalhe.buraco_anterior_centavos)} />
          )}
          <p className="fraco conta-nota">
            {falta
              ? `Falta: ${reaisSemSinal(detalhe.livre_centavos)}.`
              : `Livre: ${formatarReais(detalhe.livre_centavos)}. Abaixo de ${formatarReais(detalhe.folga_centavos)}, o mês fica apertado.`}
          </p>
        </details>
      </section>

      <h2>Linha a linha</h2>
      <div className="card lista linhas">
        {detalhe.linhas.map((linha, i) => (
          <Linha
            key={`${linha.tipo}-${linha.ligado_a}-${i}`}
            linha={linha}
            diaADia={detalhe.dia_a_dia_centavos}
            aoAbrir={folha.abrir}
          />
        ))}
      </div>
      {folha.aberta &&
        (folha.aberta.tipo === 'conta_futura' ? (
          <FolhaDaFutura id={folha.aberta.id} nome={folha.aberta.nome} aoFechar={folha.fechar} />
        ) : (
          <FolhaDaPrevisao qual={folha.aberta} mes={mes} aoFechar={folha.fechar} />
        ))}
    </>
  );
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
  conta_futura: ICONE.cal,
  a_receber: ICONE.pessoa,
  desejo: ICONE.presente,
  guardado: ICONE.camadas,
  fatura_sem_registro: ICONE.cartao,
  dia_a_dia: ICONE.sacola,
};

/**
 * `diaADia`: o que pesa na conta do mês (RN04), que não é só o reservado nem só o gasto. A entrada, a conta fixa e a
 * conta futura são botões, que abrem a folha delas, menos quando o cadastro foi excluído; as outras linhas têm a tela delas (Desejos,
 * Ajustes).
 */
function Linha({
  linha,
  diaADia,
  aoAbrir,
}: {
  linha: LinhaMes;
  diaADia: Centavos;
  aoAbrir: (qual: QualLinha) => void;
}) {
  const { detalhe, selo, destaque } = descrever(linha);
  const entra = linha.tipo === 'entrada' || linha.tipo === 'guardado' || linha.tipo === 'a_receber';
  // Não conta na sobra (RN05, RN07): fica sem o verde de "entrou".
  const conta = linha.estado !== 'incerto' && linha.estado !== 'a_receber';
  const valor = linha.tipo === 'dia_a_dia' ? diaADia : (linha.real_centavos ?? linha.previsto_centavos);
  const icone = ICONE_DA_LINHA[linha.tipo];
  const conteudo = (
    <>
      <span className={entra ? 'ico ent' : 'ico'}>
        <Icone d={icone} tamanho={20} />
      </span>
      <span className="txt">
        <b>{linha.descricao}</b>
        <small>{detalhe}</small>
      </span>
      <span className="val">
        <b className={entra && conta ? 'pos' : undefined}>{entra ? formatarReais(valor) : saida(valor)}</b>
        {selo && <span className={destaque ? 'selo voce' : 'selo neu'}>{selo}</span>}
      </span>
    </>
  );
  const { tipo, ligado_a: id, descricao: nome } = linha;
  if ((tipo !== 'entrada' && tipo !== 'conta_fixa' && tipo !== 'conta_futura') || id === null) {
    return <div className="item">{conteudo}</div>;
  }
  return (
    <button type="button" className="item previsao" onClick={() => aoAbrir({ tipo, id, nome })}>
      {conteudo}
      <Icone d={ICONE.seta} tamanho={16} />
    </button>
  );
}

// O texto de cada linha, pela situação que o servidor mandou. Sem culpa: "ainda não", nunca "atrasou".
// Conta fixa que passou do vencimento ganha o selo "venceu" na cor de ação: âmbar é só o mês apertado (4.2).
function descrever(linha: LinhaMes): { detalhe: string; selo: string | null; destaque?: boolean } {
  if (linha.tipo === 'dia_a_dia') {
    const gasto = linha.real_centavos;
    if (gasto === null) return { detalhe: 'Reservado para o mês', selo: null };
    // Mais estorno que gasto: "−R$ 50 gastos" não diz nada.
    return { detalhe: `${reaisSemSinal(gasto)} ${gasto < 0 ? 'de volta' : 'gastos'} até agora`, selo: null };
  }
  if (linha.tipo === 'fatura_sem_registro') {
    // RN10: a parte do pagamento da fatura que nenhuma compra explica.
    return { detalhe: 'Pagamento da fatura sem compra registrada', selo: 'a conferir', destaque: true };
  }
  if (linha.tipo === 'guardado') return { detalhe: 'Separado para cobrir este mês', selo: null };
  if (linha.tipo === 'a_receber') {
    if (linha.estado === 'real') return { detalhe: 'Recebida', selo: null };
    if (linha.estado === 'previsto') return { detalhe: 'Conta como certo', selo: 'a receber' };
    return { detalhe: 'Só conta quando entrar', selo: 'a receber' };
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
