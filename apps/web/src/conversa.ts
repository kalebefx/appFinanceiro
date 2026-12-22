// A conversa do Chat (RF26; docs/api.md, bloco 7): junta o histórico do servidor com o que está sendo mandado agora.
// Cada mensagem da pessoa e a resposta dela são uma `Troca`, reconhecida pela chave nos dois lados: quando a
// resposta entra no histórico, ela toma o lugar da que veio pelo fluxo sem a tela piscar.
import { hojeEmSaoPaulo, type Data } from '@appfinanceiro/core';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { novaChave } from './api';
import { useAtualizarDepoisDoChat } from './comando';
import { conferirSessao, mensagemDe, semSessao } from './consultas';
import { mandarMensagem, type EventoDoChat } from './fluxo';
import { guardarNaoEnviadas, lerNaoEnviadas } from './rascunho';
import { useMensagens, type Mensagem } from './leituras';

export interface Troca {
  /** A chave do comando, ou o id na mensagem que não tem chave. Também é a `key` do React. */
  chave: string;
  dia: Data;
  /** O que a pessoa escreveu; `null` quando essa parte está na página mais antiga, ainda não aberta. */
  texto: string | null;
  eventos: readonly EventoDoChat[];
  /** O id da resposta no servidor; `null` enquanto ela não acabou. */
  respostaId: number | null;
  /** `sem_resposta`: o servidor recebeu e não respondeu. `falhou`: o fluxo daqui não chegou ao fim. */
  estado: 'pronta' | 'respondendo' | 'sem_resposta' | 'falhou';
  erro: string | null;
}

/** Quanto tempo depois de mandada uma mensagem sem resposta ainda pode estar sendo respondida no servidor. */
const AINDA_RESPONDENDO_MS = 45_000;
const PERGUNTAR_DE_NOVO_MS = 3000;

export function useConversa() {
  const cliente = useQueryClient();
  const historico = useMensagens();
  const atualizar = useAtualizarDepoisDoChat();
  const [envios, setEnvios] = useState<Troca[]>(() =>
    lerNaoEnviadas().map((n) => ({ ...n, eventos: [], respostaId: null, estado: 'falhou' as const })),
  );
  const [agora, setAgora] = useState(() => Date.now());
  const emCurso = useRef<AbortController | null>(null);

  const mensagens = useMemo(
    () => (historico.data?.pages ?? []).flatMap((p) => p.itens).reverse(),
    [historico.data],
  );
  const trocas = juntar(mensagens, envios, agora);
  const mandando = envios.some((e) => e.estado === 'respondendo');
  // A pessoa trocou de aba ou fechou o app no meio: o servidor termina a resposta, e ela chega pelo histórico.
  const esperandoOServidor = !mandando && trocas.some((t) => t.estado === 'respondendo');

  useEffect(() => () => emCurso.current?.abort(), []);

  // A que falhou continua aqui depois de trocar de aba ou entrar de novo, até ser mandada.
  useEffect(() => {
    const respondidas = new Set(mensagens.filter((m) => m.resposta_id !== null).map((m) => m.chave));
    guardarNaoEnviadas(
      envios.flatMap(({ chave, texto, dia, estado, erro }) =>
        estado === 'falhou' && texto !== null && !respondidas.has(chave) ? [{ chave, texto, dia, erro }] : [],
      ),
    );
  }, [envios, mensagens]);

  useEffect(() => {
    if (!esperandoOServidor) return;
    const tempo = setInterval(() => {
      setAgora(Date.now());
      void cliente.invalidateQueries({ queryKey: ['mensagens'] });
    }, PERGUNTAR_DE_NOVO_MS);
    return () => {
      clearInterval(tempo);
      atualizar();
    };
  }, [esperandoOServidor, cliente, atualizar]);

  /** Manda a mensagem. "Tentar de novo" passa a chave da que falhou, para o servidor não lançar em dobro (RN28). */
  async function mandar(texto: string, chave: string = novaChave()): Promise<void> {
    if (emCurso.current) return;
    const controle = new AbortController();
    emCurso.current = controle;
    const mudar = (campos: (antes: Troca) => Partial<Troca>) =>
      setEnvios((todos) => todos.map((t) => (t.chave === chave ? { ...t, ...campos(t) } : t)));

    // A mesma chave repete os eventos desde o começo: os que já apareceram saem.
    const nova: Troca = {
      chave,
      texto,
      dia: hojeEmSaoPaulo(new Date()),
      eventos: [],
      respostaId: null,
      estado: 'respondendo',
      erro: null,
    };
    setEnvios((todos) => [...todos.filter((t) => t.chave !== chave), nova]);

    let ultimo: EventoDoChat['tipo'] | null = null;
    try {
      await mandarMensagem(
        texto,
        chave,
        (evento) => {
          ultimo = evento.tipo;
          if (evento.tipo === 'fim') return mudar(() => ({ respostaId: evento.mensagem_id }));
          mudar((t) => ({ eventos: [...t.eventos, evento] }));
          if (evento.tipo === 'operacao') atualizar();
        },
        controle.signal,
      );
      if (controle.signal.aborted) return;
      mudar(() => ({ estado: 'pronta' }));
    } catch (e) {
      if (controle.signal.aborted) return;
      if (semSessao(e)) conferirSessao(cliente);
      // O evento `erro` já está na conversa: a mesma frase não aparece duas vezes.
      mudar(() => ({ estado: 'falhou', erro: ultimo === 'erro' ? null : mensagemDe(e) }));
      // A resposta pode ter ficado pronta no servidor, com algo anotado, sem chegar aqui.
      atualizar();
    } finally {
      if (emCurso.current === controle) emCurso.current = null;
    }
    for (const raiz of ['mensagens', 'estado', 'uso-ia']) {
      void cliente.invalidateQueries({ queryKey: [raiz] });
    }
  }

  return { historico, trocas, mandando, mandar };
}

function juntar(mensagens: readonly Mensagem[], envios: readonly Troca[], agora: number): Troca[] {
  const porId = new Map(mensagens.map((m) => [m.id, m]));
  const respostas = new Set(mensagens.map((m) => m.resposta_id));
  const daqui = new Map(envios.map((e) => [e.chave, e]));
  const trocas: Troca[] = [];

  for (const m of mensagens) {
    const dia = hojeEmSaoPaulo(new Date(m.criado_em));
    if (m.papel === 'ia') {
      // A resposta com a pergunta na página: já saiu junto dela.
      if (respostas.has(m.id)) continue;
      trocas.push({
        chave: `ia-${m.id}`,
        dia,
        texto: null,
        eventos: m.eventos,
        respostaId: m.id,
        estado: 'pronta',
        erro: null,
      });
      continue;
    }
    const chave = m.chave ?? `pessoa-${m.id}`;
    const resposta = m.resposta_id === null ? undefined : porId.get(m.resposta_id);
    const local = daqui.get(chave);
    daqui.delete(chave);
    if (resposta || m.resposta_id !== null) {
      const eventos = resposta?.eventos ?? [];
      trocas.push({
        chave,
        dia,
        texto: m.texto,
        eventos,
        respostaId: m.resposta_id,
        estado: 'pronta',
        erro: null,
      });
    } else if (local) {
      trocas.push({ ...local, dia });
    } else {
      const recente = agora - Date.parse(m.criado_em) < AINDA_RESPONDENDO_MS;
      const estado = recente ? 'respondendo' : 'sem_resposta';
      trocas.push({ chave, dia, texto: m.texto, eventos: [], respostaId: null, estado, erro: null });
    }
  }
  return [...trocas, ...daqui.values()];
}
