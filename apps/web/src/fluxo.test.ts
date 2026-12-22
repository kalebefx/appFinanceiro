import { expect, test } from 'vitest';
import { ErroDaApi } from './api';
import { mandarMensagem, type EventoDoChat } from './fluxo';
import { erro, fluxoDoChat, instalarApiFalsa, type Rota } from './teste/api-falsa';

const TEXTO: EventoDoChat = { tipo: 'texto', texto: 'Anotei o pão de açúcar.' };
const FIM: EventoDoChat = { tipo: 'fim', mensagem_id: 7 };

const sse = (e: EventoDoChat, quebra = '\n') => `data: ${JSON.stringify(e)}${quebra}${quebra}`;
const emBytes = (texto: string) => new TextEncoder().encode(texto);

/** Manda uma mensagem contra a rota dada e junta o que chegou e o erro, se deu. */
async function mandar(rota: Rota, sinal = new AbortController().signal) {
  const { chamadas } = instalarApiFalsa({ 'POST /api/v1/mensagens': rota });
  const eventos: EventoDoChat[] = [];
  const falha: unknown = await mandarMensagem(
    'gastei 30 no pão',
    'chave-1',
    (e) => eventos.push(e),
    sinal,
  ).then(
    () => null,
    (e: unknown) => e,
  );
  return { chamadas, eventos, falha };
}

const emPedacos = (...fluxo: (string | Uint8Array)[]): Rota => ({ status: 200, fluxo });

test('RN28 manda o texto com a chave dada e entrega os eventos na ordem', async () => {
  const { chamadas, eventos, falha } = await mandar(fluxoDoChat([TEXTO, FIM]));

  expect(falha).toBeNull();
  expect(eventos).toEqual([TEXTO, FIM]);
  expect(chamadas).toHaveLength(1);
  expect(chamadas[0]?.corpo).toEqual({ texto: 'gastei 30 no pão' });
  expect(chamadas[0]?.cabecalhos.get('Chave-Comando')).toBe('chave-1');
});

test.each(['\n', '\r\n', '\r'])(
  'um evento partido em qualquer byte chega inteiro, com acento (quebra %j)',
  async (quebra) => {
    // O fim em duas linhas de `data`: um \r\n partido não pode virar linha em branco e fechar o evento antes.
    const fim = `data: {"tipo":"fim",${quebra}data: "mensagem_id":7}${quebra}${quebra}`;
    const bytes = emBytes(sse(TEXTO, quebra) + fim);
    for (let corte = 1; corte < bytes.length; corte++) {
      const { eventos, falha } = await mandar(emPedacos(bytes.slice(0, corte), bytes.slice(corte)));
      expect(falha, `corte no byte ${corte}`).toBeNull();
      expect(eventos, `corte no byte ${corte}`).toEqual([TEXTO, FIM]);
    }
  },
);

test('um byte por vez também chega inteiro', async () => {
  const bytes = [...emBytes(sse(TEXTO, '\r\n') + sse(FIM, '\r\n'))].map((b) => Uint8Array.of(b));
  expect((await mandar(emPedacos(...bytes))).eventos).toEqual([TEXTO, FIM]);
});

test('vários eventos num pedaço só', async () => {
  const outro: EventoDoChat = { tipo: 'operacao', operacao_id: 3, descricao: 'Lançou Pão', lancamento_id: 9 };
  expect((await mandar(emPedacos(sse(TEXTO) + sse(outro) + sse(FIM)))).eventos).toEqual([TEXTO, outro, FIM]);
});

test('comentário, keep-alive e os campos event e id não viram evento', async () => {
  const { eventos, falha } = await mandar(
    emPedacos(': ola\n\n', sse(TEXTO), ':\n\n', 'event: ping\ndata: \n\n', `event: fim\nid: 2\n${sse(FIM)}`),
  );
  expect(falha).toBeNull();
  expect(eventos).toEqual([TEXTO, FIM]);
});

test('um dado em várias linhas é um evento só', async () => {
  const { eventos } = await mandar(emPedacos('data: {"tipo":"fim",\ndata: "mensagem_id":7}\n\n'));
  expect(eventos).toEqual([FIM]);
});

