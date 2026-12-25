// Seu começo (RF64; GET /comeco/sugestoes e POST /comeco/confirmar): o que o histórico do banco sugere. Nada vem
// marcado: a pessoa toca no que quer, ajusta o valor, e o que ficar sem marcar fica de fora. Um Desfazer volta tudo.
import { formatarReais, type Centavos } from '@appfinanceiro/core';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { pedir } from '../api';
import { useComando, type RespostaDeMudanca } from '../comando';
import { useAvisar } from '../componentes/Aviso';
import { Folha, useCamada } from '../componentes/Folha';
import { Campo, Formulario } from '../componentes/Formulario';
import { mensagemDe } from '../consultas';
import { comSinal, lerComSinal } from './AjustesDoGuardado';
import { CabDaFolha } from './Cartoes';

interface Sugestoes {
  salario: ({ nome: string; valor_centavos: Centavos; dia_inicio: number; dia_fim: number } & Quem) | null;
  contas_fixas: ({ nome: string; valor_centavos: Centavos; dia_vencimento: number } & Quem)[];
  dia_a_dia_centavos: Centavos | null;
  dia_a_dia_meses: number;
  guardado_inicial_centavos: Centavos | null;
}
/** Como o banco reconhece o próximo: vai e volta sem a tela mexer. */
interface Quem {
  documento: string | null;
  nome_extrato: string | null;
}

export function Comeco() {
  const folha = useCamada<true>();
  return (
    <div className="card estado">
      <p>O histórico do banco sugere seu salário, as contas fixas e o dia a dia. Você confirma cada um.</p>
      <button type="button" className="btn sec" onClick={() => folha.abrir(true)}>
        Ver sugestões
      </button>
      {folha.aberta && (
        <Folha rotulo="Seu começo" aoFechar={folha.fechar}>
          <CabDaFolha titulo="Seu começo" aoFechar={folha.fechar} />
          <Lista aoFechar={folha.fechar} />
        </Folha>
      )}
    </div>
  );
}

interface Item {
  chave: string;
  titulo: string;
  detalhe: string;
  valor_centavos: Centavos;
  /** O que vai para o servidor, sem o valor, que a pessoa pode ajustar. */
  corpo: object;
}

function itensDe(s: Sugestoes): Item[] {
  const itens: Item[] = [];
  if (s.salario) {
    const { valor_centavos, ...resto } = s.salario;
    const quando =
      resto.dia_inicio === resto.dia_fim
        ? `dia ${resto.dia_inicio}`
        : `do dia ${resto.dia_inicio} ao ${resto.dia_fim}`;
    itens.push({
      chave: 'salario',
      titulo: 'Salário',
      detalhe: `${resto.nome}, ${quando}`,
      valor_centavos,
      corpo: { item: 'salario', ...resto },
    });
  }
  s.contas_fixas.forEach(({ valor_centavos, ...resto }, i) =>
    itens.push({
      chave: `conta_fixa_${i}`,
      titulo: resto.nome,
      detalhe: `Conta fixa, dia ${resto.dia_vencimento}`,
      valor_centavos,
      corpo: { item: 'conta_fixa', ...resto },
    }),
  );
  if (s.dia_a_dia_centavos !== null) {
    itens.push({
      chave: 'dia_a_dia',
      titulo: 'Dia a dia',
      detalhe: s.dia_a_dia_meses === 1 ? 'Do último mês' : `Média dos últimos ${s.dia_a_dia_meses} meses`,
      valor_centavos: s.dia_a_dia_centavos,
      corpo: { item: 'dia_a_dia' },
    });
  }
  if (s.guardado_inicial_centavos !== null) {
    itens.push({
      chave: 'guardado',
      titulo: 'Guardado',
      detalhe: 'O saldo das contas no começo deste mês',
      valor_centavos: s.guardado_inicial_centavos,
      corpo: { item: 'guardado' },
    });
  }
  return itens;
}

