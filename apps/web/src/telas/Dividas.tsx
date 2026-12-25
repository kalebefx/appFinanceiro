// Dívidas, em Ajustes (RF18, RF20; docs/api.md, blocos 4 e 5): a lista, o cadastro, "Paguei esta parcela" e o
// Excluir, com Desfazer. As parcelas, com o que já foi pago, vêm prontas do servidor (RN11).
import { formatarReais, hojeEmSaoPaulo, mesDe } from '@appfinanceiro/core';
import { useState } from 'react';
import type { Comando } from '../comando';
import { useAvisar } from '../componentes/Aviso';
import { Folha, useCamada } from '../componentes/Folha';
import { Campo, Formulario, lerInteiro, lerValor, texto } from '../componentes/Formulario';
import { ICONE } from '../componentes/Icone';
import { ComRascunho, useRascunho } from '../componentes/Rascunho';
import { Voltar } from '../componentes/Voltar';
import { useMudarDividas } from '../desejos-e-dividas';
import { mesPorExtenso, resumoDasParcelas } from '../formatar';
import { useDividas, type Divida } from '../leituras';
import { CabDaFolha, ItemDaLista, TelaDeCadastro, type NaFolha } from './Cartoes';
import { FormDaParcela, nomeDaParcela } from './Pagamento';
import { noCampo, soOQueMudou } from './edicao';

export const emAberto = (d: Divida) => d.parcelas.filter((p) => !p.paga);

