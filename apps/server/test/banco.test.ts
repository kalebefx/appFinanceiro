import { randomUUID } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { paraBruto } from '../src/banco/converter';
import { conexao_pluggy, conta_banco, execucao, lancamento, lancamento_bruto } from '../src/db/schema';
import { criarAppDeTeste, erroDe, json, pedir } from './ajuda';
import { contaFalsa, criarPluggyFalso, itemFalso, transacaoFalsa, type PluggyFalso } from './pluggy-falso';

// 14/12/2026 ao meio-dia em São Paulo: o "mês de hoje" é 2026-12.
const AGORA = new Date('2026-12-14T15:00:00.000Z');

type Item = Record<string, unknown> & { id: number };

function pluggyComDoisBancos(): PluggyFalso {
  return criarPluggyFalso({
    itens: {
      'item-inter': {
        item: itemFalso('item-inter', 'Banco de Mentira A'),
        contas: [
          contaFalsa('conta-a1', { nome: 'Conta Corrente', saldo_centavos: 120000 }),
          contaFalsa('cartao-a1', {
            tipo: 'cartao',
            nome: 'Cartão Roxo',
            saldo_centavos: 35000,
            dia_fechamento: 3,
            dia_vencimento: 10,
          }),
        ],
        documento: '12345678909',
      },
      'item-outro': {
        item: itemFalso('item-outro', 'Banco de Mentira B'),
        contas: [contaFalsa('conta-b1', { nome: 'Poupança', saldo_centavos: 500 })],
        documento: null,
      },
    },
  });
}

async function preparar(pluggy: PluggyFalso | null = pluggyComDoisBancos()) {
  const { app, db, cookie } = await criarAppDeTeste({ agora: () => AGORA, pluggy });
  const mudar = (metodo: string, caminho: string, corpo?: unknown, chave = randomUUID()) =>
    pedir(app, metodo, caminho, { cookie, chave, ...(corpo !== undefined ? { corpo } : {}) });
  const ler = (caminho: string) => pedir(app, 'GET', caminho, { cookie });
  return { app, db, cookie, mudar, ler, pluggy };
}

describe('conversor da Pluggy para o bruto', () => {
  test('RN27 transação de 01/02 01h UTC vira 31/01', () => {
    const t = transacaoFalsa({
      id: 't1',
      conta_id: 'conta-a1',
      data_hora: '2027-02-01T01:00:00.000Z',
      valor_centavos: -1500,
    });
    expect(paraBruto(t).data).toBe('2027-01-31');
    // O carimbo fica como veio, em UTC.
    expect(paraBruto(t).colunas.data_hora_pluggy).toBe('2027-02-01T01:00:00.000Z');
  });

  test('o bruto não guarda o número do cartão', () => {
    const t = transacaoFalsa({
      id: 't2',
      conta_id: 'cartao-a1',
      data_hora: '2026-12-10T15:00:00.000Z',
      valor_centavos: -9990,
      cartao: { parcela: { numero: 2, total: 3 } },
    });
    expect(JSON.stringify(t.dados)).toContain('cardNumber');

    const { colunas } = paraBruto(t);
    expect(colunas.dados_json).not.toContain('cardNumber');
    const dados = JSON.parse(colunas.dados_json) as { creditCardMetadata: Record<string, unknown> };
    // O resto do objeto fica: a parcela, por exemplo.
    expect(dados.creditCardMetadata['installmentNumber']).toBe(2);
  });

  test('o bruto não guarda o número da conta de quem pagou ou recebeu', () => {
    const t = transacaoFalsa({
      id: 't3',
      conta_id: 'conta-a1',
      data_hora: '2026-12-10T15:00:00.000Z',
      valor_centavos: 25000,
      nome: 'Pessoa de Mentira',
    });
    expect(JSON.stringify(t.dados)).toContain('accountNumber');

    const { colunas } = paraBruto(t);
    expect(colunas.dados_json).not.toContain('accountNumber');
    expect(colunas.dados_json).not.toContain('branchNumber');
    expect(colunas.dados_json).toContain('Pessoa de Mentira');
  });

  test('saída da Pluggy vira sentido sai com valor positivo', () => {
    const saida = paraBruto(
      transacaoFalsa({
        id: 't4',
        conta_id: 'conta-a1',
        data_hora: '2026-12-10T15:00:00.000Z',
        valor_centavos: -4250,
      }),
    );
    expect(saida.sentido).toBe('sai');
    expect(saida.valor_centavos).toBe(4250);
    // No bruto, o valor fica com o sinal que veio.
    expect(saida.colunas.valor_centavos).toBe(-4250);

    const entrada = paraBruto(
      transacaoFalsa({
        id: 't5',
        conta_id: 'conta-a1',
        data_hora: '2026-12-10T15:00:00.000Z',
        valor_centavos: 300000,
      }),
    );
    expect(entrada.sentido).toBe('entra');
    expect(entrada.valor_centavos).toBe(300000);
  });

  test('o documento da contraparte fica só com os dígitos e o pendente vira 1', () => {
    const t = transacaoFalsa({
      id: 't6',
      conta_id: 'conta-a1',
      data_hora: '2026-12-10T15:00:00.000Z',
      valor_centavos: -1000,
      pendente: true,
    });
    const { colunas } = paraBruto({ ...t, documento_contraparte: '12.345.678/0001-90' });
    expect(colunas.documento_contraparte).toBe('12345678000190');
    expect(colunas.pendente).toBe(1);
  });
});

