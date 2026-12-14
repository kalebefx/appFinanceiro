// "+ Novo": a folha que sobe por baixo com o gasto, a entrada e a conta fixa (RF01, RF02, RF05, RF07, RF10, RF11).
import { hojeEmSaoPaulo, paraCentavos, type Centavos } from '@appfinanceiro/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ErroDaApi, novaChave, pedir } from '../api';
import { useConectado } from '../componentes/SemConexao';
import { mensagemDe } from '../consultas';

type Tipo = 'gasto' | 'entrada' | 'conta_fixa';

interface RespostaDeMudanca {
  operacao_id: number;
}

interface Categoria {
  id: number;
  nome: string;
  tipo: 'gasto' | 'entrada';
}

export function Novo({
  aoFechar,
  aoSalvar,
}: {
  aoFechar: () => void;
  aoSalvar: (texto: string, operacaoId: number) => void;
}) {
  const [tipo, setTipo] = useState<Tipo | null>(null);
  const folha = useRef<HTMLDivElement>(null);

  // Esc fecha; o foco vai para o primeiro campo ou botão da folha.
  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => e.key === 'Escape' && aoFechar();
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [aoFechar]);
  useEffect(() => {
    folha.current?.querySelector<HTMLElement>('input, select, button.linha-m')?.focus();
  }, [tipo]);

  function salvo(texto: string) {
    return (r: RespostaDeMudanca) => {
      aoFechar();
      aoSalvar(texto, r.operacao_id);
    };
  }

  return (
    <>
      <div className="veu" onClick={aoFechar} aria-hidden="true" />
      <div className="folha" role="dialog" aria-modal="true" aria-label="Novo" ref={folha}>
        <div className="alca" aria-hidden="true" />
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
            <Icone d="m15 18-6-6 6-6" /> Voltar
          </button>
        )}
        {tipo === 'gasto' && <FormGasto aoSalvar={salvo('Gasto anotado')} />}
        {tipo === 'entrada' && <FormEntrada aoSalvar={salvo('Entrada salva')} />}
        {tipo === 'conta_fixa' && <FormContaFixa aoSalvar={salvo('Conta fixa salva')} />}
      </div>
    </>
  );
}

function ItemDoMenu({ rotulo, icone, aoTocar }: { rotulo: string; icone: string; aoTocar: () => void }) {
  return (
    <button type="button" className="linha-m" onClick={aoTocar}>
      <span className="ico">
        <Icone d={icone} />
      </span>
      <span className="t">{rotulo}</span>
      <Icone d="m9 18 6-6-6-6" tamanho={16} />
    </button>
  );
}

// ---------- o envio, igual nos três formulários ----------

interface ErroDoForm {
  mensagem: string;
  campos: Record<string, string>;
}

/**
 * Manda o POST com uma chave por toque (RN28). Se a rede cair, a chave fica e o próximo toque reenvia a mesma;
 * se a pessoa mexer no formulário, o próximo toque é outro comando e ganha chave nova.
 */
function useEnvio(caminho: string, aoSalvar: (r: RespostaDeMudanca) => void) {
  const cliente = useQueryClient();
  const conectado = useConectado();
  const chave = useRef<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<ErroDoForm | null>(null);

  async function enviar(corpo: unknown) {
    chave.current ??= novaChave();
    setSalvando(true);
    setErro(null);
    try {
      const resposta = await pedir<RespostaDeMudanca>('POST', caminho, corpo, { chave: chave.current });
      chave.current = null;
      void cliente.invalidateQueries({ queryKey: ['mes'] });
      aoSalvar(resposta);
    } catch (e) {
      if (!(e instanceof ErroDaApi && e.codigo === 'SEM_CONEXAO')) chave.current = null;
      setErro({ mensagem: mensagemDe(e), campos: e instanceof ErroDaApi ? e.campos : {} });
    } finally {
      setSalvando(false);
    }
  }

  return {
    enviar,
    salvando,
    erro,
    conectado,
    /** Erro achado antes de enviar (campo vazio, valor fora do formato). */
    recusar: (campos: Record<string, string>) => setErro({ mensagem: 'Confira o que está marcado.', campos }),
    mudou: () => {
      chave.current = null;
    },
  };
}

type Envio = ReturnType<typeof useEnvio>;

function lerValor(texto: string, campos: Record<string, string>): Centavos | null {
  try {
    const valor = paraCentavos(texto);
    if (valor > 0) return valor;
    campos.valor_centavos = 'O valor precisa ser maior que zero.';
  } catch {
    campos.valor_centavos = texto.trim() === '' ? 'Digite o valor.' : 'Use o formato 19,90.';
  }
  return null;
}

