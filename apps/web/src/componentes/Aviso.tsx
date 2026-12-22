// O aviso de baixo depois de salvar, com "Desfazer" (RNF05, RN28: POST /api/v1/operacoes/{id}/desfazer).
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { ErroDaApi, novaChave, pedir, podeTerGravado } from '../api';
import { mensagemDe } from '../consultas';
import { useConectado } from './SemConexao';

export interface DadosDoAviso {
  texto: string;
  /** A operação que o "Desfazer" desfaz. Sem ela, o aviso não tem botão. */
  operacaoId: number | null;
  /** Fica na tela até a pessoa agir: o Desfazer falhou sem conexão e ainda dá para tentar de novo. */
  fixo?: boolean;
}

const TEMPO_NA_TELA_MS = 10_000;

/** Mostra o aviso de baixo de qualquer tela (as abas guardam um só para o app inteiro). */
export const AvisoContexto = createContext<(aviso: DadosDoAviso | null) => void>(() => undefined);

export function useAvisar(): (aviso: DadosDoAviso | null) => void {
  return useContext(AvisoContexto);
}

export function Aviso({
  aviso,
  aoMudar,
}: {
  aviso: DadosDoAviso | null;
  aoMudar: (a: DadosDoAviso | null) => void;
}) {
  const cliente = useQueryClient();
  const conectado = useConectado();
  // A chave vale para uma operação só: um aviso novo começa com chave nova.
  const chave = useRef<{ operacaoId: number; chave: string } | null>(null);
  const [desfazendo, setDesfazendo] = useState(false);
  /** Com o foco ou o ponteiro nele, o aviso espera: quem usa o teclado precisa chegar ao Desfazer. */
  const [segurado, setSegurado] = useState(false);

  useEffect(() => {
    if (!aviso || aviso.fixo || desfazendo || segurado) return;
    const tempo = setTimeout(() => aoMudar(null), TEMPO_NA_TELA_MS);
    return () => clearTimeout(tempo);
  }, [aviso, desfazendo, segurado, aoMudar]);

  if (!aviso) return null;
  const operacaoId = aviso.operacaoId;

  async function desfazer() {
    if (operacaoId === null) return;
    // Uma chave por toque: se a rede cair e a pessoa tocar de novo, vai a mesma chave.
    if (chave.current?.operacaoId !== operacaoId) chave.current = { operacaoId, chave: novaChave() };
    setDesfazendo(true);
    try {
      await pedir('POST', `/api/v1/operacoes/${operacaoId}/desfazer`, undefined, {
        chave: chave.current.chave,
      });
      chave.current = null;
      // O Desfazer volta qualquer comando: toda leitura pode ter mudado (menos a sessão).
      void cliente.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'sessao' });
      aoMudar({ texto: 'Desfeito', operacaoId: null });
    } catch (erro) {
      const semConexao = erro instanceof ErroDaApi && erro.codigo === 'SEM_CONEXAO';
      if (!podeTerGravado(erro)) chave.current = null;
      // Sem conexão, o botão fica para tentar de novo; outro erro (ex.: CONFLITO) só explica.
      aoMudar({ texto: mensagemDe(erro), operacaoId: semConexao ? operacaoId : null, fixo: semConexao });
    } finally {
      setDesfazendo(false);
    }
  }

  return (
    <div
      className="aviso"
      role="status"
      onFocus={() => setSegurado(true)}
      onBlur={() => setSegurado(false)}
      onPointerEnter={() => setSegurado(true)}
      onPointerLeave={() => setSegurado(false)}
    >
      <span>{aviso.texto}</span>
      {operacaoId !== null && (
        <button type="button" onClick={desfazer} disabled={desfazendo || !conectado} aria-busy={desfazendo}>
          Desfazer
        </button>
      )}
    </div>
  );
}