describe('ligar o banco', () => {
  test('RF45 ligar o banco sem data começa no dia 1 do mês', async () => {
    const { mudar, db } = await preparar();
    const resposta = await mudar('POST', '/api/v1/banco/conexoes', { item_id_pluggy: 'item-inter' });
    expect(resposta.status).toBe(201);
    const corpo = await json<{ operacao_id: number; item: Item }>(resposta);
    expect(corpo.operacao_id).toBeGreaterThan(0);
    expect(corpo.item['data_inicio']).toBe('2026-12-01');

    const conexao = db.select().from(conexao_pluggy).get();
    expect(conexao).toMatchObject({
      item_id_pluggy: 'item-inter',
      banco_nome: 'Banco de Mentira A',
      status_pluggy: 'UPDATED',
      data_inicio: '2026-12-01',
      documento_titular: '12345678909',
      excluido_em: null,
    });
  });

  test('RF45 ligar o banco com data escolhida guarda a data', async () => {
    const { mudar, db } = await preparar();
    const resposta = await mudar('POST', '/api/v1/banco/conexoes', {
      item_id_pluggy: 'item-inter',
      data_inicio: '2026-11-15',
    });
    expect(resposta.status).toBe(201);
    expect(db.select().from(conexao_pluggy).get()?.data_inicio).toBe('2026-11-15');
  });

  test('RF45 data de início depois de hoje dá VALIDACAO', async () => {
    const { mudar, db } = await preparar();
    const resposta = await mudar('POST', '/api/v1/banco/conexoes', {
      item_id_pluggy: 'item-inter',
      data_inicio: '2026-12-15',
    });
    expect(resposta.status).toBe(400);
    expect((await erroDe(resposta)).campos).toHaveProperty('data_inicio');
    expect(db.select().from(conexao_pluggy).all()).toHaveLength(0);
  });

  test('RF65 ligar dois bancos guarda as contas dos dois', async () => {
    const { mudar, ler, db } = await preparar();
    expect((await mudar('POST', '/api/v1/banco/conexoes', { item_id_pluggy: 'item-inter' })).status).toBe(
      201,
    );
    expect((await mudar('POST', '/api/v1/banco/conexoes', { item_id_pluggy: 'item-outro' })).status).toBe(
      201,
    );

    const contas = db.select().from(conta_banco).all();
    expect(contas.map((c) => c.conta_id_pluggy).sort()).toEqual(['cartao-a1', 'conta-a1', 'conta-b1']);
    expect(contas.find((c) => c.conta_id_pluggy === 'cartao-a1')).toMatchObject({
      tipo: 'cartao',
      nome: 'Cartão Roxo',
      saldo_centavos: 35000,
      saldo_em: AGORA.toISOString(),
    });

    const banco = await json<{ banco_nome: string; contas: { nome: string }[] }[]>(
      await ler('/api/v1/banco'),
    );
    expect(banco.map((b) => b.banco_nome)).toEqual(['Banco de Mentira A', 'Banco de Mentira B']);
    expect(banco[0]?.contas).toHaveLength(2);
    expect(banco[1]?.contas).toHaveLength(1);
  });

  test('ligar o mesmo item duas vezes dá CONFLITO', async () => {
    const { mudar, db } = await preparar();
    expect((await mudar('POST', '/api/v1/banco/conexoes', { item_id_pluggy: 'item-inter' })).status).toBe(
      201,
    );
    const resposta = await mudar('POST', '/api/v1/banco/conexoes', { item_id_pluggy: 'item-inter' });
    expect(resposta.status).toBe(409);
    expect((await erroDe(resposta)).codigo).toBe('CONFLITO');
    expect(db.select().from(conexao_pluggy).all()).toHaveLength(1);
  });

  test('uma conta já ligada por outra conexão não muda de dono', async () => {
    const pluggy = pluggyComDoisBancos();
    const outro = pluggy.cenario.itens['item-outro'];
    if (!outro) throw new Error('O item de mentira deveria existir.');
    outro.contas.push(contaFalsa('conta-a1'));
    const { mudar, db } = await preparar(pluggy);
    expect((await mudar('POST', '/api/v1/banco/conexoes', { item_id_pluggy: 'item-inter' })).status).toBe(
      201,
    );
    const resposta = await mudar('POST', '/api/v1/banco/conexoes', { item_id_pluggy: 'item-outro' });
    expect(resposta.status).toBe(409);
    expect(db.select().from(conexao_pluggy).all()).toHaveLength(1);
  });

  test('a mesma Chave-Comando duas vezes devolve a primeira resposta, sem perguntar à Pluggy', async () => {
    const { mudar, pluggy } = await preparar();
    const chave = randomUUID();
    const primeira = await mudar('POST', '/api/v1/banco/conexoes', { item_id_pluggy: 'item-inter' }, chave);
    const antes = pluggy?.chamadas.length;
    const segunda = await mudar('POST', '/api/v1/banco/conexoes', { item_id_pluggy: 'item-inter' }, chave);
    expect(segunda.status).toBe(201);
    expect(await json(segunda)).toEqual(await json(primeira));
    expect(pluggy?.chamadas.length).toBe(antes);
  });

  test('Pluggy fora ao ligar dá BANCO_FORA e não grava nada', async () => {
    const pluggy = pluggyComDoisBancos();
    pluggy.cenario.fora = true;
    const { mudar, db } = await preparar(pluggy);
    const resposta = await mudar('POST', '/api/v1/banco/conexoes', { item_id_pluggy: 'item-inter' });
    expect(resposta.status).toBe(502);
    expect(await erroDe(resposta)).toMatchObject({
      codigo: 'BANCO_FORA',
      mensagem: 'O Meu Pluggy não respondeu. Tente de novo em alguns minutos.',
    });
    expect(db.select().from(conexao_pluggy).all()).toHaveLength(0);
    expect(db.select().from(conta_banco).all()).toHaveLength(0);
  });

  test('item que não existe no Meu Pluggy dá NAO_ENCONTRADO', async () => {
    const { mudar, db } = await preparar();
    const resposta = await mudar('POST', '/api/v1/banco/conexoes', { item_id_pluggy: 'item-que-nao-existe' });
    expect(resposta.status).toBe(404);
    expect((await erroDe(resposta)).mensagem).toBe(
      'Não achei esse banco no Meu Pluggy. Confira o id copiado.',
    );
    expect(db.select().from(conexao_pluggy).all()).toHaveLength(0);
  });

  test('desfazer o ligar tira a conexão e as contas', async () => {
    const { mudar, db } = await preparar();
    const ligar = await json<{ operacao_id: number }>(
      await mudar('POST', '/api/v1/banco/conexoes', { item_id_pluggy: 'item-inter' }),
    );
    const desfazer = await mudar('POST', `/api/v1/operacoes/${ligar.operacao_id}/desfazer`);
    expect(desfazer.status).toBe(200);
    expect(db.select().from(conexao_pluggy).all()).toHaveLength(0);
    expect(db.select().from(conta_banco).all()).toHaveLength(0);
  });
});

