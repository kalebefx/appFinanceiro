// "+ Novo": a folha que sobe por baixo com o gasto, a entrada e a conta fixa (RF01, RF02, RF05, RF07, RF10,
// RF11), e o gasto no cartão e parcelado (RF14, RF16).
import { hojeEmSaoPaulo, mesDe } from '@appfinanceiro/core';
import { useState } from 'react';
import { useComando, type Leitura, type RespostaDeMudanca } from '../comando';
import { Folha } from '../componentes/Folha';
import { Campo, Formulario, lerDia, lerInteiro, lerValor, marcado, texto } from '../componentes/Formulario';
import { ICONE, Icone } from '../componentes/Icone';
import { mensagemDe } from '../consultas';
import { resumoDasParcelas } from '../formatar';
import { useCartoes, useCategorias, type CompraParcelada } from '../leituras';

type Tipo = 'gasto' | 'entrada' | 'conta_fixa';

/** O que o aviso de baixo mostra depois de salvar: o texto e a operação do Desfazer. */
export type AoSalvar = (texto: string, operacaoId: number) => void;

export function Novo({ aoFechar, aoSalvar }: { aoFechar: () => void; aoSalvar: AoSalvar }) {
  const [tipo, setTipo] = useState<Tipo | null>(null);

  function salvo(textoDoAviso: string, operacaoId: number) {
    aoFechar();
    aoSalvar(textoDoAviso, operacaoId);
  }

  return (
    <Folha rotulo="Novo" aoFechar={aoFechar} focar={tipo}>
      {tipo === null && (
        <>
          <div className="folha-cab">
            <h3>Novo</h3>
            <button type="button" className="link" onClick={aoFechar}>
              Fechar
            </button>
          </div>
          <div className="card menu">
            <ItemDoMenu rotulo="Gasto" icone={ICONE.sacola} aoTocar={() => setTipo('gasto')} />
            <ItemDoMenu rotulo="Entrada" icone={ICONE.entra} aoTocar={() => setTipo('entrada')} />
            <ItemDoMenu rotulo="Conta fixa" icone={ICONE.cal} aoTocar={() => setTipo('conta_fixa')} />
          </div>
        </>
      )}
      {tipo !== null && (
        <button type="button" className="voltar" onClick={() => setTipo(null)}>
          <Icone d={ICONE.volta} /> Voltar
        </button>
      )}
      {tipo === 'gasto' && <FormGasto aoSalvar={salvo} />}
      {tipo === 'entrada' && <FormEntrada aoSalvar={(r) => salvo('Entrada salva', r.operacao_id)} />}
      {tipo === 'conta_fixa' && <FormContaFixa aoSalvar={(r) => salvo('Conta fixa salva', r.operacao_id)} />}
    </Folha>
  );
}

function ItemDoMenu({ rotulo, icone, aoTocar }: { rotulo: string; icone: string; aoTocar: () => void }) {
  return (
    <button type="button" className="linha-m" onClick={aoTocar}>
      <span className="ico">
        <Icone d={icone} />
      </span>
      <span className="t">{rotulo}</span>
      <Icone d={ICONE.seta} tamanho={16} />
    </button>
  );
}

/** O POST de um formulário: salva e chama `aoSalvar` com a resposta. O erro fica no comando. */
function useEnvio(invalida: readonly Leitura[]) {
  const comando = useComando(invalida);
  return {
    comando,
    async enviar<T>(caminho: string, corpo: unknown, aoSalvar: (r: RespostaDeMudanca<T>) => void) {
      const resposta = await comando.executar<RespostaDeMudanca<T>>('POST', caminho, corpo);
      if (resposta) aoSalvar(resposta);
    },
  };
}

// ---------- gasto (POST /api/v1/lancamentos; parcelado: POST /api/v1/compras-parceladas) ----------

const FORMAS = [
  ['pix', 'Pix'],
  ['debito', 'Débito'],
  ['cartao', 'Cartão'],
  ['dinheiro', 'Dinheiro'],
  ['outro', 'Outro'],
] as const;

