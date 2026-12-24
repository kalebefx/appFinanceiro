// O rascunho de um formulário: fechar o app no meio não perde o que foi digitado. O `ComRascunho` fica em volta do
// formulário, o `Formulario` guarda o que mudou, e os campos começam pelo `inicial` do `useRascunho`.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { apagarFormulario, guardarFormulario, lerFormulario, type Valores } from '../rascunho';

interface Rascunho {
  versao: string;
  /** Voltou algo de antes: os campos não são os do registro. */
  restaurado: boolean;
  /** O valor com que o campo começa: o do rascunho ou o `padrao`. Só o campo que passa por aqui é guardado. */
  inicial: (campo: string, padrao: string) => string;
  /**
   * Guarda os campos como estão, também a data que ninguém mexeu: amanhã, o "hoje" seria outro. Tudo igual ao padrão,
   * nada guardado.
   */
  guardar: (form: HTMLFormElement) => void;
  apagar: () => void;
}

const SEM_RASCUNHO: Rascunho = {
  versao: '',
  restaurado: false,
  inicial: (_campo, padrao) => padrao,
  guardar: () => {},
  apagar: () => {},
};

const Contexto = createContext(SEM_RASCUNHO);

export const useRascunho = () => useContext(Contexto);

function abrir(nome: string, versao: string): Rascunho {
  const lido = lerFormulario(nome, versao);
  const padroes = new Map<string, string>();
  let valores: Valores = lido ?? {};
  // O que está no aparelho: só se grava de novo o que mudou, para as 24 horas contarem de quando a pessoa digitou.
  // Nada lido também grava uma vez: tira o rascunho que ficou de outra versão do registro.
  let gravado = lido && JSON.stringify(lido);

  return {
    versao,
    restaurado: lido !== null,
    inicial(campo, padrao) {
      padroes.set(campo, padrao);
      return lido?.[campo] ?? padrao;
    },
    guardar(form) {
      const novos = { ...valores };
      let mudou = false;
      for (const campo of form.elements) {
        if (!(campo instanceof HTMLInputElement || campo instanceof HTMLSelectElement)) continue;
        const padrao = padroes.get(campo.name);
        if (padrao === undefined) continue;
        const valor =
          campo instanceof HTMLInputElement && campo.type === 'checkbox'
            ? campo.checked
              ? '1'
              : ''
            : campo.value;
        const espera = valor === padrao && esperaAOpcao(campo, novos[campo.name]);
        if (!espera) novos[campo.name] = valor;
        if (espera || valor !== padrao) mudou = true;
      }
      valores = mudou ? novos : {};
      const texto = JSON.stringify(valores);
      if (texto === gravado) return;
      gravado = texto;
      if (mudou) guardarFormulario(nome, versao, valores);
      else apagarFormulario(nome);
    },
    apagar() {
      gravado = null;
      apagarFormulario(nome);
    },
  };
}

/** A lista do select ainda não chegou: o que foi escolhido antes continua guardado. */
function esperaAOpcao(campo: HTMLInputElement | HTMLSelectElement, escolhido: string | undefined): boolean {
  return (
    campo instanceof HTMLSelectElement &&
    escolhido !== undefined &&
    !Array.from(campo.options).some((o) => o.value === escolhido)
  );
}

/**
 * O rascunho sai do aparelho quando o formulário sai da tela: salvou, fechou a folha ou voltou. Só fechar o app (ou
 * recarregar) deixa ele guardado.
 */
export function ComRascunho({
  nome,
  registro,
  children,
}: {
  nome: string;
  /** Ao corrigir: o registro como veio do servidor. O rascunho só vale para estes mesmos dados. */
  registro?: { id: number };
  children: ReactNode;
}) {
  const chave = registro ? `${nome}:${registro.id}` : nome;
  const versao = registro ? JSON.stringify(registro) : '';
  const [rascunho, setRascunho] = useState(() => abrir(chave, versao));
  // O app abre com o cadastro guardado, e o do servidor chega depois. Se mudou, o rascunho não vale mais: os campos
  // recomeçam com os dados novos. Quem está digitando agora, sem rascunho de antes, não perde nada.
  if (rascunho.restaurado && rascunho.versao !== versao) setRascunho(abrir(chave, versao));

  useEffect(() => () => rascunho.apagar(), [rascunho]);

  return (
    <Contexto key={rascunho.versao} value={rascunho}>
      {children}
    </Contexto>
  );
}