describe('desligar o banco', () => {
  test('desligar o banco mantém os lançamentos', async () => {
    const { mudar, ler, db } = await preparar();
    const ligado = await json<{ item: Item }>(
      await mudar('POST', '/api/v1/banco/conexoes', { item_id_pluggy: 'item-inter' }),
    );
    // Um lançamento que já veio do banco (a busca é a Tarefa 6: aqui ele é gravado direto).
    const conta = db
      .select()
      .from(conta_banco)
      .all()
      .find((c) => c.conta_id_pluggy === 'conta-a1');
    if (!conta) throw new Error('A conta deveria existir.');
    const busca = db
      .insert(execucao)
      .values({
        criado_em: AGORA.toISOString(),
        rotina: 'busca',
        gatilho: 'agenda',
        inicio_em: AGORA.toISOString(),
        fim_em: AGORA.toISOString(),
        resultado: 'ok',
      })
      .returning({ id: execucao.id })
      .get();
    const { colunas, data, sentido, valor_centavos } = paraBruto(
      transacaoFalsa({
        id: 't-1',
        conta_id: 'conta-a1',
        data_hora: '2026-12-10T15:00:00.000Z',
        valor_centavos: -3000,
      }),
    );
    const bruto = db
      .insert(lancamento_bruto)
      .values({
        ...colunas,
        criado_em: AGORA.toISOString(),
        conta_banco_id: conta.id,
        execucao_id: busca.id,
        visto_por_ultimo_em: AGORA.toISOString(),
      })
      .returning({ id: lancamento_bruto.id })
      .get();
    db.insert(lancamento)
      .values({
        criado_em: AGORA.toISOString(),
        lancamento_bruto_id: bruto.id,
        conta_banco_id: conta.id,
        origem: 'banco',
        sentido,
        valor_centavos,
        data,
        mes_caixa: data.slice(0, 7),
        descricao: colunas.descricao,
        forma_pagamento: 'pix',
        conferido: 0,
        estado: 'interpretado',
      })
      .run();

    const resposta = await mudar('DELETE', `/api/v1/banco/conexoes/${ligado.item.id}`);
    expect(resposta.status).toBe(200);
    expect((await json<{ operacao_id: number }>(resposta)).operacao_id).toBeGreaterThan(0);

    expect(db.select().from(conexao_pluggy).get()?.excluido_em).toBe(AGORA.toISOString());
    expect(
      db
        .select()
        .from(conta_banco)
        .all()
        .every((c) => c.excluido_em === AGORA.toISOString()),
    ).toBe(true);
    expect(db.select().from(lancamento).all()).toHaveLength(1);
    expect(db.select().from(lancamento_bruto).all()).toHaveLength(1);
    // O banco desligado sai da lista.
    expect(await json<unknown[]>(await ler('/api/v1/banco'))).toEqual([]);
  });

  test('desligar duas vezes dá NAO_ENCONTRADO', async () => {
    const { mudar } = await preparar();
    const ligado = await json<{ item: Item }>(
      await mudar('POST', '/api/v1/banco/conexoes', { item_id_pluggy: 'item-inter' }),
    );
    expect((await mudar('DELETE', `/api/v1/banco/conexoes/${ligado.item.id}`)).status).toBe(200);
    const deNovo = await mudar('DELETE', `/api/v1/banco/conexoes/${ligado.item.id}`);
    expect(deNovo.status).toBe(404);
  });

  test('religar um banco desligado volta a mesma conexão e as mesmas contas', async () => {
    const { mudar, db, ler } = await preparar();
    const ligado = await json<{ item: Item }>(
      await mudar('POST', '/api/v1/banco/conexoes', { item_id_pluggy: 'item-inter' }),
    );
    await mudar('DELETE', `/api/v1/banco/conexoes/${ligado.item.id}`);
    const religado = await mudar('POST', '/api/v1/banco/conexoes', {
      item_id_pluggy: 'item-inter',
      data_inicio: '2026-12-10',
    });
    expect(religado.status).toBe(201);
    expect((await json<{ item: Item }>(religado)).item.id).toBe(ligado.item.id);

    expect(db.select().from(conexao_pluggy).all()).toHaveLength(1);
    expect(db.select().from(conexao_pluggy).get()).toMatchObject({
      excluido_em: null,
      data_inicio: '2026-12-10',
    });
    expect(db.select().from(conta_banco).all()).toHaveLength(2);
    expect(
      db
        .select()
        .from(conta_banco)
        .all()
        .every((c) => c.excluido_em === null),
    ).toBe(true);
    expect(await json<unknown[]>(await ler('/api/v1/banco'))).toHaveLength(1);
  });
});

