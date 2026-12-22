// A conversa com a IA (RF26, RF29, RF62, RNF03, RNF04; docs/api.md, bloco 7): guarda a mensagem da pessoa, chama o
// modelo com as ferramentas, manda cada evento e guarda a resposta com os mesmos eventos.
//
// A `mensagem` é o registro da conversa, não um dado financeiro: entra direto, sem comando nem Desfazer, como a
// `execucao` e a `uso_ia`. O que a IA muda nos dados passa pelos comandos, dentro das ferramentas.
import { randomUUID } from 'node:crypto';
import { createGroq } from '@ai-sdk/groq';
import { hojeEmSaoPaulo, type Data } from '@appfinanceiro/core';
import { streamText, type LanguageModel, type ModelMessage, type StepResult, type ToolSet } from 'ai';
import { z } from 'zod';
import type { Banco } from '../db/abrir';
import { ErroApi } from '../erros';
import { embalar, jsonDeDados, mascararNoTexto } from '../ia/embalar';
import { reservarPedido, somarUso } from '../ia/uso';
import type { Emitir, EventoDoChat } from './eventos';
import { criarFerramentas, ENCERRAM } from './ferramentas';
import { comFreio, passarNoFreio, type Rodada } from './freio';
import { INSTRUCOES, NAO_ENTENDI } from './instrucoes';
import { montarResumo } from './resumo';

export type { CartaoDoChat, EventoDoChat } from './eventos';

/** A peça de IA do chat (RNF04). `modelo` é um LanguageModel do AI SDK: o da Groq ou o falso dos testes. */
export interface IaDoChat {
  nome: string;
  modelo: LanguageModel;
}

export function criarIaDoChat(cfg: { chave: string; modelo: string }): IaDoChat {
  return { nome: cfg.modelo, modelo: createGroq({ apiKey: cfg.chave })(cfg.modelo) };
}

const MAXIMO_DE_LETRAS = 2000;
/** O modelo tem 30 s para a resposta inteira, com todos os passos. */
const TEMPO_MAXIMO_MS = 30_000;
/** O dado recusado volta para o modelo uma vez; na segunda, a resposta acaba. */
const RECUSAS = 2;
const PAUSADA: EventoDoChat = {
  tipo: 'ia_pausada',
  mensagem: 'A IA está em pausa. Você pode anotar pelo formulário.',
};

/** O corpo do POST /mensagens. Aceita quebra de linha e tab; os outros caracteres invisíveis, não. */
export const corpoDaMensagem = z.object({
  texto: z
    .string({ error: 'escreva uma mensagem' })
    .trim()
    .min(1, 'escreva uma mensagem')
    .max(MAXIMO_DE_LETRAS, 'use no máximo 2.000 letras')
    // eslint-disable-next-line no-control-regex
    .refine((t) => !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(t), 'tire os caracteres invisíveis'),
});

// ---- O que fica guardado ----

interface LinhaMensagem {
  id: number;
  criado_em: string;
  papel: 'pessoa' | 'ia';
  texto: string;
  resultado_json: string | null;
  chave: string | null;
}

// O `resultado_json` da mensagem da IA tem os eventos; o da pessoa, o id da resposta (vazio até ela terminar).
const eventosDe = (m: LinhaMensagem): EventoDoChat[] =>
  m.papel === 'ia' && m.resultado_json
    ? (JSON.parse(m.resultado_json) as { eventos: EventoDoChat[] }).eventos
    : [];
const respostaDe = (m: LinhaMensagem): number | null =>
  m.papel === 'pessoa' && m.resultado_json
    ? (JSON.parse(m.resultado_json) as { resposta_id: number }).resposta_id
    : null;

export interface MensagemDaApi {
  id: number;
  criado_em: string;
  papel: 'pessoa' | 'ia';
  texto: string;
  /** Os eventos da resposta, sem o `fim`. Vazio na mensagem da pessoa. */
  eventos: EventoDoChat[];
  /** Só na mensagem da pessoa: com `resposta_id` vazio, mandar de novo com esta chave refaz a resposta. */
  chave: string | null;
  resposta_id: number | null;
}

const POR_PAGINA = 50;