function lerDia(texto: string, campo: string, campos: Record<string, string>): number | null {
  const dia = Number(texto);
  if (texto.trim() !== '' && Number.isInteger(dia) && dia >= 1 && dia <= 31) return dia;
  campos[campo] = 'Um dia de 1 a 31.';
  return null;
}

function Formulario({
  envio,
  botao,
  aoEnviar,
  children,
}: {
  envio: Envio;
  botao: string;
  aoEnviar: (form: HTMLFormElement) => void;
  children: ReactNode;
}) {
  function aoSubmeter(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    aoEnviar(e.currentTarget);
  }
  return (
    <form className="form" noValidate onSubmit={aoSubmeter} onChange={envio.mudou}>
      {children}
      {envio.erro && (
        <p className="erro" role="alert">
          {envio.erro.mensagem}
        </p>
      )}
      <button className="btn" disabled={envio.salvando || !envio.conectado} aria-busy={envio.salvando}>
        {botao}
      </button>
      {!envio.conectado && <p className="fraco">Sem conexão. Dá para salvar quando a internet voltar.</p>}
    </form>
  );
}

function Campo({
  rotulo,
  nome,
  envio,
  children,
}: {
  rotulo: string;
  nome: string;
  envio: Envio;
  children: ReactNode;
}) {
  const problema = envio.erro?.campos[nome];
  return (
    <label className="campo">
      {rotulo}
      {children}
      {problema && <span className="erro">{problema}</span>}
    </label>
  );
}

function texto(form: HTMLFormElement, nome: string): string {
  const campo = form.elements.namedItem(nome);
  return campo instanceof HTMLInputElement || campo instanceof HTMLSelectElement ? campo.value : '';
}

function marcado(form: HTMLFormElement, nome: string): boolean {
  const campo = form.elements.namedItem(nome);
  return campo instanceof HTMLInputElement && campo.checked;
}

// ---------- gasto (POST /api/v1/lancamentos) ----------

const FORMAS = [
  ['pix', 'Pix'],
  ['debito', 'Débito'],
  ['dinheiro', 'Dinheiro'],
  ['outro', 'Outro'],
] as const;