describe('renovar a autorização', () => {
  test('RF59 renovar devolve o endereço do Meu Pluggy', async () => {
    const { mudar, ler } = await preparar();
    const ligado = await json<{ item: Item }>(
      await mudar('POST', '/api/v1/banco/conexoes', { item_id_pluggy: 'item-inter' }),
    );
    const resposta = await ler(`/api/v1/banco/conexoes/${ligado.item.id}/renovar`);
    expect(resposta.status).toBe(200);
    expect(await json(resposta)).toEqual({ url: 'https://meu.pluggy.ai' });
    expect((await ler('/api/v1/banco/conexoes/999/renovar')).status).toBe(404);
  });

  test('RF44 RF59 a lista do banco mostra status, última atualização e vencimento', async () => {
    const { mudar, ler } = await preparar();
    await mudar('POST', '/api/v1/banco/conexoes', { item_id_pluggy: 'item-inter' });
    const [banco] = await json<Record<string, unknown>[]>(await ler('/api/v1/banco'));
    expect(banco).toMatchObject({
      banco_nome: 'Banco de Mentira A',
      status_pluggy: 'UPDATED',
      ultima_atualizacao_pluggy_em: '2026-12-14T09:00:00.000Z',
      autorizacao_vence_em: '2027-12-12T00:00:00.000Z',
      data_inicio: '2026-12-01',
      ultima_busca: null,
    });
    // Nunca o documento do titular, nem número de conta.
    expect(banco).not.toHaveProperty('documento_titular');
  });
});

