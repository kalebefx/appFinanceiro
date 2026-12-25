// Ajustes (a antiga "Mais"): o banco, os cadastros, o dia a dia e a folga, a revisão do dia e a conta (RF01, RF07,
// RF14, RF16, RF27, RF44, RF45, RF63, RF65, RNF13). Cada um abre uma tela de dentro, com "Voltar"; o "voltar" do celular também volta.
import { ErroDaApi } from '../api';
import { Conta } from '../componentes/Conta';
import { useCamada } from '../componentes/Folha';
import { ICONE, Icone } from '../componentes/Icone';
import { SemConexao } from '../componentes/SemConexao';
import { mensagemDe } from '../consultas';
import { quando } from '../formatar';
import {
  useBanco,
  useCartoes,
  useComprasParceladas,
  useContasFixas,
  useContasFuturas,
  useDividas,
  useValoresAReceber,
  useEntradas,
} from '../leituras';
import { AReceber } from './AReceber';
import { AjustesDaRevisao } from './AjustesDaRevisao';
import { AjustesDaSobra } from './AjustesDaSobra';
import { AjustesDoGuardado } from './AjustesDoGuardado';
import { Banco } from './Banco';
import { Cartoes, Parcelados } from './Cartoes';
import { Dividas } from './Dividas';
import { EntradasEContas } from './EntradasEContas';

type Dentro = 'banco' | 'entradas-e-contas' | 'cartoes' | 'parcelados' | 'dividas' | 'a-receber';

export function Mais() {
  const dentro = useCamada<Dentro>();

  if (dentro.aberta === 'banco') return <Banco aoVoltar={dentro.fechar} />;
  if (dentro.aberta === 'entradas-e-contas') return <EntradasEContas aoVoltar={dentro.fechar} />;
  if (dentro.aberta === 'cartoes') return <Cartoes aoVoltar={dentro.fechar} />;
  if (dentro.aberta === 'parcelados') return <Parcelados aoVoltar={dentro.fechar} />;
  if (dentro.aberta === 'dividas') return <Dividas aoVoltar={dentro.fechar} />;
  if (dentro.aberta === 'a-receber') return <AReceber aoVoltar={dentro.fechar} />;

  return (
    <main className="app">
      <SemConexao />
      <div className="cab">
        <div>
          <h1>Ajustes</h1>
          <p className="sub">Banco, cadastros, revisão e conta</p>
        </div>
      </div>
      <ResumoDoBanco aoAbrir={() => dentro.abrir('banco')} />
      <h2>Cadastros</h2>
      <Cadastros aoAbrir={dentro.abrir} />
      <AjustesDaSobra />
      <AjustesDoGuardado />
      <AjustesDaRevisao />
      <Conta />
    </main>
  );
}

function ResumoDoBanco({ aoAbrir }: { aoAbrir: () => void }) {
  const banco = useBanco();
  const naoConfigurado = banco.error instanceof ErroDaApi && banco.error.codigo === 'BANCO_FORA';
  const primeira = banco.data?.[0];
  const detalhe = banco.data
    ? primeira
      ? primeira.ultima_atualizacao_pluggy_em
        ? `Atualizado ${quando(primeira.ultima_atualizacao_pluggy_em)}`
        : 'Ligado pelo Meu Pluggy'
      : 'Nenhum banco ligado'
    : naoConfigurado
      ? 'Não configurado neste servidor'
      : banco.isError
        ? mensagemDe(banco.error)
        : 'Carregando…';
  const titulo =
    banco.data && banco.data.length > 0
      ? banco.data.map((c) => c.banco_nome).join(', ') + ' · Meu Pluggy'
      : 'Banco';

  return (
    <button type="button" className="card item banco-resumo" onClick={aoAbrir}>
      <span className="ico destaque">
        <Icone d={ICONE.banco} tamanho={20} />
      </span>
      <span className="txt">
        <b>{titulo}</b>
        <small>{detalhe}</small>
      </span>
      <Icone d={ICONE.seta} />
    </button>
  );
}

function Cadastros({ aoAbrir }: { aoAbrir: (d: Dentro) => void }) {
  const entradas = useEntradas();
  const contas = useContasFixas();
  const futuras = useContasFuturas();
  const cartoes = useCartoes();
  const compras = useComprasParceladas();
  const dividas = useDividas();
  const aReceber = useValoresAReceber();
  return (
    <div className="card menu">
      <LinhaDoMenu
        rotulo="Entradas e contas"
        icone={ICONE.entra}
        quantos={
          entradas.data &&
          contas.data &&
          futuras.data &&
          entradas.data.length + contas.data.length + futuras.data.length
        }
        aoTocar={() => aoAbrir('entradas-e-contas')}
      />
      <LinhaDoMenu
        rotulo="Cartões"
        icone={ICONE.cartao}
        quantos={cartoes.data?.length}
        aoTocar={() => aoAbrir('cartoes')}
      />
      <LinhaDoMenu
        rotulo="Parcelados"
        icone={ICONE.camadas}
        quantos={compras.data?.length}
        aoTocar={() => aoAbrir('parcelados')}
      />
      <LinhaDoMenu
        rotulo="Dívidas"
        icone={ICONE.pessoa}
        quantos={dividas.data?.length}
        aoTocar={() => aoAbrir('dividas')}
      />
      <LinhaDoMenu
        rotulo="A receber"
        icone={ICONE.pessoa}
        quantos={aReceber.data?.length}
        aoTocar={() => aoAbrir('a-receber')}
      />
    </div>
  );
}

function LinhaDoMenu({
  rotulo,
  icone,
  quantos,
  aoTocar,
}: {
  rotulo: string;
  icone: string;
  quantos: number | undefined;
  aoTocar: () => void;
}) {
  return (
    <button type="button" className="linha-m" onClick={aoTocar}>
      <span className="ico">
        <Icone d={icone} />
      </span>
      <span className="t">{rotulo}</span>
      {quantos !== undefined && <span className="n">{quantos}</span>}
      <Icone d={ICONE.seta} tamanho={16} />
    </button>
  );
}