function FormGasto({ aoSalvar }: { aoSalvar: (r: RespostaDeMudanca) => void }) {
  const envio = useEnvio('/api/v1/lancamentos', aoSalvar);
  const categorias = useQuery({
    queryKey: ['categorias'],
    queryFn: () => pedir<Categoria[]>('GET', '/api/v1/categorias'),
  });
  const deGasto = (categorias.data ?? []).filter((c) => c.tipo === 'gasto');

  function aoEnviar(form: HTMLFormElement) {
    const campos: Record<string, string> = {};
    const descricao = texto(form, 'descricao').trim();
    if (!descricao) campos.descricao = 'Diga o que foi.';
    const valor = lerValor(texto(form, 'valor'), campos);
    const data = texto(form, 'data');
    if (!data) campos.data = 'Escolha a data.';
    const categoria = Number(texto(form, 'categoria_id'));
    if (!categoria) campos.categoria_id = 'Escolha a categoria.';
    if (Object.keys(campos).length > 0 || valor === null) return envio.recusar(campos);
    void envio.enviar({
      sentido: 'sai',
      valor_centavos: valor,
      data,
      descricao,
      categoria_id: categoria,
      forma_pagamento: texto(form, 'forma_pagamento'),
    });
  }

  return (
    <>
      <h3>Novo gasto</h3>
      <Formulario envio={envio} botao="Anotar" aoEnviar={aoEnviar}>
        <Campo rotulo="O que foi" nome="descricao" envio={envio}>
          <input name="descricao" placeholder="Ex.: Mercado" autoComplete="off" />
        </Campo>
        <div className="duas">
          <Campo rotulo="Valor (R$)" nome="valor_centavos" envio={envio}>
            <input name="valor" inputMode="decimal" placeholder="0,00" autoComplete="off" />
          </Campo>
          <Campo rotulo="Data" nome="data" envio={envio}>
            <input name="data" type="date" defaultValue={hojeEmSaoPaulo(new Date())} />
          </Campo>
        </div>
        <Campo rotulo="Categoria" nome="categoria_id" envio={envio}>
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
        <Campo rotulo="Forma de pagamento" nome="forma_pagamento" envio={envio}>
          <select name="forma_pagamento" defaultValue="pix">
            {FORMAS.map(([valor, rotulo]) => (
              <option key={valor} value={valor}>
                {rotulo}
              </option>
            ))}
          </select>
        </Campo>
        <p className="fraco">Cartão de crédito entra na próxima versão.</p>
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
  const envio = useEnvio('/api/v1/entradas', aoSalvar);

  function aoEnviar(form: HTMLFormElement) {
    const campos: Record<string, string> = {};
    const nome = texto(form, 'nome').trim();
    if (!nome) campos.nome = 'Dê um nome.';
    const valor = lerValor(texto(form, 'valor'), campos);
    const inicio = lerDia(texto(form, 'dia_inicio'), 'dia_inicio', campos);
    const fim = lerDia(texto(form, 'dia_fim'), 'dia_fim', campos);
    if (inicio !== null && fim !== null && fim < inicio)
      campos.dia_fim = 'Precisa ser depois do primeiro dia.';
    if (Object.keys(campos).length > 0 || valor === null) return envio.recusar(campos);
    void envio.enviar({
      nome,
      tipo: texto(form, 'tipo'),
      valor_centavos: valor,
      certeza: marcado(form, 'incerta') ? 'incerta' : 'certa',
      recorrente: 1,
      dia_inicio: inicio,
      dia_fim: fim,
    });
  }

  return (
    <>
      <h3>Nova entrada</h3>
      <Formulario envio={envio} botao="Salvar" aoEnviar={aoEnviar}>
        <Campo rotulo="Nome" nome="nome" envio={envio}>
          <input name="nome" placeholder="Ex.: Salário" autoComplete="off" />
        </Campo>
        <Campo rotulo="Tipo" nome="tipo" envio={envio}>
          <select name="tipo" defaultValue="salario">
            {TIPOS_DE_ENTRADA.map(([valor, rotulo]) => (
              <option key={valor} value={valor}>
                {rotulo}
              </option>
            ))}
          </select>
        </Campo>
        <Campo rotulo="Valor (R$)" nome="valor_centavos" envio={envio}>
          <input name="valor" inputMode="decimal" placeholder="0,00" autoComplete="off" />
        </Campo>
        <div className="duas">
          <Campo rotulo="Cai do dia" nome="dia_inicio" envio={envio}>
            <input name="dia_inicio" inputMode="numeric" autoComplete="off" />
          </Campo>
          <Campo rotulo="Até o dia" nome="dia_fim" envio={envio}>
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
  const envio = useEnvio('/api/v1/contas-fixas', aoSalvar);

  function aoEnviar(form: HTMLFormElement) {
    const campos: Record<string, string> = {};
    const nome = texto(form, 'nome').trim();
    if (!nome) campos.nome = 'Dê um nome.';
    const valor = lerValor(texto(form, 'valor'), campos);
    const dia = lerDia(texto(form, 'dia_vencimento'), 'dia_vencimento', campos);
    if (Object.keys(campos).length > 0 || valor === null) return envio.recusar(campos);
    const nomeNoExtrato = texto(form, 'nome_extrato').trim();
    void envio.enviar({
      nome,
      tipo: texto(form, 'tipo'),
      valor_centavos: valor,
      valor_varia: marcado(form, 'valor_varia') ? 1 : 0,
      dia_vencimento: dia,
      ...(nomeNoExtrato ? { nome_extrato: nomeNoExtrato } : {}),
    });
  }

  return (
    <>
      <h3>Nova conta fixa</h3>
      <Formulario envio={envio} botao="Salvar" aoEnviar={aoEnviar}>
        <Campo rotulo="Nome" nome="nome" envio={envio}>
          <input name="nome" placeholder="Ex.: Aluguel" autoComplete="off" />
        </Campo>
        <Campo rotulo="Tipo" nome="tipo" envio={envio}>
          <select name="tipo" defaultValue="moradia">
            {TIPOS_DE_CONTA.map(([valor, rotulo]) => (
              <option key={valor} value={valor}>
                {rotulo}
              </option>
            ))}
          </select>
        </Campo>
        <div className="duas">
          <Campo rotulo="Valor (R$)" nome="valor_centavos" envio={envio}>
            <input name="valor" inputMode="decimal" placeholder="0,00" autoComplete="off" />
          </Campo>
          <Campo rotulo="Vence dia" nome="dia_vencimento" envio={envio}>
            <input name="dia_vencimento" inputMode="numeric" autoComplete="off" />
          </Campo>
        </div>
        <Campo rotulo="Nome no extrato (opcional)" nome="nome_extrato" envio={envio}>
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

// ---------- ícones (os do protótipo) ----------

export const ICONE = {
  sacola: 'M6 7h12l-1 13H7zM9 7a3 3 0 0 1 6 0',
  entra: 'M17 7 7 17M17 17H7V7',
  cal: 'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM16 2v4M8 2v4M3 10h18',
};

export function Icone({ d, tamanho = 18 }: { d: string; tamanho?: number }) {
  return (
    <svg
      width={tamanho}
      height={tamanho}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}