/** O histórico, do mais novo para o mais velho. O cursor é o id da última mensagem da página. */
export function listarMensagens(
  db: Banco,
  antes: number | undefined,
): { itens: MensagemDaApi[]; proximo_cursor: string | null } {
  const linhas = db.$client
    .prepare('SELECT * FROM mensagem WHERE (:antes IS NULL OR id < :antes) ORDER BY id DESC LIMIT :limite')
    .all({ antes: antes ?? null, limite: POR_PAGINA + 1 }) as LinhaMensagem[];
  const pagina = linhas.slice(0, POR_PAGINA);
  const ultima = pagina.at(-1);
  return {
    itens: pagina.map((m) => ({
      id: m.id,
      criado_em: m.criado_em,
      papel: m.papel,
      texto: m.texto,
      eventos: eventosDe(m),
      chave: m.chave,
      resposta_id: respostaDe(m),
    })),
    proximo_cursor: linhas.length > POR_PAGINA && ultima ? String(ultima.id) : null,
  };
}

/** Grava a resposta e a liga à mensagem da pessoa, juntas: ou as duas ficam, ou nenhuma. */
function guardarResposta(db: Banco, mensagemId: number, eventos: EventoDoChat[], agora: Date): number {
  const texto = eventos
    .flatMap((e) => (e.tipo === 'texto' ? [e.texto] : []))
    .join('\n')
    .trim();
  return db.$client.transaction(() => {
    const id = Number(
      db.$client
        .prepare("INSERT INTO mensagem (criado_em, papel, texto, resultado_json) VALUES (?, 'ia', ?, ?)")
        .run(agora.toISOString(), texto, JSON.stringify({ eventos })).lastInsertRowid,
    );
    db.$client
      .prepare('UPDATE mensagem SET resultado_json = ? WHERE id = ?')
      .run(JSON.stringify({ resposta_id: id }), mensagemId);
    return id;
  })();
}

// ---- A mesma chave (RN28) ----

// As mensagens que este servidor está respondendo agora. Fica na memória de propósito: se ele parar no meio, a
// lista some junto, e a mesma chave refaz a resposta em vez de ficar presa.
const respondendo = new WeakMap<Banco, Set<number>>();
function emAndamento(db: Banco): Set<number> {
  const ids = respondendo.get(db) ?? new Set<number>();
  respondendo.set(db, ids);
  return ids;
}

type Vez = { mensagemId: number } | { guardada: LinhaMensagem };

/** Sem nenhum `await`: dois envios ao mesmo tempo com a mesma chave não passam juntos. */
function abrirVez(db: Banco, pedido: { texto: string; chave: string }, agora: Date): Vez {
  const ler = db.$client.prepare('SELECT * FROM mensagem WHERE chave = ?');
  const existente = ler.get(pedido.chave) as LinhaMensagem | undefined;
  if (!existente) {
    const mensagemId = Number(
      db.$client
        .prepare("INSERT INTO mensagem (criado_em, papel, texto, chave) VALUES (?, 'pessoa', ?, ?)")
        .run(agora.toISOString(), pedido.texto, pedido.chave).lastInsertRowid,
    );
    emAndamento(db).add(mensagemId);
    return { mensagemId };
  }
  if (existente.texto !== pedido.texto) {
    throw new ErroApi('CONFLITO', 'Essa chave já foi usada em outro pedido. Tente de novo.');
  }
  const respostaId = respostaDe(existente);
  if (respostaId !== null) {
    const guardada = db.$client.prepare('SELECT * FROM mensagem WHERE id = ?').get(respostaId);
    return { guardada: guardada as LinhaMensagem };
  }
  if (emAndamento(db).has(existente.id)) {
    throw new ErroApi('CONFLITO', 'Ainda estou respondendo essa mensagem. Espere um pouco.');
  }
  emAndamento(db).add(existente.id);
  return { mensagemId: existente.id };
}

// ---- A resposta ----

/**
 * Responde uma mensagem. O pedido recusado (`CONFLITO`) sai na hora, antes de qualquer evento, para a rota
 * devolver o erro em JSON. Depois disso a promessa nunca falha: o que der errado vira evento.
 *
 * O último evento é sempre o `fim`, e ele só sai com a resposta guardada. Um fluxo que acaba sem `fim` não foi
 * guardado: a mesma chave refaz.
 */
export function responderMensagem(
  db: Banco,
  ia: IaDoChat | null,
  cfg: { limiteDia: number },
  pedido: { texto: string; chave: string },
  agora: Date,
  emitir: Emitir,
): Promise<void> {
  const vez = abrirVez(db, pedido, agora);
  // Quem recebe pode ter ido embora (o celular sem sinal): a resposta segue e fica no histórico.
  const entregar: Emitir = async (evento) => {
    try {
      await emitir(evento);
    } catch {
      // Nada a fazer: o evento já está na lista que vai ser guardada.
    }
  };
  if ('guardada' in vez) return repetir(vez.guardada, entregar);
  return responder({ db, ia, limiteDia: cfg.limiteDia, texto: pedido.texto, agora, ...vez }, entregar);
}

