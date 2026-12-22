// O histórico do chat conta o estado de agora (RNF11, RN28): o cartão "cabe?" que já virou desejo, a operação já
// desfeita e a pergunta de apagar já respondida. O que está gravado na mensagem não muda: tudo se calcula na leitura.
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { EventoDoChat } from '../src/chat/eventos';
import { erroDe, json } from './ajuda';
import { chama, modeloFalso, preparar, TENIS, usa } from './chat-falso';

type P = Awaited<ReturnType<typeof preparar>>;
type Linha = Record<string, unknown>;

const DESEJO = { descricao: 'Tênis', total_centavos: 30000, mes: '2027-01' };
const lancar = (descricao: string) =>
  usa(chama('lancar', { itens: [{ sentido: 'sai', descricao, valor_centavos: 3000 }] }));

/** Os eventos da última resposta, pelo histórico, e o id dela. */
async function ultima(p: P): Promise<{ id: number; eventos: EventoDoChat[] }> {
  const [mensagem] = (await p.historico()).itens;
  if (mensagem?.papel !== 'ia') throw new Error('A última mensagem deveria ser da IA.');
  return mensagem;
}
const evento = async (p: P, posicao = 0) => (await ultima(p)).eventos[posicao];
const guardar = (p: P, mensagem_id: number, posicao: number, corpo: Linha = {}) =>
  p.enviar('POST', '/desejos', { ...DESEJO, ...corpo, cartao: { mensagem_id, posicao } });
const apagarLancamento = (p: P, id: unknown) => p.enviar('DELETE', `/lancamentos/${String(id)}`);
const desfazer = (p: P, id: number) => p.enviar('POST', `/operacoes/${id}/desfazer`);
const gravado = (p: P) =>
  p.db.$client.prepare('SELECT resultado_json FROM mensagem ORDER BY id').pluck().all() as string[];

async function guardou(resposta: Response) {
  expect(resposta.status, JSON.stringify(await resposta.clone().json())).toBe(201);
  return json<{ operacao_id: number; item: Linha & { id: number } }>(resposta);
}
const JA_GUARDADO = { codigo: 'CONFLITO', mensagem: 'Esse desejo já foi guardado.' };

beforeEach(() => void vi.spyOn(console, 'error').mockImplementation(() => undefined));
afterEach(() => vi.restoreAllMocks());

