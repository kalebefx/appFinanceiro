// "Entradas e contas", em Ajustes (RF01, RF06, RF07, RF15): tudo o que está cadastrado, também o que não tem linha no
// mês (a entrada que não vem, a de um mês só). Tocar abre a mesma folha do Seu ano.
import { fixaAtiva, hojeEmSaoPaulo, mesDe, type Mes } from '@appfinanceiro/core';
import { useAvisar } from '../componentes/Aviso';
import { useCamada } from '../componentes/Folha';
import { ICONE } from '../componentes/Icone';
import { mesNaFrase } from '../formatar';
import { useContasFixas, useContasFuturas, useEntradas, type Entrada } from '../leituras';
import { ItemDaLista, TelaDeCadastro } from './Cartoes';
import { detalheDaFutura, FolhaDaFutura, type QualFutura } from './ContaFutura';
import { Novo } from './Novo';
import { detalheDaConta, detalheDaEntrada, FolhaDaPrevisao, type QualPrevisao } from './Previsao';

type NaFolha = 'novo' | (QualPrevisao & { mes: Mes }) | QualFutura;

export function EntradasEContas({ aoVoltar }: { aoVoltar: () => void }) {
  const entradas = useEntradas();
  const contas = useContasFixas();
  const futuras = useContasFuturas();
  const folha = useCamada<NaFolha>();
  const avisar = useAvisar();
  const hoje = hojeEmSaoPaulo(new Date());
  const mesDeHoje = mesDe(hoje);
  const falhou = [entradas, contas, futuras].find((l) => l.isError);
  const vazio = [entradas, contas, futuras].every((l) => l.data?.length === 0);

  /** A entrada de um mês só abre no mês dela. */
  const mesDaEntrada = (e: Entrada) => e.mes ?? mesDeHoje;
  function detalhe(e: Entrada): string {
    const mes = mesDaEntrada(e);
    const naoVem = e.excecoes.some((x) => x.mes === mes && x.tipo === 'nao_vai_vir');
    return naoVem ? `${detalheDaEntrada(e)} · não vem em ${mesNaFrase(mes, hoje)}` : detalheDaEntrada(e);
  }

  return (
    <>
      <TelaDeCadastro
        titulo="Entradas e contas"
        aoVoltar={aoVoltar}
        aoAdicionar={() => folha.abrir('novo')}
        carregando={!falhou && (entradas.isPending || contas.isPending || futuras.isPending)}
        erro={falhou ? falhou.error : null}
        aoTentarDeNovo={() => {
          void entradas.refetch();
          void contas.refetch();
          void futuras.refetch();
        }}
        vazio={vazio ? 'Nenhuma entrada ou conta ainda.' : null}
      >
        {!!entradas.data?.length && (
          <section aria-label="Entradas">
            <h2 className="grupo">Entradas</h2>
            {entradas.data.map((e) => (
              <ItemDaLista
                key={e.id}
                icone={ICONE.entra}
                titulo={e.nome}
                detalhe={detalhe(e)}
                aoTocar={() => folha.abrir({ tipo: 'entrada', id: e.id, nome: e.nome, mes: mesDaEntrada(e) })}
              />
            ))}
          </section>
        )}
        {!!contas.data?.length && (
          <section aria-label="Contas fixas">
            <h2 className="grupo">Contas fixas</h2>
            {contas.data.map((c) => (
              <ItemDaLista
                key={c.id}
                icone={ICONE.cal}
                titulo={c.nome}
                detalhe={`${detalheDaConta(c)}${fixaAtiva(c, mesDeHoje) ? '' : ' · pausada'}`}
                aoTocar={() => folha.abrir({ tipo: 'conta_fixa', id: c.id, nome: c.nome, mes: mesDeHoje })}
              />
            ))}
          </section>
        )}
        {!!futuras.data?.length && (
          <section aria-label="Contas futuras">
            <h2 className="grupo">Contas futuras</h2>
            {futuras.data.map((c) => (
              <ItemDaLista
                key={c.id}
                icone={ICONE.cal}
                titulo={c.descricao}
                detalhe={detalheDaFutura(c)}
                aoTocar={() => folha.abrir({ tipo: 'conta_futura', id: c.id, nome: c.descricao })}
              />
            ))}
          </section>
        )}
      </TelaDeCadastro>
      {folha.aberta === 'novo' ? (
        <Novo
          semGasto
          aoFechar={folha.fechar}
          aoSalvar={(texto, operacaoId) => avisar({ texto, operacaoId })}
        />
      ) : folha.aberta?.tipo === 'conta_futura' ? (
        <FolhaDaFutura id={folha.aberta.id} nome={folha.aberta.nome} aoFechar={folha.fechar} />
      ) : (
        folha.aberta && <FolhaDaPrevisao qual={folha.aberta} mes={folha.aberta.mes} aoFechar={folha.fechar} />
      )}
    </>
  );
}