async function repetir(guardada: LinhaMensagem, entregar: Emitir): Promise<void> {
  for (const evento of eventosDe(guardada)) await entregar(evento);
  await entregar({ tipo: 'fim', mensagem_id: guardada.id });
}

interface Pedido {
  db: Banco;
  ia: IaDoChat | null;
  limiteDia: number;
  mensagemId: number;
  texto: string;
  agora: Date;
}

async function responder(p: Pedido, entregar: Emitir): Promise<void> {
  const eventos: EventoDoChat[] = [];
  const mandar: Emitir = async (evento) => {
    const ultimo = eventos.at(-1);
    // Os pedaços seguidos de texto ficam guardados como um só.
    if (evento.tipo === 'texto' && ultimo?.tipo === 'texto') {
      eventos[eventos.length - 1] = { tipo: 'texto', texto: ultimo.texto + evento.texto };
    } else {
      eventos.push(evento);
    }
    await entregar(evento);
  };

  try {
    try {
      await conversar(p, eventos, mandar);
    } catch (erro) {
      const codigo = registrarErro(erro);
      await mandar({
        tipo: 'erro',
        mensagem: `Algo deu errado ao responder. Tente de novo. (código ${codigo})`,
      });
    }
    const mensagem_id = guardarResposta(p.db, p.mensagemId, eventos, p.agora);
    await entregar({ tipo: 'fim', mensagem_id });
  } catch (erro) {
    const codigo = registrarErro(erro);
    await entregar({
      tipo: 'erro',
      mensagem: `Não consegui guardar a resposta. Tente de novo. (código ${codigo})`,
    });
  } finally {
    emAndamento(p.db).delete(p.mensagemId);
  }
}

async function conversar(p: Pedido, eventos: readonly EventoDoChat[], mandar: Emitir): Promise<void> {
  const { db, ia, mensagemId } = p;
  const hoje = hojeEmSaoPaulo(p.agora);
  const pausar = (motivo: string) => {
    console.error(`Chat: IA pausada: ${motivo}.`);
    return mandar(PAUSADA);
  };

  if (!ia) return pausar('sem a chave da IA');
  if (!passarNoFreio(db, p.agora)) return pausar('mensagens demais em um minuto');
  const messages = montarPedido(p, hoje);
  if (!reservarPedido(db, hoje, ia.nome, p.limiteDia)) return pausar('limite de pedidos do dia');

  const rodada: Rodada = { chamadas: 0, freio: false, falha: null };
  // O que a ferramenta mostra espera a vez no fluxo: sem isso, o cartão poderia passar na frente do texto que o
  // modelo escreveu antes de chamá-la.
  const daFerramenta: EventoDoChat[] = [];
  const soltar = async () => {
    for (const evento of daFerramenta.splice(0)) await mandar(evento);
  };
  const ferramentas = criarFerramentas({
    db,
    hoje,
    mensagemId,
    emitir: async (evento) => void daFerramenta.push(evento),
  });

  let pausa: string | null = null;
  let recusas = 0;
  /** Depois de cada passo com ferramenta: acabou, ou vale mais um pedido ao modelo? */
  const parar = (passo: StepResult<ToolSet> | undefined): boolean => {
    if (!passo || rodada.falha || rodada.freio) return true;
    const recusou = passo.content.some((c) => c.type === 'tool-error');
    if (recusou) recusas++;
    else if (passo.toolResults.some((r) => ENCERRAM.has(r.toolName))) return true;
    if (recusas >= RECUSAS) return true;
    if (reservarPedido(db, hoje, ia.nome, p.limiteDia)) return false;
    pausa = 'limite de pedidos do dia';
    return true;
  };

  const { stream } = streamText({
    model: ia.modelo,
    instructions: INSTRUCOES,
    messages,
    tools: comFreio(ferramentas, rodada),
    // Uma de cada vez, na ordem em que a IA pediu.
    toolCallConcurrency: 1,
    stopWhen: ({ steps }) => parar(steps.at(-1)),
    temperature: 0,
    maxRetries: 0,
    timeout: TEMPO_MAXIMO_MS,
    // O padrão do SDK escreve o erro inteiro no log, com o pedido e a conversa dentro. O nosso sai só com o tipo.
    onError: () => undefined,
  });
  for await (const parte of stream) {
    switch (parte.type) {
      case 'text-start':
        // O texto de um passo novo não gruda no do anterior.
        if (eventos.at(-1)?.tipo === 'texto') await mandar({ tipo: 'texto', texto: '\n' });
        break;
      case 'text-delta':
        if (parte.text) await mandar({ tipo: 'texto', texto: parte.text });
        break;
      case 'tool-result':
      case 'tool-error':
        await soltar();
        break;
      case 'finish-step':
        somarUso(db, hoje, {
          modelo: ia.nome,
          pedidos: 0,
          entrada: parte.usage.inputTokens ?? 0,
          saida: parte.usage.outputTokens ?? 0,
        });
        if (parte.finishReason === 'error') pausa ??= 'a IA parou com erro';
        break;
      case 'error':
        pausa = `a IA falhou (${tipoDoErro(parte.error)})`;
        break;
      case 'abort':
        pausa = `a IA passou de ${TEMPO_MAXIMO_MS / 1000} s`;
        break;
    }
  }
  // O que a ferramenta já fez aparece mesmo se o fluxo parou logo depois dela.
  await soltar();

  const { falha, freio } = rodada;
  if (falha) throw falha.erro;
  if (pausa) return pausar(pausa);
  if (freio) return pausar('chamadas de ferramenta demais numa resposta');
  // RF62: resposta vazia ou dado errado duas vezes nunca viram silêncio.
  const disse = eventos.some((e) => e.tipo !== 'texto' || e.texto.trim() !== '');
  if (recusas >= RECUSAS || !disse) await mandar({ tipo: 'texto', texto: NAO_ENTENDI });
}