const PARCELAS = 'Use de 2 a 72 parcelas.';

function FormGasto({ aoSalvar }: { aoSalvar: AoSalvar }) {
  const [forma, setForma] = useState('pix');
  const [parcelado, setParcelado] = useState(false);
  // Um gasto vira um lançamento; um parcelado vira uma compra parcelada, que pesa nos meses das parcelas.
  const lancamento = useEnvio(['mes', 'lancamentos']);
  const compra = useEnvio(['mes', 'compras-parceladas']);
  const { comando } = parcelado ? compra : lancamento;
  const categorias = useCategorias();
  const deGasto = (categorias.data ?? []).filter((c) => c.tipo === 'gasto');
  const noCartao = forma === 'cartao';
  const cartoes = useCartoes();

  // Os nomes dos campos são os da rota que recebe: é neles que o servidor aponta o erro.
  const campoValor = parcelado ? 'total_centavos' : 'valor_centavos';
  const campoData = !parcelado ? 'data' : noCartao ? 'data_compra' : 'primeiro_mes';

  function aoEnviar(form: HTMLFormElement) {
    const campos: Record<string, string> = {};
    const descricao = texto(form, 'descricao').trim();
    if (!descricao) campos.descricao = 'Diga o que foi.';
    const valor = lerValor(texto(form, 'valor'), campos, campoValor);
    const data = texto(form, 'data');
    if (!data) campos[campoData] = 'Escolha a data.';
    const categoria = Number(texto(form, 'categoria_id'));
    if (!categoria) campos.categoria_id = 'Escolha a categoria.';
    const cartao = noCartao ? Number(texto(form, 'cartao_id')) : null;
    if (noCartao && !cartao) campos.cartao_id = 'Escolha o cartão.';
    const n = parcelado
      ? lerInteiro(texto(form, 'numero_parcelas'), 'numero_parcelas', campos, 2, 72, PARCELAS)
      : null;
    if (Object.keys(campos).length > 0 || valor === null) return comando.recusar(campos);

    if (parcelado) {
      void compra.enviar<CompraParcelada>(
        '/api/v1/compras-parceladas',
        {
          descricao,
          numero_parcelas: n,
          total_centavos: valor,
          categoria_id: categoria,
          // No cartão, o mês da 1ª parcela sai da fatura da data (RN08); sem cartão, é o mês da data.
          ...(cartao ? { cartao_id: cartao, data_compra: data } : { primeiro_mes: mesDe(data) }),
        },
        (r) =>
          aoSalvar(
            r.item ? `Parcelado anotado: ${resumoDasParcelas(r.item.parcelas)}` : 'Parcelado anotado',
            r.operacao_id,
          ),
      );
      return;
    }
    void lancamento.enviar(
      '/api/v1/lancamentos',
      {
        sentido: 'sai',
        valor_centavos: valor,
        data,
        descricao,
        categoria_id: categoria,
        forma_pagamento: forma,
        ...(cartao ? { cartao_id: cartao } : {}),
      },
      (r) => aoSalvar('Gasto anotado', r.operacao_id),
    );
  }

  return (
    <>
      <h3>Novo gasto</h3>
      <Formulario comando={comando} botao="Anotar" aoEnviar={aoEnviar}>
        <Campo rotulo="O que foi" nome="descricao" comando={comando}>
          <input name="descricao" placeholder="Ex.: Mercado" autoComplete="off" />
        </Campo>
        <div className="duas">
          <Campo rotulo={parcelado ? 'Valor total (R$)' : 'Valor (R$)'} nome={campoValor} comando={comando}>
            <input name="valor" inputMode="decimal" placeholder="0,00" autoComplete="off" />
          </Campo>
          <Campo rotulo={noCartao ? 'Data da compra' : 'Data'} nome={campoData} comando={comando}>
            <input name="data" type="date" defaultValue={hojeEmSaoPaulo(new Date())} />
          </Campo>
        </div>
        <Campo rotulo="Categoria" nome="categoria_id" comando={comando}>
          <select name="categoria_id" disabled={categorias.isPending}>
            {categorias.isPending && <option value="">Carregando…</option>}
            {deGasto.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
        </Campo>
        {categorias.isError && <p className="erro">{mensagemDe(categorias.error)}</p>}
        {categorias.isSuccess && deGasto.length === 0 && (
          <p className="erro">Nenhuma categoria de gasto cadastrada.</p>
        )}
        <Campo rotulo="Forma de pagamento" nome="forma_pagamento" comando={comando}>
          <select name="forma_pagamento" value={forma} onChange={(e) => setForma(e.target.value)}>
            {FORMAS.map(([valor, rotulo]) => (
              <option key={valor} value={valor}>
                {rotulo}
              </option>
            ))}
          </select>
        </Campo>
        {noCartao && (
          <>
            <Campo rotulo="Cartão" nome="cartao_id" comando={comando}>
              <select name="cartao_id" defaultValue="" disabled={cartoes.isPending}>
                <option value="">{cartoes.isPending ? 'Carregando…' : 'Escolha o cartão'}</option>
                {(cartoes.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.apelido}
                  </option>
                ))}
              </select>
            </Campo>
            {cartoes.isError && <p className="erro">{mensagemDe(cartoes.error)}</p>}
            {cartoes.isSuccess && cartoes.data.length === 0 && (
              <p className="erro">Nenhum cartão cadastrado. Cadastre em Ajustes, em Cartões.</p>
            )}
          </>
        )}
        <label className="chk">
          <input type="checkbox" checked={parcelado} onChange={(e) => setParcelado(e.target.checked)} />
          <span>Parcelado</span>
        </label>
        {parcelado && (
          <Campo rotulo="Número de parcelas" nome="numero_parcelas" comando={comando}>
            <input name="numero_parcelas" inputMode="numeric" placeholder="Ex.: 3" autoComplete="off" />
          </Campo>
        )}
      </Formulario>
    </>
  );
}

