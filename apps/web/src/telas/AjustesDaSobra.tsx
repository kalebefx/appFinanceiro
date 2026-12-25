// "Dia a dia e folga", em Ajustes (RF63 à mão, RN04, RN13; GET e PUT /api/v1/ajustes). Vale do mês de hoje em diante.
import { formatarReais, type Centavos } from '@appfinanceiro/core';
import { useState } from 'react';
import { useComando, type RespostaDeMudanca } from '../comando';
import { useAvisar } from '../componentes/Aviso';
import { Folha, useCamada } from '../componentes/Folha';
import { Campo, emCentavos, Formulario, texto } from '../componentes/Formulario';
import { ICONE, Icone } from '../componentes/Icone';
import { mensagemDe } from '../consultas';
import { useAjustes, type Ajustes } from '../leituras';
import { CabDaFolha } from './Cartoes';
import { noCampo, soOQueMudou } from './edicao';

export function AjustesDaSobra() {
  const ajustes = useAjustes();
  const folha = useCamada<true>();
  const a = ajustes.data;
  const resumo = a
    ? `${a.dia_a_dia_centavos === null ? 'Dia a dia ainda sem valor' : `${formatarReais(a.dia_a_dia_centavos)} por mês`} · folga de ${formatarReais(a.folga_minima_centavos)}`
    : ajustes.isError
      ? mensagemDe(ajustes.error)
      : ajustes.fetchStatus === 'paused'
        ? 'Sem conexão'
        : 'Carregando…';

  return (
    <>
      <h2>Conta do mês</h2>
      <div className="card menu ajustes">
        <button
          type="button"
          className="linha-m ajuste"
          disabled={!a && !ajustes.isError}
          onClick={() => (a ? folha.abrir(true) : void ajustes.refetch())}
        >
          <span className="ico">
            <Icone d={ICONE.sacola} />
          </span>
          <span className="t">
            Dia a dia e folga
            <small>{resumo}</small>
          </span>
          {a ? <Icone d={ICONE.seta} tamanho={16} /> : ajustes.isError && <span>Tentar de novo</span>}
        </button>
      </div>
      {folha.aberta && a && (
        <Folha rotulo="Dia a dia e folga" aoFechar={folha.fechar}>
          <CabDaFolha titulo="Dia a dia e folga" aoFechar={folha.fechar} />
          <p className="sub">Vale deste mês em diante. Os meses que passaram não mudam.</p>
          <FormAjustes ajustes={a} aoFechar={folha.fechar} />
        </Folha>
      )}
    </>
  );
}

/** Aqui zero vale: sem dia a dia reservado, sem folga mínima ou sem nada guardado. */
export function lerValorOuZero(digitado: string, campo: string, campos: Record<string, string>): Centavos {
  try {
    return emCentavos(digitado);
  } catch {
    campos[campo] = digitado.trim() === '' ? 'Digite o valor. Pode ser 0.' : 'Use o formato 19,90.';
    return 0;
  }
}

function FormAjustes({ ajustes: a, aoFechar }: { ajustes: Ajustes; aoFechar: () => void }) {
  const comando = useComando(['ajustes', 'mes']);
  const avisar = useAvisar();
  const [diaADia, setDiaADia] = useState(a.dia_a_dia_centavos === null ? '' : noCampo(a.dia_a_dia_centavos));
  const sugestao = a.sugestao_dia_a_dia_centavos;
  // 500 centésimos = 5%.
  const pct = String(a.folga_pct_centesimos / 100).replace('.', ',');

  async function aoEnviar(form: HTMLFormElement) {
    const campos: Record<string, string> = {};
    const dados = {
      dia_a_dia_centavos: lerValorOuZero(diaADia, 'dia_a_dia_centavos', campos),
      folga_minima_centavos: lerValorOuZero(texto(form, 'folga'), 'folga_minima_centavos', campos),
    };
    if (Object.keys(campos).length > 0) return comando.recusar(campos);
    const mudou = soOQueMudou<Ajustes>(a, dados);
    if (Object.keys(mudou).length === 0) return aoFechar();
    const r = await comando.executar<RespostaDeMudanca>('PUT', '/api/v1/ajustes', mudou);
    if (!r) return;
    aoFechar();
    avisar({ texto: 'Dia a dia e folga salvos', operacaoId: r.operacao_id });
  }

  return (
    <Formulario comando={comando} botao="Salvar" aoEnviar={(f) => void aoEnviar(f)}>
      <Campo rotulo="Dia a dia, por mês (R$)" nome="dia_a_dia_centavos" comando={comando}>
        <input
          name="dia_a_dia"
          inputMode="decimal"
          placeholder="0,00"
          autoComplete="off"
          value={diaADia}
          onChange={(e) => setDiaADia(e.target.value)}
        />
      </Campo>
      {sugestao !== null && (
        <button type="button" className="btn sec" onClick={() => setDiaADia(noCampo(sugestao))}>
          Usar a sugestão: {formatarReais(sugestao)}
        </button>
      )}
      <p className="fraco">O que fica reservado para mercado, transporte e os gastos soltos do mês.</p>
      <Campo rotulo="Folga mínima (R$)" nome="folga_minima_centavos" comando={comando}>
        <input
          name="folga"
          inputMode="decimal"
          placeholder="0,00"
          autoComplete="off"
          defaultValue={noCampo(a.folga_minima_centavos)}
        />
      </Campo>
      <p className="fraco">
        Sobrando menos que a folga, o mês aparece apertado. Ela é {pct}% do que entra, e nunca menos que este
        valor.
      </p>
    </Formulario>
  );
}
