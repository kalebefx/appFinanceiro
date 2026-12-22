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
import { mascararCartao } from '../texto';
import { eventoDaOperacao } from './acoes';
import { barrar, type MotivoDaBarreira } from './barreira';
import { lerDitos } from './ditos';
import type { CartaoDoChat, Emitir, EventoDoChat } from './eventos';
import { criarFerramentas, ENCERRAM, RESPONDEM_COM_NUMERO } from './ferramentas';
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

/** No lugar do texto da IA que não pode sair (`barreira.ts`), quando o resto da resposta não basta. */
const NO_LUGAR_DO_BARRADO: Record<MotivoDaBarreira, EventoDoChat> = {
  // As opções viram a próxima mensagem da pessoa, e aí a IA chama a ferramenta que mostra o número.
  valor: {
    tipo: 'pergunta',
    texto: 'Valor eu só mostro em cartão, com a conta do app. O que você quer ver?',
    opcoes: ['Quanto sobra em cada mês', 'Meus gastos deste mês por categoria'],
  },
  cabe: {
    tipo: 'texto',
    texto: 'Se cabe, quem responde é o cartão, com a conta do app. O que você quer comprar, e por quanto?',
  },
  acao: {
    tipo: 'texto',
    texto: 'Nesta mensagem, não anotei nem mudei nada. Conte de novo, com o valor, ou anote pelo formulário.',
  },
};
const CORTADA = 'Minha resposta parou no meio, e nada foi anotado nem mudado. Mande de novo.';
const FALTOU_UMA_PARTE = 'Uma parte do que você pediu não deu certo. Mande de novo só o que faltou.';
const PAROU_NO_MEIO = 'Parei no meio desta resposta. Se faltou alguma coisa, mande de novo só o que faltou.';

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

/** `criadoEm`: quando a pessoa mandou. Na mensagem refeita, "ontem" conta daquele dia, não do dia do reenvio. */
type Vez = { mensagemId: number; criadoEm: Date } | { guardada: LinhaMensagem };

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
    return { mensagemId, criadoEm: agora };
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
  return { mensagemId: existente.id, criadoEm: new Date(existente.criado_em) };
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
  escrito: { texto: string; chave: string },
  agora: Date,
  emitir: Emitir,
): Promise<void> {
  // RF16: o número do cartão sai antes de gravar, de comparar com o pedido repetido e de ir para a IA.
  const pedido = { ...escrito, texto: mascararCartao(escrito.texto) };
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
  criadoEm: Date;
  texto: string;
  agora: Date;
}

