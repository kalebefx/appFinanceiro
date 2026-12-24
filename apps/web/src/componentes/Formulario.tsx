// As peças dos formulários (Novo, Cartões, Parcelados, Banco): o formulário com o botão e o erro, o campo
// com o problema debaixo dele, e a leitura dos valores digitados. Nenhuma conta: o valor só vira centavos.
import { paraCentavos, type Centavos } from '@appfinanceiro/core';
import {
  cloneElement,
  useEffect,
  useId,
  useRef,
  type FormEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Comando } from '../comando';
import { conferirSessao } from '../consultas';
import { useRascunho } from './Rascunho';

export function Formulario({
  comando,
  botao,
  aoEnviar,
  children,
}: {
  comando: Comando;
  botao: string;
  aoEnviar: (form: HTMLFormElement) => void;
  children: ReactNode;
}) {
  // O primeiro campo com problema recebe o foco: numa folha comprida, ele pode estar fora da tela.
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (comando.erro) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [comando.erro]);

  const { abrirFormulario } = comando;
  useEffect(() => abrirFormulario(), [abrirFormulario]);

  // Fechou sem entrar de novo: agora sim o app troca pelo Entrar.
  const cliente = useQueryClient();
  const semSessao = comando.erro?.semSessao === true;
  useEffect(() => {
    if (semSessao) return () => conferirSessao(cliente);
  }, [semSessao, cliente]);

  // Também depois de cada desenho: nem toda escolha é um campo que avisa que mudou (ex.: "Valor da parcela").
  const { guardar } = useRascunho();
  useEffect(() => {
    if (form.current) guardar(form.current);
  });

  function aoSubmeter(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    aoEnviar(e.currentTarget);
  }
  return (
    <form
      ref={form}
      className="form"
      noValidate
      onSubmit={aoSubmeter}
      onChange={(e) => guardar(e.currentTarget)}
    >
      {children}
      {comando.erro && (
        <p className="erro" role="alert">
          {comando.erro.mensagem}
        </p>
      )}
      {semSessao && (
        <p className="fraco">
          <a className="link" href="/api/v1/sessao/google" target="_blank" rel="noopener">
            Entrar em outra aba
          </a>{' '}
          Depois volte aqui e toque em {botao}: o que você digitou continua.
        </p>
      )}
      <button
        className="btn"
        disabled={comando.executando || !comando.conectado}
        aria-busy={comando.executando}
      >
        {botao}
      </button>
      {!comando.conectado && <p className="fraco">Sem conexão. Dá para salvar quando a internet voltar.</p>}
    </form>
  );
}

export function Campo({
  rotulo,
  nome,
  comando,
  children,
}: {
  rotulo: string;
  /** O nome do campo na API: é onde o servidor diz o que está errado. */
  nome: string;
  comando: Comando;
  /** Um campo só (input ou select): ele ganha a ligação com o erro, para o leitor de tela ler junto. */
  children: ReactElement<{ 'aria-describedby'?: string | undefined; 'aria-invalid'?: boolean | undefined }>;
}) {
  const id = useId();
  const problema = comando.erro?.campos[nome];
  return (
    <div className="campo">
      <label className="campo">
        {rotulo}
        {cloneElement(children, {
          'aria-describedby': problema ? id : undefined,
          'aria-invalid': problema ? true : undefined,
        })}
      </label>
      {problema && (
        <span className="erro" id={id}>
          {problema}
        </span>
      )}
    </div>
  );
}

export function texto(form: HTMLFormElement, nome: string): string {
  const campo = form.elements.namedItem(nome);
  return campo instanceof HTMLInputElement || campo instanceof HTMLSelectElement ? campo.value : '';
}

export function marcado(form: HTMLFormElement, nome: string): boolean {
  const campo = form.elements.namedItem(nome);
  return campo instanceof HTMLInputElement && campo.checked;
}

/** O teclado de número do celular às vezes só tem ponto: "19.90" é 19,90. Já "1.000" é mil. */
function arrumar(texto: string): string {
  return texto
    .replace(/\s|R\$/g, '')
    .replace(/^(\d+)\.(\d{1,2})$/, '$1,$2')
    .replace(/^,/, '0,')
    .replace(/[.,]$/, '');
}

/** O valor digitado, em centavos. Fora do formato, erro. */
export const emCentavos = (digitado: string): Centavos => paraCentavos(arrumar(digitado));

/** "19,90" → 1990. Vazio ou fora do formato marca o erro em `campos[campo]`. */
export function lerValor(
  texto: string,
  campos: Record<string, string>,
  campo = 'valor_centavos',
): Centavos | null {
  try {
    const valor = emCentavos(texto);
    if (valor > 0) return valor;
    campos[campo] = 'O valor precisa ser maior que zero.';
  } catch {
    const grande = /^[\d.,\s]{17,}$/.test(texto);
    campos[campo] =
      texto.trim() === ''
        ? 'Digite o valor.'
        : grande
          ? 'Esse valor é grande demais.'
          : 'Use o formato 19,90.';
  }
  return null;
}

/** Um número inteiro de `min` a `max`, ou o erro em `campos[campo]`. */
export function lerInteiro(
  texto: string,
  campo: string,
  campos: Record<string, string>,
  min: number,
  max: number,
  mensagem: string,
): number | null {
  const n = Number(texto);
  if (texto.trim() !== '' && Number.isInteger(n) && n >= min && n <= max) return n;
  campos[campo] = mensagem;
  return null;
}

export function lerDia(texto: string, campo: string, campos: Record<string, string>): number | null {
  return lerInteiro(texto, campo, campos, 1, 31, 'Um dia de 1 a 31.');
}