function Lista({ aoFechar }: { aoFechar: () => void }) {
  const sugestoes = useQuery({
    queryKey: ['comeco'],
    queryFn: () => pedir<Sugestoes>('GET', '/api/v1/comeco/sugestoes'),
    // Cada leitura busca até 12 meses no banco: só quando a pessoa abre.
    staleTime: Infinity,
    gcTime: 0,
  });
  if (sugestoes.data) {
    const itens = itensDe(sugestoes.data);
    return itens.length === 0 ? (
      <p>Nada novo para sugerir. O que se repetir todo mês aparece na revisão do dia.</p>
    ) : (
      <FormComeco itens={itens} aoFechar={aoFechar} />
    );
  }
  if (sugestoes.isError) {
    return (
      <div role="alert">
        <p>{mensagemDe(sugestoes.error)}</p>
        <button type="button" className="btn sec" onClick={() => void sugestoes.refetch()}>
          Tentar de novo
        </button>
      </div>
    );
  }
  return <p aria-busy="true">{sugestoes.fetchStatus === 'paused' ? 'Sem conexão' : 'Lendo o histórico…'}</p>;
}

function FormComeco({ itens, aoFechar }: { itens: Item[]; aoFechar: () => void }) {
  const comando = useComando([
    'mes',
    'entradas',
    'contas-fixas',
    'ajustes',
    'guardado',
    'lancamentos',
    'revisao',
  ]);
  const avisar = useAvisar();
  const [marcados, setMarcados] = useState<ReadonlySet<string>>(new Set());
  const [valores, setValores] = useState<Record<string, string>>({});

  function marcar(chave: string, marcado: boolean) {
    const novos = new Set(marcados);
    if (marcado) novos.add(chave);
    else novos.delete(chave);
    setMarcados(novos);
  }

  async function aoEnviar() {
    const campos: Record<string, string> = {};
    const escolhidos = itens
      .filter((i) => marcados.has(i.chave))
      .map((i) => {
        const digitado = valores[i.chave];
        return {
          ...i.corpo,
          valor_centavos: digitado === undefined ? i.valor_centavos : lerComSinal(digitado, i.chave, campos),
        };
      });
    if (Object.keys(campos).length > 0) return comando.recusar(campos);
    const r = await comando.executar<RespostaDeMudanca>('POST', '/api/v1/comeco/confirmar', {
      itens: escolhidos,
    });
    if (!r) return;
    aoFechar();
    avisar({
      texto: escolhidos.length === 1 ? '1 item confirmado' : `${escolhidos.length} itens confirmados`,
      operacaoId: r.operacao_id,
    });
  }

  return (
    <Formulario
      comando={comando}
      botao="Confirmar"
      aoEnviar={() =>
        marcados.size === 0 ? avisar({ texto: 'Marque ao menos um item', operacaoId: null }) : void aoEnviar()
      }
    >
      <p className="sub">Marque o que está certo. O que ficar sem marcar não entra.</p>
      {itens.map((i) => (
        <div key={i.chave}>
          <label className="chk">
            <input
              type="checkbox"
              name={i.chave}
              checked={marcados.has(i.chave)}
              onChange={(e) => marcar(i.chave, e.target.checked)}
            />
            <span>
              {i.titulo}: {i.valor_centavos < 0 && '−'}
              {formatarReais(Math.abs(i.valor_centavos))}
              <br />
              <span className="fraco">{i.detalhe}</span>
            </span>
          </label>
          {marcados.has(i.chave) && (
            <Campo rotulo={`Valor de ${i.titulo} (R$)`} nome={i.chave} comando={comando}>
              <input
                name={`valor_${i.chave}`}
                inputMode={i.chave === 'guardado' ? 'text' : 'decimal'}
                autoComplete="off"
                value={valores[i.chave] ?? comSinal(i.valor_centavos)}
                onChange={(e) => setValores({ ...valores, [i.chave]: e.target.value })}
              />
            </Campo>
          )}
        </div>
      ))}
    </Formulario>
  );
}