async function responder(p: Pedido, entregar: Emitir): Promise<void> {
  const eventos: EventoDoChat[] = [];
  const mandar: Emitir = async (evento) => {
    const ultimo = eventos.at(-1);
    // Dois textos seguidos ficam guardados como um só, cada um na sua linha.
    if (evento.tipo === 'texto' && ultimo?.tipo === 'texto') {
      const texto = `\n${evento.texto}`;
      eventos[eventos.length - 1] = { tipo: 'texto', texto: ultimo.texto + texto };
      await entregar({ tipo: 'texto', texto });
      return;
    }
    eventos.push(evento);
    await entregar(evento);
  };

  try {
    try {
      await conversar(p, eventos, mandar);
    } catch (erro) {
      const codigo = registrarErro(erro);
      // "Tente de novo" depois de já ter anotado faria a pessoa anotar duas vezes.
      const oQue = eventos.some((e) => e.tipo === 'operacao')
        ? 'Algo deu errado depois do que está acima, que já foi feito.'
        : 'Algo deu errado ao responder. Tente de novo.';
      await mandar({ tipo: 'erro', mensagem: `${oQue} (código ${codigo})` });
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
  // O dia da conversa é o da mensagem; o uso da IA conta no dia em que ela é chamada.
  const hoje = hojeEmSaoPaulo(p.criadoEm);
  const diaDoUso = hojeEmSaoPaulo(p.agora);
  const pausar = (motivo: string) => {
    console.error(`Chat: IA pausada: ${motivo}.`);
    return mandar(PAUSADA);
  };

  if (await retomar(db, mensagemId, mandar)) return;
  if (!ia) return pausar('sem a chave da IA');
  if (!passarNoFreio(db, p.agora)) return pausar('mensagens demais em um minuto');
  const anteriores = lerAnteriores(p);
  const messages = montarPedido(p, anteriores, hoje);
  if (!reservarPedido(db, diaDoUso, ia.nome, p.limiteDia)) return pausar('limite de pedidos do dia');

  const rodada: Rodada = { chamadas: 0, freio: false, falha: null };
  // O que a ferramenta mostra espera o texto do mesmo passo, que só sai inteiro e conferido.
  const daFerramenta: EventoDoChat[] = [];
  const soltar = async () => {
    for (const evento of daFerramenta.splice(0)) await mandar(evento);
  };
  const ferramentas = criarFerramentas({
    db,
    hoje,
    mensagemId,
    ditos: lerDitos([...anteriores.filter((m) => m.papel === 'pessoa').map((m) => m.texto), p.texto]),
    emitir: async (evento) => void daFerramenta.push(evento),
  });

  let pausa: string | null = null;
  let recusas = 0;
  let faltouUmaParte = false;
  /** O texto do passo atual. Só o do último passo aparece: antes dele é "vou procurar". */
  let texto = '';
  /** O texto foi escrito antes do resultado, e o resultado pode dizer o contrário ("Cabe" num cartão "não cabe"). */
  let adiantado = false;
  /** O modelo não terminou: bateu no tamanho, no filtro, ou a conexão com ele caiu sem dizer por quê. */
  let cortada: string | null = null;
  /** Depois de cada passo com ferramenta: acabou, ou vale mais um pedido ao modelo? */
  const parar = (passo: StepResult<ToolSet> | undefined): boolean => {
    if (!passo || rodada.falha || rodada.freio) return true;
    const recusou = passo.content.some((c) => c.type === 'tool-error');
    if (passo.toolResults.some((r) => ENCERRAM.has(r.toolName))) {
      // Uma parte feita e outra recusada: chamar o modelo de novo arriscaria repetir a que já foi feita.
      faltouUmaParte = recusou;
      return true;
    }
    if (recusou) recusas++;
    if (recusas >= RECUSAS) return true;
    if (reservarPedido(db, diaDoUso, ia.nome, p.limiteDia)) return false;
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
      case 'start-step':
        texto = '';
        adiantado = false;
        break;
      case 'text-start':
        if (texto) texto += '\n';
        break;
      case 'text-delta':
        texto += parte.text;
        break;
      case 'tool-result':
        // Depois da busca vem outro passo, e o texto deste não aparece: o cartão já pode sair.
        if (!ENCERRAM.has(parte.toolName)) await soltar();
        if (RESPONDEM_COM_NUMERO.has(parte.toolName)) adiantado = true;
        break;
      case 'tool-error':
        adiantado = true;
        break;
      case 'finish-step':
        somarUso(db, diaDoUso, {
          modelo: ia.nome,
          pedidos: 0,
          entrada: parte.usage.inputTokens ?? 0,
          saida: parte.usage.outputTokens ?? 0,
        });
        if (parte.finishReason === 'error') pausa ??= 'a IA parou com erro';
        else if (parte.finishReason !== 'stop' && parte.finishReason !== 'tool-calls') {
          cortada = parte.finishReason;
        }
        break;
      case 'error':
        pausa = `a IA falhou (${tipoDoErro(parte.error)})`;
        break;
      case 'abort':
        pausa = `a IA passou de ${TEMPO_MAXIMO_MS / 1000} s`;
        break;
    }
  }

  const { falha, freio } = rodada;
  const naoEntendeu = recusas >= RECUSAS;
  // A frase cortada por uma pausa, ou que acompanha um pedido recusado, não diz nada de certo.
  const semFala = falha || pausa || freio || naoEntendeu || cortada || adiantado;
  const fala = semFala ? '' : texto.trim();
  const fez = [...eventos, ...daFerramenta].some((e) => e.tipo === 'operacao');
  const motivo = fala && barrar(fala, fez);
  if (motivo) console.error(`Chat: texto da IA barrado: ${motivo}.`);
  else if (fala) await mandar({ tipo: 'texto', texto: fala });
  // O que a ferramenta já fez aparece sempre, mesmo se a resposta parou logo depois dela.
  await soltar();

  if (falha) throw falha.erro;
  if (pausa) return pausar(pausa);
  if (freio) return pausar('chamadas de ferramenta demais numa resposta');
  if (cortada) {
    console.error(`Chat: resposta cortada: ${cortada}.`);
    return mandar({ tipo: 'texto', texto: fez ? FALTOU_UMA_PARTE : CORTADA });
  }
  if (faltouUmaParte) return mandar({ tipo: 'texto', texto: FALTOU_UMA_PARTE });
  if (motivo === 'acao' && !eventos.some((e) => e.tipo === 'pergunta')) {
    // A IA disse que fez, e não fez: a pessoa precisa saber, mesmo com um cartão na tela.
    return mandar(fez ? { tipo: 'texto', texto: FALTOU_UMA_PARTE } : NO_LUGAR_DO_BARRADO.acao);
  }
  if (motivo && eventos.length === 0) return mandar(NO_LUGAR_DO_BARRADO[motivo]);
  // RF62: resposta vazia ou dado errado duas vezes nunca viram silêncio.
  if (naoEntendeu || eventos.length === 0) await mandar({ tipo: 'texto', texto: NAO_ENTENDI });
}

/**
 * A mensagem refeita depois de o servidor parar (RN28). Se a primeira tentativa já mudou algum dado, o modelo não é
 * chamado de novo: ele poderia escolher outra ação, ou a mesma em outra ordem, e a chave `mensagem:{id}:{n}` só
 * reconhece o pedido idêntico. A pessoa vê o que ficou feito, com Desfazer, e que a resposta parou no meio.
 */
async function retomar(db: Banco, mensagemId: number, mandar: Emitir): Promise<boolean> {
  const operacoes = db.$client
    .prepare(
      `SELECT o.id, EXISTS (SELECT 1 FROM operacao d WHERE d.desfaz_operacao_id = o.id
                              AND NOT EXISTS (SELECT 1 FROM operacao dd WHERE dd.desfaz_operacao_id = d.id))
              AS desfeita
         FROM operacao o WHERE o.mensagem_id = ? ORDER BY o.id`,
    )
    .all(mensagemId) as { id: number; desfeita: 0 | 1 }[];
  if (operacoes.length === 0) return false;
  for (const { id, desfeita } of operacoes) if (!desfeita) await mandar(eventoDaOperacao(db, id));
  await mandar({ tipo: 'texto', texto: PAROU_NO_MEIO });
  return true;
}

// ---- O que vai para o modelo ----

const DIAS_DE_CONVERSA = 3;
const MENSAGENS_ANTERIORES = 10;
/** Cada mensagem antiga vai cortada: o pedido inteiro mira 3 mil tokens. */
const LETRAS_POR_ANTERIOR = 300;

/** As mensagens dos últimos dias, da mais velha para a mais nova. */
function lerAnteriores(p: Pedido): LinhaMensagem[] {
  const desde = new Date(p.agora.getTime() - DIAS_DE_CONVERSA * 24 * 60 * 60 * 1000).toISOString();
  const anteriores = p.db.$client
    .prepare('SELECT * FROM mensagem WHERE id < ? AND criado_em >= ? ORDER BY id DESC LIMIT ?')
    .all(p.mensagemId, desde, MENSAGENS_ANTERIORES) as LinhaMensagem[];
  return anteriores.reverse();
}

/** O resumo dos dados, as mensagens dos últimos dias e a de agora. As instruções vão à parte. */
function montarPedido(p: Pedido, anteriores: LinhaMensagem[], hoje: Data): ModelMessage[] {
  return [
    { role: 'user', content: montarResumo(p.db, hoje) },
    ...anteriores.map((m): ModelMessage => {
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
          return `[o app mostrou o cartão ${descreverCartao(e.cartao)}]`;
        case 'pergunta':
          return e.apagar_lancamento_id === undefined
            ? `[o app perguntou, e espera a resposta para fazer: ${jsonDeDados([embalar(e.texto), ...e.opcoes.map(embalar)])}]`
            : `[o app perguntou se apaga o lançamento ${e.apagar_lancamento_id}; quem apaga é o toque da pessoa]`;
        case 'operacao':
          return `[o app fez: ${jsonDeDados(embalar(e.descricao))}${e.lancamento_id === undefined ? '' : `, lançamento ${e.lancamento_id}`}]`;
        case 'ia_pausada':
        case 'erro':
          return '[a IA estava em pausa e não respondeu esta mensagem]';
        case 'fim':
          return '';
      }
    })
    .join('\n');
}

/** O `id` dos lançamentos vai junto, para "apaga o segundo" ter o que apagar. */
function descreverCartao(cartao: CartaoDoChat): string {
  switch (cartao.tipo) {
    case 'cabe':
      return `"cabe": ${jsonDeDados({
        descricao: embalar(cartao.descricao),
        ...cartao.pedido,
        resposta: cartao.resultado.resposta,
      })}`;
    case 'lancamentos':
      return `"lancamentos": ${jsonDeDados(cartao.itens.map((l) => [l['id'], embalar(String(l['descricao']))]))}`;
    default:
      return `"${cartao.tipo}"`;
  }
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