// ---- O que vai para o modelo ----

const DIAS_DE_CONVERSA = 3;
const MENSAGENS_ANTERIORES = 10;
/** Cada mensagem antiga vai cortada: o pedido inteiro mira 3 mil tokens. */
const LETRAS_POR_ANTERIOR = 300;

/** O resumo dos dados, as mensagens dos últimos dias e a de agora. As instruções vão à parte. */
function montarPedido(p: Pedido, hoje: Data): ModelMessage[] {
  const desde = new Date(p.agora.getTime() - DIAS_DE_CONVERSA * 24 * 60 * 60 * 1000).toISOString();
  const anteriores = p.db.$client
    .prepare('SELECT * FROM mensagem WHERE id < ? AND criado_em >= ? ORDER BY id DESC LIMIT ?')
    .all(p.mensagemId, desde, MENSAGENS_ANTERIORES) as LinhaMensagem[];
  return [
    { role: 'user', content: montarResumo(p.db, hoje) },
    ...anteriores.reverse().map((m): ModelMessage => {
      const texto = m.papel === 'pessoa' ? m.texto : descrever(eventosDe(m));
      const content = mascararNoTexto(texto).slice(0, LETRAS_POR_ANTERIOR);
      return { role: m.papel === 'pessoa' ? 'user' : 'assistant', content };
    }),
    { role: 'user', content: mascararNoTexto(p.texto) },
  ];
}

/** A resposta antiga em texto, com o que o app mostrou entre colchetes, para "e em 3x?" fazer sentido. */
function descrever(eventos: EventoDoChat[]): string {
  return eventos
    .map((e) => {
      switch (e.tipo) {
        case 'texto':
          return e.texto;
        case 'cartao':
          return e.cartao.tipo === 'cabe'
            ? `[o app mostrou o cartão "cabe": ${jsonDeDados({
                descricao: embalar(e.cartao.descricao),
                ...e.cartao.pedido,
                resposta: e.cartao.resultado.resposta,
              })}]`
            : `[o app mostrou o cartão "${e.cartao.tipo}"]`;
        case 'pergunta':
          return `${e.texto} [opções: ${e.opcoes.join(', ')}]`;
        case 'operacao':
          return `[o app fez: ${embalar(e.descricao)}]`;
        case 'ia_pausada':
        case 'erro':
          return '[a IA estava em pausa e não respondeu esta mensagem]';
        case 'fim':
          return '';
      }
    })
    .join('\n');
}

// ---- O log ----

/** Só o tipo do erro e o código HTTP: a mensagem dele pode trazer a conversa ou um dado da pessoa. */
function tipoDoErro(erro: unknown): string {
  const nome = erro instanceof Error ? erro.name : typeof erro;
  const codigo = (erro as { statusCode?: unknown } | null | undefined)?.statusCode;
  return typeof codigo === 'number' ? `${nome}, HTTP ${codigo}` : nome;
}

/** O erro nosso vai para o log com um código curto e o lugar no código, sem a mensagem. Devolve o código. */
function registrarErro(erro: unknown): string {
  const codigo = randomUUID().slice(0, 8);
  const pilha = erro instanceof Error ? (erro.stack ?? '').split('\n').filter((l) => /^\s+at /.test(l)) : [];
  console.error([`Erro interno ${codigo} no chat: ${tipoDoErro(erro)}`, ...pilha].join('\n'));
  return codigo;
}