describe('RF29 guardar o desejo pelo cartão do chat', () => {
  async function comCartao(...tenis: Linha[]) {
    const chamadas = (tenis.length > 0 ? tenis : [TENIS]).map((t) => chama('cabe', t));
    const p = await preparar(modeloFalso(usa(...chamadas)));
    const eventos = await p.conversar('cabe um tênis de 300 em janeiro?');
    const fim = eventos.at(-1);
    const { id } = await ultima(p);
    // O id do `fim` é o da mensagem da IA no histórico: a tela usa qualquer um dos dois.
    expect(fim).toEqual({ tipo: 'fim', mensagem_id: id });
    return { p, id };
  }

  test('o mesmo cartão só guarda uma vez, mesmo com outra Chave-Comando e outro mês', async () => {
    const { p, id } = await comCartao();
    expect(await evento(p)).not.toHaveProperty('guardado');
    const { operacao_id, item } = await guardou(await guardar(p, id, 0));
    expect(item).toMatchObject({ mensagem_id: id, mensagem_posicao: 0 });
    for (const corpo of [{}, { mes: '2027-05' }]) {
      const outra = await guardar(p, id, 0, corpo);
      expect(outra.status).toBe(409);
      expect(await erroDe(outra)).toEqual(JA_GUARDADO);
    }
    expect(await json<Linha[]>(await p.enviar('GET', '/desejos'))).toHaveLength(2); // o do seed e este
    expect(await evento(p)).toMatchObject({ tipo: 'cartao', guardado: { operacao_id, mes: '2027-01' } });
  });

  test('o `guardado` segue o desejo: outro mês, desfeito, guardado de novo, excluído', async () => {
    const { p, id } = await comCartao();
    const um = await guardou(await guardar(p, id, 0));
    await p.enviar('PATCH', `/desejos/${um.item.id}`, { mes: '2027-06' });
    expect(await evento(p)).toMatchObject({ guardado: { operacao_id: um.operacao_id, mes: '2027-06' } });

    const { operacao_id: mudou } = await json<{ operacao_id: number }>(
      await p.enviar('PATCH', `/desejos/${um.item.id}`, { mes: '2027-07' }),
    );
    await desfazer(p, mudou);
    expect(await evento(p)).toMatchObject({ guardado: { mes: '2027-06' } });
    await p.enviar('DELETE', `/desejos/${um.item.id}`);
    expect(await evento(p)).not.toHaveProperty('guardado');

    // O id do desejo apagado é reaproveitado pelo banco: a operação tem de ser a do desejo novo.
    const dois = await guardou(await guardar(p, id, 0));
    expect(await evento(p)).toMatchObject({ guardado: { operacao_id: dois.operacao_id, mes: '2027-01' } });
    expect((await desfazer(p, dois.operacao_id)).status).toBe(200);
    expect(await evento(p)).not.toHaveProperty('guardado');
    await guardou(await guardar(p, id, 0));
  });

  test('o comprado conta como guardado; o desistido, não', async () => {
    const { p, id } = await comCartao();
    const { item } = await guardou(await guardar(p, id, 0));
    const compra = await p.enviar('POST', `/desejos/${item.id}/comprar`, {
      data: '2026-12-18',
      forma_pagamento: 'pix',
    });
    expect(compra.status).toBe(200);
    expect((await guardar(p, id, 0)).status).toBe(409);
    expect(await evento(p)).toHaveProperty('guardado');

    await desfazer(p, (await json<{ operacao_id: number }>(compra)).operacao_id);
    const { operacao_id: desistiu } = await json<{ operacao_id: number }>(
      await p.enviar('POST', `/desejos/${item.id}/desistir`),
    );
    expect(await evento(p)).not.toHaveProperty('guardado');
    await guardou(await guardar(p, id, 0));
    // Com outro no lugar, desfazer a desistência deixaria dois do mesmo cartão.
    const voltou = await desfazer(p, desistiu);
    expect(voltou.status).toBe(409);
  });

  test('dois cartões na mesma resposta guardam dois desejos, cada um na sua posição', async () => {
    const { p, id } = await comCartao(TENIS, { ...TENIS, descricao: 'Bota' });
    await guardou(await guardar(p, id, 1, { descricao: 'Bota' }));
    const { eventos } = await ultima(p);
    expect(eventos[0]).not.toHaveProperty('guardado');
    expect(eventos[1]).toHaveProperty('guardado');
    await guardou(await guardar(p, id, 0));
  });

  test('cartão que não existe dá VALIDACAO, e nada é gravado', async () => {
    const p = await preparar(modeloFalso(lancar('Mercado')));
    await p.conversar('gastei 30 no mercado');
    const { id } = await ultima(p);
    // A operação não é um cartão; a posição 9 não existe; a mensagem anterior é da pessoa; a 999 não existe.
    for (const [mensagem_id, posicao] of [
      [id, 0],
      [id, 9],
      [id - 1, 0],
      [999, 0],
    ] as const) {
      const resposta = await guardar(p, mensagem_id, posicao);
      expect(resposta.status).toBe(400);
      expect((await erroDe(resposta)).campos).toHaveProperty('cartao');
    }
    for (const cartao of [{ mensagem_id: id }, { mensagem_id: id, posicao: -1 }, 'x', null]) {
      expect((await p.enviar('POST', '/desejos', { ...DESEJO, cartao })).status).toBe(400);
    }
    expect(await json<Linha[]>(await p.enviar('GET', '/desejos'))).toHaveLength(1);
  });

  test('sem cartão, o desejo pelo formulário pode repetir', async () => {
    const p = await preparar(null);
    await guardou(await p.enviar('POST', '/desejos', DESEJO));
    await guardou(await p.enviar('POST', '/desejos', DESEJO));
  });
});