describe('sem as chaves da Pluggy', () => {
  test('sem as chaves da Pluggy as rotas do banco dizem que não está configurado', async () => {
    const { mudar, ler } = await preparar(null);
    const respostas = [
      await ler('/api/v1/banco'),
      await mudar('POST', '/api/v1/banco/conexoes', { item_id_pluggy: 'item-inter' }),
      await mudar('DELETE', '/api/v1/banco/conexoes/1'),
      await ler('/api/v1/banco/conexoes/1/renovar'),
    ];
    for (const resposta of respostas) {
      expect(resposta.status).toBe(502);
      expect(await erroDe(resposta)).toMatchObject({
        codigo: 'BANCO_FORA',
        mensagem: 'O banco não está configurado neste servidor.',
      });
    }
  });

  test('sem as chaves e com um banco ligado, o estado avisa', async () => {
    // Ligado com as chaves; depois o servidor sobe sem elas.
    const comChaves = await preparar();
    await comChaves.mudar('POST', '/api/v1/banco/conexoes', { item_id_pluggy: 'item-inter' });
    const { criarApp } = await import('../src/app');
    const app = criarApp(comChaves.db, { agora: () => AGORA, pluggy: null });
    const estado = await json<{ avisos: { tipo: string; mensagem: string }[] }>(
      await pedir(app, 'GET', '/api/v1/estado', { cookie: comChaves.cookie }),
    );
    expect(estado.avisos).toContainEqual({
      tipo: 'configuracao',
      mensagem: 'Falta a chave PLUGGY_CLIENT_ID no servidor: o banco não atualiza.',
    });
  });

  test('sem as chaves e sem banco ligado, o estado não avisa do banco', async () => {
    const { ler } = await preparar(null);
    const estado = await json<{ avisos: { tipo: string }[] }>(await ler('/api/v1/estado'));
    expect(estado.avisos.filter((a) => a.tipo === 'configuracao')).toEqual([]);
  });
});
