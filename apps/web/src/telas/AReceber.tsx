// Valores a receber, em Ajustes (RF52, RF53, RN07; docs/api.md, blocos 4 e 5): quem deve à pessoa, as parcelas com o
// que já entrou e o que falta, "Recebi" e o Excluir, com Desfazer. As contas vêm prontas do servidor.
import { formatarReais } from '@appfinanceiro/core';
import { useState } from 'react';
import { useAvisar } from '../componentes/Aviso';
import { Folha, useCamada } from '../componentes/Folha';
import { Campo, Formulario, marcado, texto } from '../componentes/Formulario';
import { ICONE } from '../componentes/Icone';
import { ComRascunho, useRascunho } from '../componentes/Rascunho';
import { Voltar } from '../componentes/Voltar';
import { useMudarAReceber, type DadosAReceber } from '../desejos-e-dividas';
import { mesPorExtenso, resumoDasParcelas } from '../formatar';
import { useValoresAReceber, type ValorAReceber } from '../leituras';
import { CabDaFolha, ItemDaLista, TelaDeCadastro, type NaFolha } from './Cartoes';
import { campoDoValor, CamposDasParcelas, lerParcelas, type ValorDe } from './Dividas';
import { soOQueMudou } from './edicao';
import { FormDaParcela, nomeDaParcela } from './Pagamento';

/** As parcelas que faltam, com o valor que falta em cada uma. */
export const faltaReceber = (v: ValorAReceber) =>
  v.parcelas
    .filter((p) => p.falta_centavos > 0)
    .map(({ numero, mes, falta_centavos }) => ({ numero, mes, valor_centavos: falta_centavos }));

function detalheDoValor(v: ValorAReceber): string {
  const ultima = v.parcelas[v.parcelas.length - 1];
  return [
    v.pessoa,
    `${v.numero_parcelas}x: ${resumoDasParcelas(v.parcelas)}`,
    faltaReceber(v).length === 0 ? 'recebido' : ultima ? `até ${mesPorExtenso(ultima.mes)}` : null,
    v.conta_como_certo === 1 && 'conta como certo',
  ]
    .filter(Boolean)
    .join(' · ');
}

export function AReceber({ aoVoltar }: { aoVoltar: () => void }) {
  const valores = useValoresAReceber();
  const folha = useCamada<NaFolha>();
  const idAberto = folha.aberta && 'id' in folha.aberta ? folha.aberta.id : null;
  const aberto = valores.data?.find((v) => v.id === idAberto);

  return (
    <>
      <TelaDeCadastro
        titulo="A receber"
        aoVoltar={aoVoltar}
        aoAdicionar={() => folha.abrir({ novo: true })}
        carregando={valores.isPending && !valores.isError}
        erro={valores.isError ? valores.error : null}
        aoTentarDeNovo={() => void valores.refetch()}
        vazio={valores.data?.length === 0 ? 'Ninguém te deve por aqui.' : null}
        nota="Aparece no mês de cada parcela, e só entra na sobra quando o dinheiro cai."
      >
        {valores.data?.map((v) => (
          <ItemDaLista
            key={v.id}
            icone={ICONE.pessoa}
            titulo={v.descricao}
            detalhe={detalheDoValor(v)}
            aoTocar={() => folha.abrir({ id: v.id })}
          />
        ))}
      </TelaDeCadastro>
      {folha.aberta && 'novo' in folha.aberta && (
        <Folha rotulo="Novo valor a receber" aoFechar={folha.fechar}>
          <CabDaFolha titulo="Novo valor a receber" aoFechar={folha.fechar} />
          <ComRascunho nome="a-receber">
            <FormAReceber aoFechar={folha.fechar} />
          </ComRascunho>
        </Folha>
      )}
      {aberto && <FolhaDoValor key={aberto.id} valor={aberto} aoFechar={folha.fechar} />}
    </>
  );
}