// ---------- entrada (POST /api/v1/entradas) ----------

const TIPOS_DE_ENTRADA = [
  ['salario', 'Salário'],
  ['freela', 'Freela'],
  ['extra', 'Extra'],
  ['outro', 'Outro'],
] as const;

function FormEntrada({ aoSalvar }: { aoSalvar: (r: RespostaDeMudanca) => void }) {
  const { comando, enviar } = useEnvio(['mes']);

  function aoEnviar(form: HTMLFormElement) {
    const campos: Record<string, string> = {};
    const nome = texto(form, 'nome').trim();
    if (!nome) campos.nome = 'Dê um nome.';
    const valor = lerValor(texto(form, 'valor'), campos);
    const inicio = lerDia(texto(form, 'dia_inicio'), 'dia_inicio', campos);
    const fim = lerDia(texto(form, 'dia_fim'), 'dia_fim', campos);
    if (inicio !== null && fim !== null && fim < inicio)
      campos.dia_fim = 'Precisa ser depois do primeiro dia.';
    if (Object.keys(campos).length > 0 || valor === null) return comando.recusar(campos);
    void enviar(
      '/api/v1/entradas',
      {
        nome,
        tipo: texto(form, 'tipo'),
        valor_centavos: valor,
        certeza: marcado(form, 'incerta') ? 'incerta' : 'certa',
        recorrente: 1,
        dia_inicio: inicio,
        dia_fim: fim,
      },
      aoSalvar,
    );
  }

  return (
    <>
      <h3>Nova entrada</h3>
      <Formulario comando={comando} botao="Salvar" aoEnviar={aoEnviar}>
        <Campo rotulo="Nome" nome="nome" comando={comando}>
          <input name="nome" placeholder="Ex.: Salário" autoComplete="off" />
        </Campo>
        <Campo rotulo="Tipo" nome="tipo" comando={comando}>
          <select name="tipo" defaultValue="salario">
            {TIPOS_DE_ENTRADA.map(([valor, rotulo]) => (
              <option key={valor} value={valor}>
                {rotulo}
              </option>
            ))}
          </select>
        </Campo>
        <Campo rotulo="Valor (R$)" nome="valor_centavos" comando={comando}>
          <input name="valor" inputMode="decimal" placeholder="0,00" autoComplete="off" />
        </Campo>
        <div className="duas">
          <Campo rotulo="Cai do dia" nome="dia_inicio" comando={comando}>
            <input name="dia_inicio" inputMode="numeric" autoComplete="off" />
          </Campo>
          <Campo rotulo="Até o dia" nome="dia_fim" comando={comando}>
            <input name="dia_fim" inputMode="numeric" autoComplete="off" />
          </Campo>
        </div>
        <label className="chk">
          <input type="checkbox" name="incerta" />
          <span>Incerta (freela não garantido): só conta quando cair</span>
        </label>
      </Formulario>
    </>
  );
}

