// A folha do mês do 4.2, "De onde vem" (RF20, RF21): a conta inteira de um mês, com as setas e os 12 meses para
// trocar ali mesmo. Cada linha é um número do servidor (GET /meses e GET /meses/{mes}); aqui nada é somado.
import {
  formatarReais,
  hojeEmSaoPaulo,
  listaMeses,
  mesDe,
  somarMeses,
  type Centavos,
  type LinhaMes,
  type Mes,
  type ResumoMes,
  type Situacao,
} from '@appfinanceiro/core';
import { useState } from 'react';
import { mensagemDe } from '../consultas';
import { mesComoTitulo, mesPorExtenso, nomeDoMes, reaisSemSinal, saida } from '../formatar';
import { useMes, useMeses } from '../leituras';
import { ErroDaLeitura } from './ErroDaLeitura';
import { Fita } from './Fita';
import { Folha } from './Folha';
import { ICONE, Icone } from './Icone';
import { SELO_DO_MES, SeloDoMes } from './Selo';

/** O risco embaixo da resposta: verde, âmbar no apertado e cinza no que falta (`.etq` do tema.css). */
const RISCO: Record<Situacao, string> = { cabe: 'etq', apertado: 'etq warn', negativo: 'etq bad' };

export function FolhaDoMes({
  mes: inicial,
  aoFechar,
  aoAbrirNoAno,
}: {
  mes: Mes;
  aoFechar: () => void;
  aoAbrirNoAno: (mes: Mes) => void;
}) {
  const [mes, setMes] = useState(inicial);
  const hoje = hojeEmSaoPaulo(new Date());
  const atual = mesDe(hoje);
  const ultimo = somarMeses(atual, 11);
  const ano = useMeses();
  const detalhe = useMes(mes);
  // Os 12 meses já trazem os totais: a conta aparece na hora, e os nomes de cada linha chegam com o detalhe.
  const resumo = detalhe.data ?? ano.data?.find((m) => m.mes === mes);
  const erro = detalhe.error ?? ano.error;

  return (
    <Folha rotulo="A conta do mês" aoFechar={aoFechar}>
      <div className="fm-cab">
        <Seta
          rotulo="Mês anterior"
          icone={ICONE.volta}
          parada={mes <= atual}
          aoTocar={() => setMes(somarMeses(mes, -1))}
        />
        <div>
          <h3 tabIndex={-1} data-foco aria-live="polite">
            {mesComoTitulo(mes, hoje)}
          </h3>
          {mes === atual && <span className="tag">este mês</span>}
        </div>
        <Seta
          rotulo="Próximo mês"
          icone={ICONE.seta}
          parada={mes >= ultimo}
          aoTocar={() => setMes(somarMeses(mes, 1))}
        />
      </div>

      <div className="fm-meses" role="group" aria-label="Escolher o mês">
        {listaMeses(atual, ultimo).map((m) => {
          const situacao = ano.data?.find((r) => r.mes === m)?.situacao;
          const nome = mesPorExtenso(m).replace(/^./, (c) => c.toUpperCase());
          return (
            <button
              key={m}
              type="button"
              aria-pressed={m === mes}
              aria-label={situacao ? `${nome}, ${SELO_DO_MES[situacao].texto}` : nome}
              onClick={() => setMes(m)}
            >
              {nomeDoMes(m).slice(0, 3)}
              <i className={situacao} />
            </button>
          );
        })}
      </div>

      {resumo ? (
        <>
          {erro !== null && (
            <p className="erro" role="alert">
              {mensagemDe(erro)}
            </p>
          )}
          <ContaDoMes resumo={resumo} linhas={detalhe.data?.linhas ?? []} />
        </>
      ) : erro !== null ? (
        <ErroDaLeitura
          erro={erro}
          aoTentar={() => {
            void ano.refetch();
            void detalhe.refetch();
          }}
        />
      ) : detalhe.fetchStatus === 'paused' ? (
        <p className="fraco">Sem conexão, e este mês ainda não foi aberto neste aparelho.</p>
      ) : (
        <div aria-busy="true">
          <span className="so-leitor">Carregando o mês…</span>
          <div className="esq" style={{ height: 46, width: '60%' }} />
          <div className="esq" style={{ height: 160, marginTop: 14 }} />
        </div>
      )}

      <button type="button" className="btn sec" onClick={() => aoAbrirNoAno(mes)}>
        Abrir no Seu ano
      </button>
      <button type="button" className="btn link" onClick={aoFechar}>
        Fechar
      </button>
    </Folha>
  );
}

