// "+ Novo": a folha que sobe por baixo com o gasto, a entrada, a conta fixa e a conta futura (RF01, RF02, RF05, RF07,
// RF10, RF11, RF15), e o gasto no cartão e parcelado (RF14, RF16). Os formulários da entrada e da conta fixa também corrigem uma
// que já existe (Previsao.tsx).
import { hojeEmSaoPaulo, mesDe } from '@appfinanceiro/core';
import { useEffect, useState } from 'react';
import { useComando, type Leitura, type RespostaDeMudanca } from '../comando';
import { Folha, useCamada } from '../componentes/Folha';
import { Campo, Formulario, lerDia, lerInteiro, lerValor, marcado, texto } from '../componentes/Formulario';
import { ICONE, Icone } from '../componentes/Icone';
import { ComRascunho, useRascunho } from '../componentes/Rascunho';
import { Voltar } from '../componentes/Voltar';
import { mensagemDe } from '../consultas';
import { resumoDasParcelas } from '../formatar';
import {
  useCartoes,
  useCategorias,
  type CompraParcelada,
  type ContaFixa,
  type ContaFutura,
  type Entrada,
} from '../leituras';
import { CabDaFolha } from './Cartoes';
import { noCampo, soOQueMudou } from './edicao';

type Tipo = 'gasto' | 'entrada' | 'conta_fixa' | 'conta_futura';

const TIPOS: { tipo: Tipo; rotulo: string; icone: string }[] = [
  { tipo: 'gasto', rotulo: 'Gasto', icone: ICONE.sacola },
  { tipo: 'entrada', rotulo: 'Entrada', icone: ICONE.entra },
  { tipo: 'conta_fixa', rotulo: 'Conta fixa', icone: ICONE.cal },
  { tipo: 'conta_futura', rotulo: 'Conta futura', icone: ICONE.relogio },
];

/** O que o aviso de baixo mostra depois de salvar: o texto e a operação do Desfazer. */
export type AoSalvar = (texto: string, operacaoId: number) => void;

