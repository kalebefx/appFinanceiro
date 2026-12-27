// "Guardado", em Ajustes (RF47, RF64, RN17, RN18; docs/api.md, bloco 3): quanto há, o valor do começo e o que está
// separado para cada mês. Todo número vem do servidor.
import {
  formatarReais,
  hojeEmSaoPaulo,
  listaMeses,
  mesDe,
  somarMeses,
  type Centavos,
  type Mes,
} from '@appfinanceiro/core';
import { useState } from 'react';
import { useComando, type RespostaDeMudanca } from '../comando';
import { useAvisar } from '../componentes/Aviso';
import { Folha, useCamada } from '../componentes/Folha';
import { Campo, Formulario } from '../componentes/Formulario';
import { ICONE, Icone } from '../componentes/Icone';
import { mensagemDe } from '../consultas';
import { mesComoTitulo, mesNaFrase, reaisSemSinal } from '../formatar';
import { useGuardado, type Guardado } from '../leituras';
import { lerValorOuZero } from './AjustesDaSobra';
import { CabDaFolha } from './Cartoes';
import { noCampo } from './edicao';

/** "R$ 500"; no cheque especial, "faltam R$ 50". */
const quantoHa = (c: Centavos) => (c < 0 ? `faltam ${reaisSemSinal(c)}` : formatarReais(c));

export function AjustesDoGuardado() {
  const guardado = useGuardado();
  const folha = useCamada<true>();
  const g = guardado.data;
  const resumo = g
    ? g.valor_centavos === null
      ? 'Diga quanto você tem, para o "cabe?" contar com ele'
      : quantoHa(g.valor_centavos)
    : guardado.isError
      ? mensagemDe(guardado.error)
      : guardado.fetchStatus === 'paused'
        ? 'Sem conexão'
        : 'Carregando…';

  return (
    <>
      <div className="card menu ajustes">
        <button
          type="button"
          className="linha-m ajuste"
          disabled={!g && !guardado.isError}
          onClick={() => (g ? folha.abrir(true) : void guardado.refetch())}
        >
          <span className="ico">
            <Icone d={ICONE.camadas} />
          </span>
          <span className="t">
            Guardado
            <small>{resumo}</small>
          </span>
          {g ? <Icone d={ICONE.seta} tamanho={16} /> : guardado.isError && <span>Tentar de novo</span>}
        </button>
      </div>
      {folha.aberta && g && (
        <Folha rotulo="Guardado" aoFechar={folha.fechar}>
          <CabDaFolha titulo="Guardado" aoFechar={folha.fechar} />
          {g.valor_centavos !== null && (
            <p className="sub">
              Hoje: {quantoHa(g.valor_centavos)}. Cada mês que fecha soma o que sobrou nele, ou tira o que
              faltou.
            </p>
          )}
          <Reservas guardado={g} />
          <FormGuardado guardado={g} aoFechar={folha.fechar} />
        </Folha>
      )}
    </>
  );
}

function Reservas({ guardado: g }: { guardado: Guardado }) {
  const comando = useComando(['guardado', 'mes']);
  const avisar = useAvisar();
  const hoje = hojeEmSaoPaulo(new Date());
  if (g.reservas.length === 0) return null;

  async function devolver(id: number, valor: Centavos) {
    const r = await comando.executar<RespostaDeMudanca<null>>('DELETE', `/api/v1/reservas/${id}`);
    if (r) avisar({ texto: `${formatarReais(valor)} de volta ao Guardado`, operacaoId: r.operacao_id });
  }

  return (
    <>
      <h4 className="fm-titulo">Separado para os meses</h4>
      <div className="card menu">
        {g.reservas.map((r) => (
          <div key={r.id} className="linha-m">
            <span className="t">
              {formatarReais(r.valor_centavos)}
              <small>{mesComoTitulo(r.mes, hoje)}</small>
            </span>
            <button
              type="button"
              className="link"
              aria-label={`Devolver ${formatarReais(r.valor_centavos)} de ${mesNaFrase(r.mes, hoje)}`}
              disabled={comando.executando || !comando.conectado}
              onClick={() => void devolver(r.id, r.valor_centavos)}
            >
              Devolver
            </button>
          </div>
        ))}
      </div>
      {comando.erro && (
        <p className="erro" role="alert">
          {comando.erro.mensagem}
        </p>
      )}
    </>
  );
}

export const comSinal = (c: Centavos) => (c < 0 ? `-${noCampo(-c)}` : noCampo(c));

/** "-50" → -5000; o resto como o `lerValorOuZero`. */
export function lerComSinal(digitado: string, campo: string, campos: Record<string, string>): Centavos {
  const lido = lerValorOuZero(digitado.replace(/^\s*[-−]/, ''), campo, campos);
  return /^\s*[-−]/.test(digitado) && lido !== 0 ? -lido : lido;
}

function FormGuardado({ guardado: g, aoFechar }: { guardado: Guardado; aoFechar: () => void }) {
  const comando = useComando(['guardado', 'mes']);
  const avisar = useAvisar();
  const hoje = hojeEmSaoPaulo(new Date());
  const atual = mesDe(hoje);
  const [valor, setValor] = useState(g.inicial_centavos === null ? '' : comSinal(g.inicial_centavos));
  const [mes, setMes] = useState<Mes>(g.mes_inicio ?? atual);
  const doze = listaMeses(somarMeses(atual, -11), atual).reverse();
  // Um começo mais antigo que os 12 meses continua na lista: abrir a folha não pode mudar o mês calado.
  const meses = g.mes_inicio !== null && !doze.includes(g.mes_inicio) ? [...doze, g.mes_inicio] : doze;
  const sugestao = g.sugestao_inicial_centavos;

  async function aoEnviar() {
    const campos: Record<string, string> = {};
    // Pode ser negativo: a conta no cheque especial (RN17).
    const valor_centavos = lerComSinal(valor, 'valor_centavos', campos);
    if (Object.keys(campos).length > 0) return comando.recusar(campos);
    if (valor_centavos === g.inicial_centavos && mes === g.mes_inicio) return aoFechar();
    const r = await comando.executar<RespostaDeMudanca>('PUT', '/api/v1/guardado-inicial', {
      valor_centavos,
      mes_inicio: mes,
    });
    if (!r) return;
    aoFechar();
    avisar({ texto: 'Guardado salvo', operacaoId: r.operacao_id });
  }

  return (
    <Formulario comando={comando} botao="Salvar" aoEnviar={() => void aoEnviar()}>
      <Campo rotulo="Quanto você tinha (R$)" nome="valor_centavos" comando={comando}>
        <input
          name="valor"
          inputMode="text"
          placeholder="0,00"
          autoComplete="off"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
        />
      </Campo>
      <Campo rotulo="No começo de" nome="mes_inicio" comando={comando}>
        <select name="mes_inicio" value={mes} onChange={(e) => setMes(e.target.value)}>
          {meses.map((m) => (
            <option key={m} value={m}>
              {mesComoTitulo(m, hoje)}
            </option>
          ))}
        </select>
      </Campo>
      {sugestao !== null && (
        <button
          type="button"
          className="btn sec"
          onClick={() => {
            setValor(comSinal(sugestao));
            setMes(atual);
          }}
        >
          Usar o saldo do banco: {sugestao < 0 && '−'}
          {reaisSemSinal(sugestao)} no começo de {mesNaFrase(atual, hoje)}
        </button>
      )}
      <p className="fraco">
        O que estava na conta e na poupança antes de o mês começar. Se a conta estava negativa, comece com o
        sinal de menos.
      </p>
    </Formulario>
  );
}
