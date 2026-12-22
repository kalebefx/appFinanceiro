// Seu ano (RF21–RF25): as 12 barras, a conta do mês escolhido e os desejos. Todo número vem do servidor
// (GET /meses, GET /meses/{mes}, GET /desejos); a tela só desenha.
import { hojeEmSaoPaulo, mesDe, type Mes, type ResumoMes, type Situacao } from '@appfinanceiro/core';
import { useState } from 'react';
import { ErroDaLeitura } from '../componentes/ErroDaLeitura';
import { ICONE, Icone } from '../componentes/Icone';
import { SELO_DO_MES } from '../componentes/Selo';
import { SemConexao } from '../componentes/SemConexao';
import { mensagemDe } from '../consultas';
import { mesPorExtenso, nomeDoMes, reaisSemSinal } from '../formatar';
import { useMeses } from '../leituras';
import { Desejos } from './Desejo';
import { MesEscolhido } from './Mes';

export function Ano({ aoNovo, mesInicial }: { aoNovo: () => void; mesInicial?: Mes }) {
  const [mes, setMes] = useState<Mes>(() => mesInicial ?? mesDe(hojeEmSaoPaulo(new Date())));

  return (
    <main className="app ano">
      <SemConexao />
      <div className="cab">
        <div>
          <h1>Seu ano</h1>
          <p className="sub">O que sobra em cada mês</p>
        </div>
        <button type="button" className="btn-p" onClick={aoNovo}>
          <Icone d={ICONE.mais1} />
          Novo
        </button>
      </div>
      <OsDozeMeses escolhido={mes} aoEscolher={setMes} />
      <div className="ano-grade">
        <div>
          <MesEscolhido mes={mes} aoCadastrar={aoNovo} />
        </div>
        <Desejos aoIrPara={setMes} />
      </div>
    </main>
  );
}

function OsDozeMeses({ escolhido, aoEscolher }: { escolhido: Mes; aoEscolher: (mes: Mes) => void }) {
  const ano = useMeses();
  if (ano.data) {
    // Nada cadastrado ainda: 12 meses zerados não dizem nada, e o cartão do mês já pede o cadastro.
    if (!ano.isError && ano.data.every((m) => m.livre_centavos === 0)) return null;
    return (
      <>
        {ano.isError && (
          <p className="erro" role="alert">
            {mensagemDe(ano.error)}
          </p>
        )}
        <Barras meses={ano.data} escolhido={escolhido} aoEscolher={aoEscolher} />
      </>
    );
  }
  if (ano.isError) return <ErroDaLeitura erro={ano.error} aoTentar={() => void ano.refetch()} />;
  if (ano.fetchStatus === 'paused') {
    return (
      <div className="card estado">
        <p>Sem conexão, e o ano ainda não foi aberto neste aparelho.</p>
      </div>
    );
  }
  return (
    <div className="card" aria-busy="true">
      <span className="so-leitor">Carregando o ano…</span>
      <div className="esq ano-esq" />
    </div>
  );
}

const BARRA: Record<Situacao, string> = {
  cabe: 'barra',
  apertado: 'barra aperta',
  negativo: 'barra falta',
};

function Barras({
  meses,
  escolhido,
  aoEscolher,
}: {
  meses: ResumoMes[];
  escolhido: Mes;
  aoEscolher: (mes: Mes) => void;
}) {
  // Só a escala do desenho: o maior livre encosta em cima, o maior buraco embaixo, e a linha do zero fica entre os dois.
  const livres = meses.map((m) => m.livre_centavos);
  const teto = Math.max(1, ...livres);
  const altura = teto - Math.min(0, ...livres);
  const parte = (centavos: number) => `${(centavos / altura) * 100}%`;

  return (
    <div className="card ano-card">
      <div className="barras" role="group" aria-label="Os 12 meses">
        {meses.map((m) => {
          const livre = m.livre_centavos;
          const nome = nomeDoMes(m.mes);
          return (
            <button
              key={m.mes}
              type="button"
              className="coluna"
              aria-pressed={m.mes === escolhido}
              aria-label={descrever(m)}
              onClick={() => aoEscolher(m.mes)}
            >
              <span className="quanto" aria-hidden="true">
                {livre < 0 && '−'}
                {reaisSemSinal(livre).replace('R$ ', '')}
              </span>
              <span className="trilho">
                <span className="zero" style={{ top: parte(teto) }} />
                <span
                  className={BARRA[m.situacao]}
                  style={{ top: parte(teto - Math.max(0, livre)), height: parte(Math.abs(livre)) }}
                />
              </span>
              <span className="pontos">{m.desejos_centavos > 0 && <i className="ponto" />}</span>
              <span className="nome" aria-hidden="true">
                {nome.charAt(0)}
                <span>{nome.slice(1, 3)}</span>
              </span>
            </button>
          );
        })}
      </div>
      <p className="leg ano-leg" aria-hidden="true">
        <span>
          <i className="barra" />
          cabe
        </span>
        <span>
          <i className="barra aperta" />
          apertado
        </span>
        <span>
          <i className="barra falta" />
          falta
        </span>
        <span>
          <i className="ponto" />
          tem desejo
        </span>
      </p>
    </div>
  );
}

/** "Março de 2027: faltam R$ 50, ajustar, com desejo", para o leitor de tela. */
function descrever(m: ResumoMes): string {
  const nome = mesPorExtenso(m.mes).replace(/^./, (c) => c.toUpperCase());
  const livre = `${m.livre_centavos < 0 ? 'faltam' : 'livres'} ${reaisSemSinal(m.livre_centavos)}`;
  const desejo = m.desejos_centavos > 0 ? ', com desejo' : '';
  return `${nome}: ${livre}, ${SELO_DO_MES[m.situacao].texto}${desejo}`;
}