function FolhaDoValor({ valor: v, aoFechar }: { valor: ValorAReceber; aoFechar: () => void }) {
  const [passo, setPasso] = useState<'ver' | 'editar' | 'receber'>('ver');
  const comando = useMudarAReceber();
  const avisar = useAvisar();
  const desligado = comando.executando || !comando.conectado;
  const faltam = faltaReceber(v);

  async function excluir() {
    const r = await comando.excluir(v.id);
    if (!r) return;
    aoFechar();
    avisar({ texto: `${v.descricao}: valor a receber excluído`, operacaoId: r.operacao_id });
  }

  return (
    <Folha rotulo={v.descricao} aoFechar={aoFechar} focar={passo}>
      {passo !== 'ver' && <Voltar aoVoltar={() => setPasso('ver')} />}
      <CabDaFolha titulo={passo === 'editar' ? `Editar ${v.descricao}` : v.descricao} aoFechar={aoFechar} />
      {passo === 'editar' && (
        <ComRascunho nome="a-receber" registro={v}>
          <FormAReceber valor={v} aoFechar={aoFechar} />
        </ComRascunho>
      )}
      {passo === 'receber' && (
        <FormDaParcela tipo="valor_a_receber" plano={v} abertas={faltam} aoFechar={aoFechar} />
      )}
      {passo === 'ver' && (
        <>
          <p className="sub">
            {formatarReais(v.total_centavos)} · {detalheDoValor(v)}
          </p>
          {v.motivo && <p className="fraco">{v.motivo}</p>}
          {faltam.length === 0 ? (
            <p>Tudo recebido.</p>
          ) : (
            <button type="button" className="btn" disabled={desligado} onClick={() => setPasso('receber')}>
              Recebi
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
          <div className="card menu">
            {v.parcelas.map((p) => (
              <div key={p.numero} className="conta parcela">
                <span>
                  {nomeDaParcela(p)}{' '}
                  {p.falta_centavos === 0 ? (
                    <span className="selo">recebida</span>
                  ) : (
                    p.recebido_centavos > 0 && <small>faltam {formatarReais(p.falta_centavos)}</small>
                  )}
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

function FormAReceber({ valor: atual, aoFechar }: { valor?: ValorAReceber; aoFechar: () => void }) {
  const comando = useMudarAReceber();
  const avisar = useAvisar();
  const { inicial } = useRascunho();
  const [valorDe, setValorDe] = useState<ValorDe>(() =>
    inicial('valor_de', 'total') === 'parcela' ? 'parcela' : 'total',
  );

  async function aoEnviar(form: HTMLFormElement) {
    const campos: Record<string, string> = {};
    const pessoa = texto(form, 'pessoa').trim();
    if (!pessoa) campos.pessoa = 'Diga quem.';
    const descricao = texto(form, 'descricao').trim();
    if (!descricao) campos.descricao = 'Diga o que é.';
    const digitos = texto(form, 'documento').replace(/[.\-/\s]/g, '');
    if (digitos && !/^(\d{11}|\d{14})$/.test(digitos))
      campos.documento = 'Use os 11 números do CPF ou os 14 do CNPJ.';
    const { valor, n, primeiroMes } = lerParcelas(form, valorDe, campos);
    if (Object.keys(campos).length > 0 || valor === null || n === null) return comando.recusar(campos);

    const quanto = valorDe === 'total' ? { total_centavos: valor } : { valor_parcela_centavos: valor };
    const dados: DadosAReceber = {
      pessoa,
      descricao,
      motivo: texto(form, 'motivo').trim() || null,
      documento: digitos || null,
      conta_como_certo: marcado(form, 'conta_como_certo') ? 1 : 0,
      numero_parcelas: n,
      primeiro_mes: primeiroMes,
    };
    if (atual) {
      const mudou = soOQueMudou(atual, dados);
      if (valor !== atual[campoDoValor(valorDe)] || n !== atual.numero_parcelas) Object.assign(mudou, quanto);
      if (Object.keys(mudou).length === 0) return aoFechar();
      const r = await comando.editar(atual.id, mudou);
      if (!r) return;
      aoFechar();
      return avisar({ texto: `${descricao}: salvo`, operacaoId: r.operacao_id });
    }
    const r = await comando.cadastrar({ ...dados, ...quanto });
    if (!r) return;
    aoFechar();
    avisar({
      texto: r.item ? `${descricao}: ${resumoDasParcelas(r.item.parcelas)}` : `${descricao}: salvo`,
      operacaoId: r.operacao_id,
    });
  }

  return (
    <Formulario comando={comando} botao="Salvar" aoEnviar={(f) => void aoEnviar(f)}>
      <Campo rotulo="Quem te deve" nome="pessoa" comando={comando}>
        <input
          name="pessoa"
          placeholder="Ex.: João"
          autoComplete="off"
          defaultValue={inicial('pessoa', atual?.pessoa ?? '')}
        />
      </Campo>
      <Campo rotulo="O que é" nome="descricao" comando={comando}>
        <input
          name="descricao"
          placeholder="Ex.: Som"
          autoComplete="off"
          defaultValue={inicial('descricao', atual?.descricao ?? '')}
        />
      </Campo>
      <CamposDasParcelas plano={atual} valorDe={valorDe} aoMudarValorDe={setValorDe} comando={comando} />
      <label className="chk">
        <input
          type="checkbox"
          name="conta_como_certo"
          defaultChecked={inicial('conta_como_certo', atual?.conta_como_certo ? '1' : '') === '1'}
        />
        <span>Conta como certo: já entra na sobra dos meses</span>
      </label>
      <Campo rotulo="CPF ou CNPJ de quem deve (opcional)" nome="documento" comando={comando}>
        <input
          name="documento"
          inputMode="numeric"
          autoComplete="off"
          defaultValue={inicial('documento', atual?.documento ?? '')}
        />
      </Campo>
      <p className="fraco">Com ele, o Pix de quem deve é reconhecido sozinho.</p>
      <Campo rotulo="Por quê (opcional)" nome="motivo" comando={comando}>
        <input name="motivo" autoComplete="off" defaultValue={inicial('motivo', atual?.motivo ?? '')} />
      </Campo>
    </Formulario>
  );
}