describe('RNF11 a operação e a pergunta contam o que aconteceu depois', () => {
  test('a operação desfeita vem com `desfeita`; desfazer o desfazer tira a marca', async () => {
    const p = await preparar(modeloFalso(lancar('Mercado')));
    const eventos = await p.conversar('gastei 30 no mercado', 'a-mesma');
    const [operacao] = eventos;
    if (operacao?.tipo !== 'operacao') throw new Error('Esperava a operação.');
    const antes = gravado(p);
    expect(await evento(p)).toEqual(operacao);

    const { operacao_id: volta } = await json<{ operacao_id: number }>(
      await desfazer(p, operacao.operacao_id),
    );
    expect(await evento(p)).toEqual({ ...operacao, desfeita: true });
    // A mesma chave também conta o estado de agora, e o que está gravado não muda.
    expect((await p.conversar('gastei 30 no mercado', 'a-mesma'))[0]).toEqual({
      ...operacao,
      desfeita: true,
    });
    expect(gravado(p)).toEqual(antes);

    await desfazer(p, volta);
    expect(await evento(p)).toEqual(operacao);
    await desfazer(p, operacao.operacao_id);
    expect(await evento(p)).toEqual({ ...operacao, desfeita: true });
  });

  test('o lançamento apagado marca a operação e a pergunta, mesmo com o id dele num lançamento novo', async () => {
    const passos = [lancar('Mercado')];
    const p = await preparar(modeloFalso(...[0, 1, 2].map((n) => () => passos[n] ?? [])));
    await p.conversar('gastei 30 no mercado');
    const operacao = await evento(p);
    if (operacao?.tipo !== 'operacao') throw new Error('Esperava a operação.');
    const id = operacao.lancamento_id;
    passos.push(usa(chama('apagar_lancamento', { lancamento_id: id })), lancar('Padaria'));
    await p.conversar('apaga o mercado');
    const pergunta = await evento(p);
    expect(pergunta).toMatchObject({ tipo: 'pergunta', apagar_lancamento_id: id });
    expect(pergunta).not.toHaveProperty('apagado');

    const { operacao_id: apagou } = await json<{ operacao_id: number }>(await apagarLancamento(p, id));
    const estado = async () => {
      const { itens } = await p.historico();
      const achar = (texto: string) => {
        const pedido = itens.find((m) => m.texto === texto);
        return itens.find((m) => m.id === pedido?.resposta_id)?.eventos[0];
      };
      return [achar('gastei 30 no mercado'), achar('apaga o mercado')];
    };
    const apagados = [
      { ...operacao, desfeita: true },
      { ...pergunta, apagado: true },
    ];
    expect(await estado()).toEqual(apagados);

    // Voltou com o Desfazer: é o mesmo lançamento.
    await desfazer(p, apagou);
    expect(await estado()).toEqual([operacao, pergunta]);
    await apagarLancamento(p, id);

    // O banco reaproveita o id: o gasto novo não é o que a pergunta queria apagar.
    await p.conversar('gastei 30 na padaria');
    expect(await evento(p)).toMatchObject({ tipo: 'operacao', lancamento_id: id });
    expect(await evento(p)).not.toHaveProperty('desfeita');
    expect(await estado()).toEqual(apagados);
  });

  test('o lançamento do banco, tirado da conta pela pessoa, também conta como apagado', async () => {
    const p = await preparar(modeloFalso(() => usa(chama('apagar_lancamento', { lancamento_id: 1 }))));
    await p.conversar('apaga isso');
    expect(await evento(p)).not.toHaveProperty('apagado');
    // Como fica o lançamento do banco depois do DELETE: ele não some, sai da conta.
    p.db.$client
      .prepare(
        `UPDATE lancamento SET estado = 'fora_da_conta', motivo_fora = 'pessoa', estado_definido_por = 'pessoa'
          WHERE id = 1`,
      )
      .run();
    expect(await evento(p)).toMatchObject({ apagado: true });
  });

  test('uma página cheia faz o mesmo número de consultas que uma vazia', async () => {
    const p = await preparar(null);
    const inserir = p.db.$client.prepare(
      "INSERT INTO mensagem (criado_em, papel, texto, resultado_json) VALUES ('2026-12-18T15:00:00.000Z', 'ia', '', ?)",
    );
    const contar = async () => {
      const espia = vi.spyOn(p.db.$client, 'prepare');
      expect((await p.historico()).itens.length).toBeGreaterThan(0);
      const n = espia.mock.calls.length;
      espia.mockRestore();
      return n;
    };
    const eventos = [
      { tipo: 'operacao', operacao_id: 1, descricao: 'x', lancamento_id: 1 },
      { tipo: 'pergunta', texto: 'Apagar?', opcoes: ['Apagar', 'Manter'], apagar_lancamento_id: 1 },
      { tipo: 'cartao', cartao: { tipo: 'cabe' } },
    ];
    inserir.run(JSON.stringify({ eventos }));
    const uma = await contar();
    for (let i = 0; i < 40; i++) inserir.run(JSON.stringify({ eventos }));
    expect(await contar()).toBe(uma);
  });
});