function detalheDaDivida(d: Divida): string {
  const ultima = d.parcelas[d.parcelas.length - 1];
  return [
    d.pessoa,
    `${d.numero_parcelas}x: ${resumoDasParcelas(d.parcelas)}`,
    emAberto(d).length === 0 ? 'quitada' : ultima ? `até ${mesPorExtenso(ultima.mes)}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function Dividas({ aoVoltar }: { aoVoltar: () => void }) {
  const dividas = useDividas();
  const folha = useCamada<NaFolha>();
  const idAberto = folha.aberta && 'id' in folha.aberta ? folha.aberta.id : null;
  const aberta = dividas.data?.find((d) => d.id === idAberto);

  return (
    <>
      <TelaDeCadastro
        titulo="Dívidas"
        aoVoltar={aoVoltar}
        aoAdicionar={() => folha.abrir({ novo: true })}
        carregando={dividas.isPending && !dividas.isError}
        erro={dividas.isError ? dividas.error : null}
        aoTentarDeNovo={() => void dividas.refetch()}
        vazio={dividas.data?.length === 0 ? 'Nenhuma dívida por aqui.' : null}
        nota="Cada parcela sai da sobra do mês dela, até acabar."
      >
        {dividas.data?.map((d) => (
          <ItemDaLista
            key={d.id}
            icone={ICONE.pessoa}
            titulo={d.descricao}
            detalhe={detalheDaDivida(d)}
            aoTocar={() => folha.abrir({ id: d.id })}
          />
        ))}
      </TelaDeCadastro>
      {folha.aberta && 'novo' in folha.aberta && (
        <Folha rotulo="Nova dívida" aoFechar={folha.fechar}>
          <CabDaFolha titulo="Nova dívida" aoFechar={folha.fechar} />
          <ComRascunho nome="divida">
            <FormDivida aoFechar={folha.fechar} />
          </ComRascunho>
        </Folha>
      )}
      {aberta && <FolhaDaDivida key={aberta.id} divida={aberta} aoFechar={folha.fechar} />}
    </>
  );
}

function FolhaDaDivida({ divida: d, aoFechar }: { divida: Divida; aoFechar: () => void }) {
  const [passo, setPasso] = useState<'ver' | 'editar' | 'pagar'>('ver');
  const comando = useMudarDividas();
  const avisar = useAvisar();
  const desligado = comando.executando || !comando.conectado;
  const abertas = emAberto(d);

  async function excluir() {
    const r = await comando.excluir(d.id);
    if (!r) return;
    aoFechar();
    avisar({ texto: `${d.descricao}: dívida excluída`, operacaoId: r.operacao_id });
  }

  return (
    <Folha rotulo={d.descricao} aoFechar={aoFechar} focar={passo}>
      {passo !== 'ver' && <Voltar aoVoltar={() => setPasso('ver')} />}
      <CabDaFolha titulo={passo === 'editar' ? `Editar ${d.descricao}` : d.descricao} aoFechar={aoFechar} />
      {passo === 'editar' && (
        <ComRascunho nome="divida" registro={d}>
          <FormDivida divida={d} aoFechar={aoFechar} />
        </ComRascunho>
      )}
      {passo === 'pagar' && <FormDaParcela tipo="divida" plano={d} abertas={abertas} aoFechar={aoFechar} />}
      {passo === 'ver' && (
        <>
          <p className="sub">
            {formatarReais(d.total_centavos)} · {detalheDaDivida(d)}
          </p>
          {d.motivo && <p className="fraco">{d.motivo}</p>}
          {abertas.length === 0 ? (
            <p>Quitada.</p>
          ) : (
            <button type="button" className="btn" disabled={desligado} onClick={() => setPasso('pagar')}>
              Paguei esta parcela
            </button>
          )}
          <button type="button" className="btn sec" disabled={desligado} onClick={() => setPasso('editar')}>
            Editar
          </button>
          <button
            type="button"
            className="btn link"
            disabled={desligado}
            aria-busy={comando.executando}
            onClick={() => void excluir()}
          >
            Excluir
          </button>
          {comando.erro && (
            <p className="erro" role="alert">
              {comando.erro.mensagem}
            </p>
          )}
          {!comando.conectado && (
            <p className="fraco">Sem conexão. Dá para mudar quando a internet voltar.</p>
          )}
          {/* Por último: com 72 parcelas, os botões ficariam longe demais. */}
          <div className="card menu">
            {d.parcelas.map((p) => (
              <div key={p.numero} className="conta parcela">
                <span>
                  {nomeDaParcela(p)} {p.paga && <span className="selo">paga</span>}
                </span>
                <span>{formatarReais(p.valor_centavos)}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </Folha>
  );
}

export type ValorDe = 'total' | 'parcela';
export const campoDoValor = (de: ValorDe) => (de === 'total' ? 'total_centavos' : 'valor_parcela_centavos');

/** O valor, as parcelas e o mês da 1ª, com os erros em `campos`. */
export function lerParcelas(form: HTMLFormElement, valorDe: ValorDe, campos: Record<string, string>) {
  const campoValor = campoDoValor(valorDe);
  const valor = lerValor(texto(form, campoValor), campos, campoValor);
  const n = lerInteiro(
    texto(form, 'numero_parcelas'),
    'numero_parcelas',
    campos,
    1,
    72,
    'Use de 1 a 72 parcelas.',
  );
  const primeiroMes = texto(form, 'primeiro_mes');
  if (!primeiroMes) campos.primeiro_mes = 'Escolha o mês.';
  return { valor, n, primeiroMes };
}

/** O valor (o total ou a parcela), quantas e o mês da 1ª: iguais na dívida e no valor a receber. */
export function CamposDasParcelas({
  plano,
  valorDe,
  aoMudarValorDe,
  comando,
}: {
  plano:
    | Pick<Divida, 'total_centavos' | 'valor_parcela_centavos' | 'numero_parcelas' | 'primeiro_mes'>
    | undefined;
  valorDe: ValorDe;
  aoMudarValorDe: (de: ValorDe) => void;
  comando: Comando;
}) {
  const { inicial } = useRascunho();
  const campoValor = campoDoValor(valorDe);
  const valorAtual = plano?.[campoValor];
  return (
    <>
      <input type="hidden" name="valor_de" value={valorDe} />
      <div className="seg" role="group" aria-label="O valor é">
        <button type="button" aria-pressed={valorDe === 'total'} onClick={() => aoMudarValorDe('total')}>
          Valor total
        </button>
        <button type="button" aria-pressed={valorDe === 'parcela'} onClick={() => aoMudarValorDe('parcela')}>
          Valor da parcela
        </button>
      </div>
      <div className="duas">
        <Campo
          rotulo={valorDe === 'total' ? 'Total (R$)' : 'Cada parcela (R$)'}
          nome={campoValor}
          comando={comando}
        >
          <input
            // Editando, trocar de total para parcela troca também o valor que já estava lá.
            key={plano ? valorDe : 'novo'}
            name={campoValor}
            inputMode="decimal"
            placeholder="0,00"
            autoComplete="off"
            defaultValue={inicial(campoValor, valorAtual === undefined ? '' : noCampo(valorAtual))}
          />
        </Campo>
        <Campo rotulo="Parcelas" nome="numero_parcelas" comando={comando}>
          <input
            name="numero_parcelas"
            inputMode="numeric"
            placeholder="Ex.: 3"
            autoComplete="off"
            defaultValue={inicial('numero_parcelas', String(plano?.numero_parcelas ?? ''))}
          />
        </Campo>
      </div>
      <Campo rotulo="Mês da 1ª parcela" nome="primeiro_mes" comando={comando}>
        <input
          name="primeiro_mes"
          type="month"
          defaultValue={inicial('primeiro_mes', plano?.primeiro_mes ?? mesDe(hojeEmSaoPaulo(new Date())))}
        />
      </Campo>
    </>
  );
}

function FormDivida({ divida, aoFechar }: { divida?: Divida; aoFechar: () => void }) {
  const comando = useMudarDividas();
  const avisar = useAvisar();
  const { inicial } = useRascunho();
  const [valorDe, setValorDe] = useState<ValorDe>(() =>
    inicial('valor_de', 'total') === 'parcela' ? 'parcela' : 'total',
  );
  const valorAtual = divida?.[campoDoValor(valorDe)];

  async function aoEnviar(form: HTMLFormElement) {
    const campos: Record<string, string> = {};
    const pessoa = texto(form, 'pessoa').trim();
    if (!pessoa) campos.pessoa = 'Diga a quem.';
    const descricao = texto(form, 'descricao').trim();
    if (!descricao) campos.descricao = 'Diga o que é.';
    const motivo = texto(form, 'motivo').trim() || null;
    const { valor, n, primeiroMes } = lerParcelas(form, valorDe, campos);
    if (Object.keys(campos).length > 0 || valor === null || n === null) return comando.recusar(campos);

    const quanto = valorDe === 'total' ? { total_centavos: valor } : { valor_parcela_centavos: valor };
    const dados = { pessoa, descricao, motivo, numero_parcelas: n, primeiro_mes: primeiroMes };
    if (divida) {
      const mudou = soOQueMudou(divida, dados);
      // Mudar as parcelas pede o valor junto: sem ele, o total ficaria no ar (docs/api.md, bloco 5).
      if (valor !== valorAtual || n !== divida.numero_parcelas) Object.assign(mudou, quanto);
      if (Object.keys(mudou).length === 0) return aoFechar();
      const r = await comando.editar(divida.id, mudou);
      if (!r) return;
      aoFechar();
      return avisar({ texto: `${descricao}: dívida salva`, operacaoId: r.operacao_id });
    }
    const r = await comando.cadastrar({ ...dados, ...quanto });
    if (!r) return;
    aoFechar();
    avisar({
      texto: r.item ? `${descricao}: ${resumoDasParcelas(r.item.parcelas)}` : `${descricao}: dívida salva`,
      operacaoId: r.operacao_id,
    });
  }

  return (
    <Formulario comando={comando} botao="Salvar" aoEnviar={(f) => void aoEnviar(f)}>
      <Campo rotulo="A quem você deve" nome="pessoa" comando={comando}>
        <input
          name="pessoa"
          placeholder="Ex.: Ana"
          autoComplete="off"
          defaultValue={inicial('pessoa', divida?.pessoa ?? '')}
        />
      </Campo>
      <Campo rotulo="O que é" nome="descricao" comando={comando}>
        <input
          name="descricao"
          placeholder="Ex.: Geladeira"
          autoComplete="off"
          defaultValue={inicial('descricao', divida?.descricao ?? '')}
        />
      </Campo>
      <CamposDasParcelas plano={divida} valorDe={valorDe} aoMudarValorDe={setValorDe} comando={comando} />
      <Campo rotulo="Por quê (opcional)" nome="motivo" comando={comando}>
        <input name="motivo" autoComplete="off" defaultValue={inicial('motivo', divida?.motivo ?? '')} />
      </Campo>
    </Formulario>
  );
}