/** Na ponta, a seta para de andar mas não perde o foco do teclado (por isso `aria-disabled`, e não `disabled`). */
function Seta({
  rotulo,
  icone,
  parada,
  aoTocar,
}: {
  rotulo: string;
  icone: string;
  parada: boolean;
  aoTocar: () => void;
}) {
  return (
    <button
      type="button"
      className="fm-seta"
      aria-label={rotulo}
      aria-disabled={parada}
      onClick={parada ? undefined : aoTocar}
    >
      <Icone d={icone} tamanho={20} />
    </button>
  );
}

function ContaDoMes({ resumo, linhas }: { resumo: ResumoMes; linhas: LinhaMes[] }) {
  const falta = resumo.livre_centavos < 0;
  const nomes = (...tipos: LinhaMes['tipo'][]) =>
    linhas
      // A entrada incerta e o que ainda falta receber não estão no "Entra" (RN05, RN07): o nome deles também não.
      .filter((l) => tipos.includes(l.tipo) && l.estado !== 'incerto' && l.estado !== 'a_receber')
      .map((l) => l.descricao)
      .join(', ');
  const fixas = linhas.filter((l) => l.tipo === 'conta_fixa').length;

  return (
    <>
      <p className="fm-num">
        <span className={RISCO[resumo.situacao]}>
          {falta ? 'faltam' : 'sobram'} <b>{reaisSemSinal(resumo.livre_centavos)}</b>
        </span>
        <SeloDoMes situacao={resumo.situacao} />
      </p>
      <Fita resumo={resumo} />
      <h4 className="fm-titulo">De onde vem</h4>
      <ul className="card menu fm-lista">
        <Linha
          rotulo="Entra"
          valor={entrada(resumo.entradas_certas_centavos)}
          nota={nomes('entrada', 'a_receber')}
        />
        <Linha
          rotulo="Contas fixas"
          valor={saida(resumo.fixas_centavos)}
          nota={fixas > 0 ? `${fixas} ${fixas === 1 ? 'conta' : 'contas'}` : ''}
        />
        <Linha
          rotulo="Dia a dia"
          valor={saida(resumo.dia_a_dia_centavos)}
          nota="mercado, transporte, lanche"
        />
        <Linha
          rotulo="Parcelas e dívidas"
          valor={saida(resumo.parcelas_centavos)}
          nota={resumo.parcelas_centavos === 0 ? 'nada neste mês' : nomes('parcela', 'divida')}
        />
        <Linha
          rotulo="Contas futuras"
          valor={saida(resumo.futuras_centavos)}
          nota={resumo.futuras_centavos === 0 ? 'nada neste mês' : nomes('conta_futura')}
        />
        {resumo.desejos_centavos > 0 && (
          <Linha rotulo="Desejos" valor={saida(resumo.desejos_centavos)} nota={nomes('desejo')} />
        )}
        {resumo.guardado_centavos > 0 && (
          <Linha rotulo="Do Guardado" valor={entrada(resumo.guardado_centavos)} />
        )}
        {resumo.buraco_anterior_centavos < 0 && (
          <Linha rotulo="Faltou no mês anterior" valor={saida(-resumo.buraco_anterior_centavos)} />
        )}
        <Linha rotulo={falta ? 'Falta' : 'Livre'} valor={reaisSemSinal(resumo.livre_centavos)} total />
      </ul>
    </>
  );
}

const entrada = (c: Centavos) => (c === 0 ? formatarReais(0) : `+ ${formatarReais(c)}`);

function Linha({
  rotulo,
  valor,
  nota = '',
  total = false,
}: {
  rotulo: string;
  valor: string;
  nota?: string;
  total?: boolean;
}) {
  return (
    <li className={total ? 'linha-m fm-total' : 'linha-m'}>
      <span className="t">
        <b>{rotulo}</b>
        {nota && <small>{nota}</small>}
      </span>
      <span className="n">{valor}</span>
    </li>
  );
}