test('depois do fim, a promessa termina mesmo com o servidor deixando o fluxo aberto', async () => {
  expect((await mandar(fluxoDoChat([TEXTO, FIM], 'espera'))).falha).toBeNull();
});

test('erro antes do fluxo vira ErroDaApi, como no resto da API', async () => {
  const { eventos, falha } = await mandar({
    status: 400,
    corpo: erro('VALIDACAO', 'Escreva a mensagem.', { texto: 'não pode ficar vazio' }),
  });
  expect(falha).toBeInstanceOf(ErroDaApi);
  expect(falha).toMatchObject({
    codigo: 'VALIDACAO',
    mensagem: 'Escreva a mensagem.',
    campos: { texto: 'não pode ficar vazio' },
  });
  expect(eventos).toEqual([]);
});

test('sessão vencida vira NAO_AUTENTICADO, mesmo sem o formato de erro', async () => {
  expect((await mandar({ status: 401 })).falha).toMatchObject({ codigo: 'NAO_AUTENTICADO' });
});

test('sem conexão, avisa e não reenvia sozinho', async () => {
  const { chamadas, falha } = await mandar(() => {
    throw new TypeError('Failed to fetch');
  });
  expect(falha).toMatchObject({ codigo: 'SEM_CONEXAO' });
  expect(chamadas).toHaveLength(1);
});

test.each(['fecha', 'cai'] as const)(
  'fluxo que acaba sem fim é erro, nunca silêncio (%s)',
  async (depois) => {
    const { eventos, falha } = await mandar(fluxoDoChat([TEXTO], depois));
    expect(eventos).toEqual([TEXTO]);
    expect(falha).toMatchObject({
      codigo: 'SEM_CONEXAO',
      mensagem: 'A resposta parou no meio. Tente de novo.',
    });
  },
);

test('o evento erro que encerra o fluxo dá a mensagem do servidor, uma só', async () => {
  const recado: EventoDoChat = { tipo: 'erro', mensagem: 'Não consegui guardar a resposta.' };
  const { eventos, falha } = await mandar(fluxoDoChat([TEXTO, recado]));
  expect(eventos).toEqual([TEXTO, recado]);
  expect(falha).toMatchObject({ codigo: 'ERRO_INTERNO', mensagem: recado.mensagem });
});

test('fim pela metade, sem a linha em branco, também é erro', async () => {
  expect((await mandar(emPedacos(sse(TEXTO), `data: ${JSON.stringify(FIM)}\n`))).falha).toMatchObject({
    codigo: 'SEM_CONEXAO',
  });
});

test.each(['{"tipo":', 'null', '{"texto":"sem tipo"}'])('evento ilegível é erro (%s)', async (dado) => {
  const { eventos, falha } = await mandar(emPedacos(`data: ${dado}\n\n`, sse(FIM)));
  expect(eventos).toEqual([]);
  expect(falha).toMatchObject({ codigo: 'ERRO_INTERNO' });
});

test('cancelar no meio termina sem erro e sem mais eventos', async () => {
  const controle = new AbortController();
  instalarApiFalsa({ 'POST /api/v1/mensagens': fluxoDoChat([TEXTO], 'espera') });
  const eventos: EventoDoChat[] = [];
  const pronta = mandarMensagem('oi', 'chave-1', (e) => eventos.push(e), controle.signal);
  await expect.poll(() => eventos).toEqual([TEXTO]);

  controle.abort();

  await expect(pronta).resolves.toBeUndefined();
  expect(eventos).toEqual([TEXTO]);
});

test('cancelar dentro de um evento não entrega o seguinte do mesmo pedaço', async () => {
  const controle = new AbortController();
  instalarApiFalsa({ 'POST /api/v1/mensagens': emPedacos(sse(TEXTO) + sse(FIM)) });
  const eventos: EventoDoChat[] = [];
  await mandarMensagem(
    'oi',
    'chave-1',
    (e) => {
      eventos.push(e);
      controle.abort();
    },
    controle.signal,
  );
  expect(eventos).toEqual([TEXTO]);
});

test('cancelar antes de a resposta chegar termina sem erro', async () => {
  const { eventos, falha } = await mandar(fluxoDoChat([TEXTO, FIM]), AbortSignal.abort());
  expect(falha).toBeNull();
  expect(eventos).toEqual([]);
});