export function Novo({
  aoFechar,
  aoSalvar,
  semGasto = false,
}: {
  aoFechar: () => void;
  aoSalvar: AoSalvar;
  /** Em Ajustes, "Entradas e contas" não oferece o gasto. */
  semGasto?: boolean;
}) {
  // O formulário é uma camada: o "voltar" do celular volta ao menu, em vez de fechar a folha.
  const passo = useCamada<Tipo>();
  // Do mais recente para o mais antigo: é no primeiro que a folha põe o foco. Os outros ficam montados e desligados,
  // para guardar o que a pessoa já digitou.
  const [abertos, setAbertos] = useState<Tipo[]>([]);
  const [saindo, setSaindo] = useState(false);
  // Saindo, o formulário fica na tela até a folha fechar: o menu não pisca.
  const tipo = saindo ? abertos[0] : passo.aberta;

  function abrir(novo: Tipo) {
    setAbertos((antes) => [novo, ...antes.filter((t) => t !== novo)]);
    passo.abrir(novo);
  }

  // Duas camadas, duas casas no histórico: a do formulário sai primeiro, e a da folha depois dela.
  function fecharTudo() {
    if (passo.aberta === null) return aoFechar();
    setSaindo(true);
    passo.fechar();
  }
  useEffect(() => {
    if (saindo && passo.aberta === null) aoFechar();
  }, [saindo, passo.aberta, aoFechar]);

  function salvo(textoDoAviso: string, operacaoId: number) {
    fecharTudo();
    aoSalvar(textoDoAviso, operacaoId);
  }

  return (
    <Folha rotulo="Novo" aoFechar={fecharTudo} focar={tipo}>
      {tipo ? (
        <Voltar aoVoltar={passo.fechar} />
      ) : (
        <>
          <CabDaFolha titulo="Novo" aoFechar={fecharTudo} />
          <div className="card menu">
            {TIPOS.filter((t) => !(semGasto && t.tipo === 'gasto')).map((t) => (
              <ItemDoMenu key={t.tipo} rotulo={t.rotulo} icone={t.icone} aoTocar={() => abrir(t.tipo)} />
            ))}
          </div>
        </>
      )}
      {abertos.map((t) => (
        <fieldset key={t} className="passo" hidden={t !== tipo} disabled={t !== tipo}>
          {t === 'gasto' && (
            <ComRascunho nome="gasto">
              <FormGasto aoSalvar={salvo} />
            </ComRascunho>
          )}
          {t === 'entrada' && (
            <ComRascunho nome="entrada">
              <FormEntrada aoSalvar={(r) => salvo('Entrada salva', r.operacao_id)} />
            </ComRascunho>
          )}
          {t === 'conta_fixa' && (
            <ComRascunho nome="conta-fixa">
              <FormContaFixa aoSalvar={(r) => salvo('Conta fixa salva', r.operacao_id)} />
            </ComRascunho>
          )}
          {t === 'conta_futura' && (
            <ComRascunho nome="conta-futura">
              <FormContaFutura aoSalvar={(r) => salvo('Conta futura salva', r.operacao_id)} />
            </ComRascunho>
          )}
        </fieldset>
      ))}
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

/** O envio de um formulário: salva e chama `aoSalvar` com a resposta. O erro fica no comando. */
function useEnvio(invalida: readonly Leitura[]) {
  const comando = useComando(invalida);
  async function enviar<T>(
    caminho: string,
    corpo: unknown,
    aoSalvar: (r: RespostaDeMudanca<T>) => void,
    metodo: 'POST' | 'PATCH' = 'POST',
  ) {
    const resposta = await comando.executar<RespostaDeMudanca<T>>(metodo, caminho, corpo);
    if (resposta) aoSalvar(resposta);
  }
  return {
    comando,
    enviar,
    /** Corrige o que já existe: só o que mudou. Nada mudou, nada a salvar (e nenhum Desfazer à toa). */
    async corrigir<T extends { id: number }>(
      recurso: string,
      antes: T,
      dados: Partial<T>,
      { aoSalvar, semMudanca }: AoCorrigir,
    ) {
      const mudou = soOQueMudou(antes, dados);
      if (Object.keys(mudou).length === 0) return semMudanca?.();
      await enviar(`${recurso}/${antes.id}`, mudou, aoSalvar, 'PATCH');
    },
  };
}

interface AoCorrigir {
  aoSalvar: (r: RespostaDeMudanca) => void;
  /** Só ao corrigir: a pessoa tocou em Salvar sem mudar nada. */
  semMudanca?: () => void;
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
  const { inicial } = useRascunho();
  const [forma, setForma] = useState(() => inicial('forma_pagamento', 'pix'));
  const [parcelado, setParcelado] = useState(() => inicial('parcelado', '') === '1');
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
          <input
            name="descricao"
            placeholder="Ex.: Mercado"
            autoComplete="off"
            defaultValue={inicial('descricao', '')}
          />
        </Campo>
        <div className="duas">
          <Campo rotulo={parcelado ? 'Valor total (R$)' : 'Valor (R$)'} nome={campoValor} comando={comando}>
            <input
              name="valor"
              inputMode="decimal"
              placeholder="0,00"
              autoComplete="off"
              defaultValue={inicial('valor', '')}
            />
          </Campo>
          <Campo rotulo={noCartao ? 'Data da compra' : 'Data'} nome={campoData} comando={comando}>
            <input name="data" type="date" defaultValue={inicial('data', hojeEmSaoPaulo(new Date()))} />
          </Campo>
        </div>
        <Campo rotulo="Categoria" nome="categoria_id" comando={comando}>
          {/* As categorias chegaram: o campo recomeça, para achar a do rascunho. O mesmo no cartão. */}
          <select
            key={String(categorias.isPending)}
            name="categoria_id"
            disabled={categorias.isPending}
            defaultValue={inicial('categoria_id', String(deGasto[0]?.id ?? ''))}
          >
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
              <select
                key={String(cartoes.isPending)}
                name="cartao_id"
                defaultValue={inicial('cartao_id', '')}
                disabled={cartoes.isPending}
              >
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
          <input
            type="checkbox"
            name="parcelado"
            checked={parcelado}
            onChange={(e) => setParcelado(e.target.checked)}
          />
          <span>Parcelado</span>
        </label>
        {parcelado && (
          <Campo rotulo="Número de parcelas" nome="numero_parcelas" comando={comando}>
            <input
              name="numero_parcelas"
              inputMode="numeric"
              placeholder="Ex.: 3"
              autoComplete="off"
              defaultValue={inicial('numero_parcelas', '')}
            />
          </Campo>
        )}
      </Formulario>
    </>
  );
}

// ---------- entrada (POST /api/v1/entradas; corrigir: PATCH) ----------

const TIPOS_DE_ENTRADA = [
  ['salario', 'Salário'],
  ['freela', 'Freela'],
  ['extra', 'Extra'],
  ['outro', 'Outro'],
] as const;

export function FormEntrada({ entrada, ...ao }: { entrada?: Entrada } & AoCorrigir) {
  const { comando, enviar, corrigir } = useEnvio(['mes', 'entradas']);
  const { inicial } = useRascunho();
  // A de um mês só pode não ter os dias (o chat cadastra assim).
  const umMesSo = entrada?.recorrente === 0;

  function aoEnviar(form: HTMLFormElement) {
    const campos: Record<string, string> = {};
    const nome = texto(form, 'nome').trim();
    if (!nome) campos.nome = 'Dê um nome.';
    const valor = lerValor(texto(form, 'valor'), campos);
    const dia = (campo: string) =>
      umMesSo && !texto(form, campo).trim() ? null : lerDia(texto(form, campo), campo, campos);
    const inicio = dia('dia_inicio');
    const fim = dia('dia_fim');
    if (inicio !== null && fim !== null && fim < inicio)
      campos.dia_fim = 'Precisa ser depois do primeiro dia.';
    if (Object.keys(campos).length > 0 || valor === null) return comando.recusar(campos);
    const dados = {
      nome,
      tipo: texto(form, 'tipo'),
      valor_centavos: valor,
      certeza: marcado(form, 'incerta') ? ('incerta' as const) : ('certa' as const),
      dia_inicio: inicio,
      dia_fim: fim,
    };
    if (entrada) void corrigir('/api/v1/entradas', entrada, dados, ao);
    else void enviar('/api/v1/entradas', { ...dados, recorrente: 1 }, ao.aoSalvar);
  }

  return (
    <>
      {!entrada && <h3>Nova entrada</h3>}
      <Formulario comando={comando} botao="Salvar" aoEnviar={aoEnviar}>
        <Campo rotulo="Nome" nome="nome" comando={comando}>
          <input
            name="nome"
            placeholder="Ex.: Salário"
            autoComplete="off"
            defaultValue={inicial('nome', entrada?.nome ?? '')}
          />
        </Campo>
        <Campo rotulo="Tipo" nome="tipo" comando={comando}>
          <select name="tipo" defaultValue={inicial('tipo', entrada?.tipo ?? 'salario')}>
            {TIPOS_DE_ENTRADA.map(([valor, rotulo]) => (
              <option key={valor} value={valor}>
                {rotulo}
              </option>
            ))}
          </select>
        </Campo>
        <Campo rotulo="Valor (R$)" nome="valor_centavos" comando={comando}>
          <input
            name="valor"
            inputMode="decimal"
            placeholder="0,00"
            autoComplete="off"
            defaultValue={inicial('valor', entrada ? noCampo(entrada.valor_centavos) : '')}
          />
        </Campo>
        <div className="duas">
          <Campo rotulo="Cai do dia" nome="dia_inicio" comando={comando}>
            <input
              name="dia_inicio"
              inputMode="numeric"
              autoComplete="off"
              defaultValue={inicial('dia_inicio', String(entrada?.dia_inicio ?? ''))}
            />
          </Campo>
          <Campo rotulo="Até o dia" nome="dia_fim" comando={comando}>
            <input
              name="dia_fim"
              inputMode="numeric"
              autoComplete="off"
              defaultValue={inicial('dia_fim', String(entrada?.dia_fim ?? ''))}
            />
          </Campo>
        </div>
        <label className="chk">
          <input
            type="checkbox"
            name="incerta"
            defaultChecked={inicial('incerta', entrada?.certeza === 'incerta' ? '1' : '') === '1'}
          />
          <span>Incerta (freela não garantido): só conta quando cair</span>
        </label>
      </Formulario>
    </>
  );
}

// ---------- conta fixa (POST /api/v1/contas-fixas; corrigir: PATCH) ----------

const TIPOS_DE_CONTA = [
  ['moradia', 'Moradia'],
  ['internet_telefone', 'Internet e telefone'],
  ['assinaturas', 'Assinaturas'],
  ['educacao', 'Educação'],
  ['transporte', 'Transporte'],
  ['saude', 'Saúde'],
  ['outro', 'Outro'],
] as const;

export function FormContaFixa({ conta, ...ao }: { conta?: ContaFixa } & AoCorrigir) {
  const { comando, enviar, corrigir } = useEnvio(['mes', 'contas-fixas']);
  const { inicial } = useRascunho();

  function aoEnviar(form: HTMLFormElement) {
    const campos: Record<string, string> = {};
    const nome = texto(form, 'nome').trim();
    if (!nome) campos.nome = 'Dê um nome.';
    const valor = lerValor(texto(form, 'valor'), campos);
    const dia = lerDia(texto(form, 'dia_vencimento'), 'dia_vencimento', campos);
    if (Object.keys(campos).length > 0 || valor === null || dia === null) return comando.recusar(campos);
    const nomeNoExtrato = texto(form, 'nome_extrato').trim();
    const dados = {
      nome,
      tipo: texto(form, 'tipo'),
      valor_centavos: valor,
      valor_varia: marcado(form, 'valor_varia') ? (1 as const) : (0 as const),
      dia_vencimento: dia,
    };
    if (conta) {
      // Apagar o nome no extrato também é uma correção.
      const comExtrato = { ...dados, nome_extrato: nomeNoExtrato || null };
      return void corrigir('/api/v1/contas-fixas', conta, comExtrato, ao);
    }
    void enviar(
      '/api/v1/contas-fixas',
      { ...dados, ...(nomeNoExtrato ? { nome_extrato: nomeNoExtrato } : {}) },
      ao.aoSalvar,
    );
  }

  return (
    <>
      {!conta && <h3>Nova conta fixa</h3>}
      <Formulario comando={comando} botao="Salvar" aoEnviar={aoEnviar}>
        <Campo rotulo="Nome" nome="nome" comando={comando}>
          <input
            name="nome"
            placeholder="Ex.: Aluguel"
            autoComplete="off"
            defaultValue={inicial('nome', conta?.nome ?? '')}
          />
        </Campo>
        <Campo rotulo="Tipo" nome="tipo" comando={comando}>
          <select name="tipo" defaultValue={inicial('tipo', conta?.tipo ?? 'moradia')}>
            {TIPOS_DE_CONTA.map(([valor, rotulo]) => (
              <option key={valor} value={valor}>
                {rotulo}
              </option>
            ))}
          </select>
        </Campo>
        <div className="duas">
          <Campo rotulo="Valor (R$)" nome="valor_centavos" comando={comando}>
            <input
              name="valor"
              inputMode="decimal"
              placeholder="0,00"
              autoComplete="off"
              defaultValue={inicial('valor', conta ? noCampo(conta.valor_centavos) : '')}
            />
          </Campo>
          <Campo rotulo="Vence dia" nome="dia_vencimento" comando={comando}>
            <input
              name="dia_vencimento"
              inputMode="numeric"
              autoComplete="off"
              defaultValue={inicial('dia_vencimento', String(conta?.dia_vencimento ?? ''))}
            />
          </Campo>
        </div>
        <Campo rotulo="Nome no extrato (opcional)" nome="nome_extrato" comando={comando}>
          <input
            name="nome_extrato"
            placeholder="Ex.: PIX IMOBILIARIA SOL"
            autoComplete="off"
            defaultValue={inicial('nome_extrato', conta?.nome_extrato ?? '')}
          />
        </Campo>
        <label className="chk">
          <input
            type="checkbox"
            name="valor_varia"
            defaultChecked={inicial('valor_varia', conta?.valor_varia === 1 ? '1' : '') === '1'}
          />
          <span>O valor varia (luz, água): use um valor aproximado</span>
        </label>
      </Formulario>
    </>
  );
}

// ---------- conta futura (POST /api/v1/contas-futuras; corrigir: PATCH) ----------

export function FormContaFutura({ conta, ...ao }: { conta?: ContaFutura } & AoCorrigir) {
  const { comando, enviar, corrigir } = useEnvio(['mes', 'contas-futuras']);
  const { inicial } = useRascunho();
  const categorias = useCategorias();
  const deGasto = (categorias.data ?? []).filter((c) => c.tipo === 'gasto');

  function aoEnviar(form: HTMLFormElement) {
    const campos: Record<string, string> = {};
    const descricao = texto(form, 'descricao').trim();
    if (!descricao) campos.descricao = 'Diga o que é.';
    const valor = lerValor(texto(form, 'valor'), campos);
    const vencimento = texto(form, 'vencimento');
    if (!vencimento) campos.vencimento = 'Escolha a data.';
    if (Object.keys(campos).length > 0 || valor === null) return comando.recusar(campos);
    const dados = {
      descricao,
      valor_centavos: valor,
      vencimento,
      categoria_id: Number(texto(form, 'categoria_id')) || null,
    };
    if (conta) return void corrigir('/api/v1/contas-futuras', conta, dados, ao);
    void enviar('/api/v1/contas-futuras', dados, ao.aoSalvar);
  }

  return (
    <>
      {!conta && (
        <>
          <h3>Nova conta futura</h3>
          <p className="sub">Vem uma vez só, com data: IPVA, matrícula. Já pesa no mês em que vence.</p>
        </>
      )}
      <Formulario comando={comando} botao="Salvar" aoEnviar={aoEnviar}>
        <Campo rotulo="O que é" nome="descricao" comando={comando}>
          <input
            name="descricao"
            placeholder="Ex.: IPVA"
            autoComplete="off"
            defaultValue={inicial('descricao', conta?.descricao ?? '')}
          />
        </Campo>
        <div className="duas">
          <Campo rotulo="Valor (R$)" nome="valor_centavos" comando={comando}>
            <input
              name="valor"
              inputMode="decimal"
              placeholder="0,00"
              autoComplete="off"
              defaultValue={inicial('valor', conta ? noCampo(conta.valor_centavos) : '')}
            />
          </Campo>
          <Campo rotulo="Vence em" nome="vencimento" comando={comando}>
            <input
              name="vencimento"
              type="date"
              defaultValue={inicial('vencimento', conta?.vencimento ?? '')}
            />
          </Campo>
        </div>
        <Campo rotulo="Categoria (opcional)" nome="categoria_id" comando={comando}>
          {/* As categorias chegaram: o campo recomeça, para achar a que estava escolhida. */}
          <select
            key={String(categorias.data === undefined)}
            name="categoria_id"
            defaultValue={inicial('categoria_id', String(conta?.categoria_id ?? ''))}
          >
            <option value="">Sem categoria</option>
            {/* A lista não chegou, ou a categoria foi excluída: salvar outro campo não pode apagar a dela. */}
            {conta?.categoria_id != null && !deGasto.some((c) => c.id === conta.categoria_id) && (
              <option value={conta.categoria_id}>A mesma categoria</option>
            )}
            {deGasto.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
        </Campo>
      </Formulario>
    </>
  );
}