// ---------- conta fixa (POST /api/v1/contas-fixas) ----------

const TIPOS_DE_CONTA = [
  ['moradia', 'Moradia'],
  ['internet_telefone', 'Internet e telefone'],
  ['assinaturas', 'Assinaturas'],
  ['educacao', 'Educação'],
  ['transporte', 'Transporte'],
  ['saude', 'Saúde'],
  ['outro', 'Outro'],
] as const;

function FormContaFixa({ aoSalvar }: { aoSalvar: (r: RespostaDeMudanca) => void }) {
  const { comando, enviar } = useEnvio(['mes']);

  function aoEnviar(form: HTMLFormElement) {
    const campos: Record<string, string> = {};
    const nome = texto(form, 'nome').trim();
    if (!nome) campos.nome = 'Dê um nome.';
    const valor = lerValor(texto(form, 'valor'), campos);
    const dia = lerDia(texto(form, 'dia_vencimento'), 'dia_vencimento', campos);
    if (Object.keys(campos).length > 0 || valor === null) return comando.recusar(campos);
    const nomeNoExtrato = texto(form, 'nome_extrato').trim();
    void enviar(
      '/api/v1/contas-fixas',
      {
        nome,
        tipo: texto(form, 'tipo'),
        valor_centavos: valor,
        valor_varia: marcado(form, 'valor_varia') ? 1 : 0,
        dia_vencimento: dia,
        ...(nomeNoExtrato ? { nome_extrato: nomeNoExtrato } : {}),
      },
      aoSalvar,
    );
  }

  return (
    <>
      <h3>Nova conta fixa</h3>
      <Formulario comando={comando} botao="Salvar" aoEnviar={aoEnviar}>
        <Campo rotulo="Nome" nome="nome" comando={comando}>
          <input name="nome" placeholder="Ex.: Aluguel" autoComplete="off" />
        </Campo>
        <Campo rotulo="Tipo" nome="tipo" comando={comando}>
          <select name="tipo" defaultValue="moradia">
            {TIPOS_DE_CONTA.map(([valor, rotulo]) => (
              <option key={valor} value={valor}>
                {rotulo}
              </option>
            ))}
          </select>
        </Campo>
        <div className="duas">
          <Campo rotulo="Valor (R$)" nome="valor_centavos" comando={comando}>
            <input name="valor" inputMode="decimal" placeholder="0,00" autoComplete="off" />
          </Campo>
          <Campo rotulo="Vence dia" nome="dia_vencimento" comando={comando}>
            <input name="dia_vencimento" inputMode="numeric" autoComplete="off" />
          </Campo>
        </div>
        <Campo rotulo="Nome no extrato (opcional)" nome="nome_extrato" comando={comando}>
          <input name="nome_extrato" placeholder="Ex.: PIX IMOBILIARIA SOL" autoComplete="off" />
        </Campo>
        <label className="chk">
          <input type="checkbox" name="valor_varia" />
          <span>O valor varia (luz, água): use um valor aproximado</span>
        </label>
      </Formulario>
    </>
  );
}
