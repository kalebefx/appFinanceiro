// Busca, somas e uso da IA (plano da S03, Tarefa 7; docs/api.md, blocos 4, 6 e 8).
import { hojeEmSaoPaulo } from '@appfinanceiro/core';
import { describe, expect, test } from 'vitest';
import { json, pedir, prepararComRelogio, criarAppDeTeste } from './ajuda';

// 14/12/2026 ao meio-dia em São Paulo.
const AGORA = new Date('2026-12-14T15:00:00.000Z');

type Preparado = Awaited<ReturnType<typeof prepararComRelogio>>;
type Item = Record<string, unknown> & { id: number };
interface Pagina {
  itens: Item[];
  proximo_cursor: string | null;
}
interface Soma {
  grupo: string;
  rotulo: string;
  total_centavos: number;
  quantidade: number;
}

async function lancar(p: Preparado, corpo: Record<string, unknown>): Promise<Item> {
  const resposta = await p.mudar('POST', '/api/v1/lancamentos', {
    sentido: 'sai',
    valor_centavos: 1000,
    data: '2026-12-10',
    descricao: 'Gasto',
    forma_pagamento: 'pix',
    ...corpo,
  });
  expect(resposta.status).toBe(201);
  return (await json<{ item: Item }>(resposta)).item;
}

async function categoria(p: Preparado, codigo: string): Promise<number> {
  const categorias = await json<Item[]>(await p.ler('/api/v1/categorias'));
  const achada = categorias.find((c) => c['codigo'] === codigo);
  if (!achada) throw new Error(`Falta a categoria ${codigo}.`);
  return achada.id;
}

async function pagina(p: Preparado, consulta: string): Promise<Pagina> {
  const resposta = await p.ler(`/api/v1/lancamentos?${consulta}`);
  expect(resposta.status).toBe(200);
  return json<Pagina>(resposta);
}

/** Todas as páginas, seguindo o `proximo_cursor`. */
async function todas(p: Preparado, consulta: string): Promise<Item[]> {
  const itens: Item[] = [];
  let cursor: string | null = null;
  do {
    const r: Pagina = await pagina(p, cursor ? `${consulta}&cursor=${cursor}` : consulta);
    itens.push(...r.itens);
    cursor = r.proximo_cursor;
  } while (cursor);
  return itens;
}

async function somas(p: Preparado, consulta: string): Promise<Soma[]> {
  const resposta = await p.ler(`/api/v1/lancamentos/somas?${consulta}`);
  expect(resposta.status).toBe(200);
  return json<Soma[]>(resposta);
}

describe('busca de lançamentos (GET /lancamentos)', () => {
  test('a busca acha "onibus" em "Ônibus" e trata % como letra', async () => {
    const p = await prepararComRelogio(AGORA);
    const onibus = await lancar(p, { descricao: 'Ônibus da manhã' });
    await lancar(p, { descricao: 'Mercado' });
    const comPorcento = await lancar(p, { descricao: 'Desconto 50% loja' });
    await lancar(p, { descricao: 'Desconto 50 loja' });
    await lancar(p, { descricao: 'Desconto 5 loja' });

    expect((await pagina(p, 'busca=onibus')).itens.map((l) => l.id)).toEqual([onibus.id]);
    expect((await pagina(p, 'busca=ÔNIBUS')).itens.map((l) => l.id)).toEqual([onibus.id]);
    expect((await pagina(p, `busca=${encodeURIComponent('50%')}`)).itens.map((l) => l.id)).toEqual([
      comPorcento.id,
    ]);
    expect((await pagina(p, 'busca=5_')).itens).toEqual([]);
  });

  test('a próxima página não repete nem pula quando há lançamentos do mesmo dia', async () => {
    const p = await prepararComRelogio(AGORA);
    const criados: number[] = [];
    for (let i = 0; i < 55; i++) criados.push((await lancar(p, { data: '2026-12-10' })).id);
    for (let i = 0; i < 3; i++) criados.push((await lancar(p, { data: '2026-12-11' })).id);

    const primeira = await pagina(p, 'origem=tela');
    expect(primeira.itens).toHaveLength(50);
    expect(primeira.proximo_cursor).not.toBeNull();

    const itens = await todas(p, 'origem=tela');
    const ids = itens.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort((a, b) => a - b)).toEqual([...criados].sort((a, b) => a - b));
    // Os mais novos primeiro: os do dia 11, depois os do dia 10 do maior id para o menor.
    expect(itens.slice(0, 3).every((l) => l['data'] === '2026-12-11')).toBe(true);
  });

  test('os filtros de categoria, conferido e período valem juntos', async () => {
    const p = await prepararComRelogio(AGORA);
    const alimentacao = await categoria(p, 'alimentacao');
    const certo = await lancar(p, { categoria_id: alimentacao, data: '2026-12-05' });
    await lancar(p, { categoria_id: alimentacao, data: '2026-11-30' });
    await lancar(p, { data: '2026-12-05' });

    const r = await pagina(p, `categoria_id=${alimentacao}&conferido=1&de=2026-12-01&ate=2026-12-31`);
    expect(r.itens.map((l) => l.id)).toEqual([certo.id]);
    expect(r.proximo_cursor).toBeNull();
    expect((await pagina(p, 'conferido=0')).itens).toEqual([]);
  });

  test('só com o mês, responde como antes: a lista inteira, sem páginas', async () => {
    const p = await prepararComRelogio(AGORA);
    for (let i = 0; i < 55; i++) await lancar(p, {});

    const r = await pagina(p, 'mes=2026-12');
    expect(r.itens).toHaveLength(55);
    expect(r.proximo_cursor).toBeNull();
  });

  test('cursor e período errados dão VALIDACAO no campo', async () => {
    const p = await prepararComRelogio(AGORA);
    const cursor = await p.ler('/api/v1/lancamentos?cursor=abc');
    expect(cursor.status).toBe(400);
    const periodo = await p.ler('/api/v1/lancamentos?de=2026-12-10&ate=2026-12-01');
    expect(periodo.status).toBe(400);
  });
});

describe('somas de lançamentos (GET /lancamentos/somas)', () => {
  test('as somas por categoria batem com a lista do mesmo período', async () => {
    const p = await prepararComRelogio(AGORA);
    const alimentacao = await categoria(p, 'alimentacao');
    const transporte = await categoria(p, 'transporte');
    await lancar(p, { categoria_id: alimentacao, valor_centavos: 4000 });
    await lancar(p, { categoria_id: alimentacao, valor_centavos: 2500 });
    await lancar(p, { categoria_id: transporte, valor_centavos: 700 });
    await lancar(p, { valor_centavos: 300 });
    await lancar(p, { categoria_id: alimentacao, valor_centavos: 9999, data: '2026-11-30' });
    await lancar(p, { sentido: 'entra', valor_centavos: 50000, forma_pagamento: undefined });

    const r = await somas(p, 'de=2026-12-01&ate=2026-12-31&agrupar=categoria');

    const lista = await todas(p, `de=2026-12-01&ate=2026-12-31&categoria_id=${alimentacao}`);
    const daLista = lista.reduce((t, l) => t + (l['valor_centavos'] as number), 0);
    expect(r).toEqual([
      { grupo: String(alimentacao), rotulo: 'Alimentação', total_centavos: daLista, quantidade: 2 },
      { grupo: String(transporte), rotulo: 'Transporte', total_centavos: 700, quantidade: 1 },
      { grupo: 'sem_categoria', rotulo: 'Sem categoria', total_centavos: 300, quantidade: 1 },
    ]);
  });

  test('as somas descontam o estorno e ignoram o que está fora da conta', async () => {
    const p = await prepararComRelogio(AGORA);
    const cartao = await p.mudar('POST', '/api/v1/cartoes', {
      apelido: 'Nubank',
      dia_fechamento: 25,
      dia_vencimento: 5,
    });
    const cartaoId = (await json<{ item: Item }>(cartao)).item.id;
    await lancar(p, {
      valor_centavos: 10000,
      forma_pagamento: 'cartao',
      cartao_id: cartaoId,
      descricao: 'Tênis',
    });
    const inserir = p.db.$client.prepare(
      `INSERT INTO lancamento (criado_em, origem, sentido, valor_centavos, data, mes_caixa, descricao,
         forma_pagamento, cartao_id, conferido, estado, motivo_fora)
       VALUES (?, 'tela', ?, ?, '2026-12-12', '2027-01', ?, ?, ?, 1, ?, ?)`,
    );
    // O estorno de parte do tênis, na mesma fatura de janeiro (RN08), e um gasto tirado da conta, gravados direto (a esteira do banco
    // pede o bruto, que aqui não importa).
    inserir.run(
      AGORA.toISOString(),
      'entra',
      3000,
      'Estorno tênis',
      'cartao',
      cartaoId,
      'interpretado',
      null,
    );
    inserir.run(AGORA.toISOString(), 'sai', 5000, 'Transferência', 'pix', null, 'fora_da_conta', 'pessoa');

    expect(await somas(p, 'de=2026-12-01&ate=2026-12-31&agrupar=mes')).toEqual([
      { grupo: '2027-01', rotulo: '2027-01', total_centavos: 7000, quantidade: 2 },
    ]);
  });

  test('agrupar e período errados dão VALIDACAO', async () => {
    const p = await prepararComRelogio(AGORA);
    expect((await p.ler('/api/v1/lancamentos/somas?de=2026-12-01&ate=2026-12-31&agrupar=dia')).status).toBe(
      400,
    );
    expect((await p.ler('/api/v1/lancamentos/somas?de=2026-12-31&ate=2026-12-01&agrupar=mes')).status).toBe(
      400,
    );
  });
});

describe('uso da IA (GET /estado e GET /uso-ia)', () => {
  const hoje = hojeEmSaoPaulo(AGORA);
  const usar = (db: Preparado['db'], dia: string, pedidos: number) =>
    db.$client
      .prepare(
        `INSERT INTO uso_ia (criado_em, dia, modelo, pedidos, tokens_entrada, tokens_saida)
         VALUES ('x', ?, 'modelo-falso', ?, ?, ?)`,
      )
      .run(dia, pedidos, pedidos * 100, pedidos * 10);

  async function estadoDaIa(limiteDia: number, pedidos: number) {
    const { app, db, cookie } = await criarAppDeTeste({
      agora: () => AGORA,
      ia: { temChave: true, limiteDia },
    });
    usar(db, hoje, pedidos);
    return json<{ ia: unknown; avisos: { tipo: string; mensagem: string }[] }>(
      await pedir(app, 'GET', '/api/v1/estado', { cookie }),
    );
  }

  test('GET /estado avisa perto do limite a partir de 80%', async () => {
    const antes = await estadoDaIa(10, 7);
    expect(antes.ia).toEqual({ situacao: 'ok', pedidos_hoje: 7, limite_dia: 10 });
    expect(antes.avisos.filter((a) => a.tipo === 'ia')).toEqual([]);

    const perto = await estadoDaIa(10, 8);
    expect(perto.ia).toEqual({ situacao: 'perto', pedidos_hoje: 8, limite_dia: 10 });
    expect(perto.avisos.filter((a) => a.tipo === 'ia')).toHaveLength(1);

    const pausada = await estadoDaIa(10, 10);
    expect(pausada.ia).toEqual({ situacao: 'pausada', pedidos_hoje: 10, limite_dia: 10 });
    expect(pausada.avisos.filter((a) => a.tipo === 'ia')).toHaveLength(1);
  });

  test('sem a chave da Groq, a IA fica pausada', async () => {
    const { app, cookie } = await criarAppDeTeste({ agora: () => AGORA });
    const estado = await json<{ ia: unknown }>(await pedir(app, 'GET', '/api/v1/estado', { cookie }));
    expect(estado.ia).toEqual({ situacao: 'pausada', pedidos_hoje: 0, limite_dia: 1000 });
  });

  test('GET /uso-ia soma o mês e mostra cada dia', async () => {
    const p = await prepararComRelogio(AGORA);
    usar(p.db, '2026-12-01', 2);
    usar(p.db, '2026-12-14', 3);
    usar(p.db, '2026-11-30', 50);

    const r = await json<unknown>(await p.ler('/api/v1/uso-ia?mes=2026-12'));
    expect(r).toEqual({
      pedidos: 5,
      tokens_entrada: 500,
      tokens_saida: 50,
      por_dia: [
        { dia: '2026-12-01', pedidos: 2, tokens_entrada: 200, tokens_saida: 20 },
        { dia: '2026-12-14', pedidos: 3, tokens_entrada: 300, tokens_saida: 30 },
      ],
    });
    // Sem o mês, vale o mês de hoje.
    expect(await json<unknown>(await p.ler('/api/v1/uso-ia'))).toEqual(r);
    expect((await p.ler('/api/v1/uso-ia?mes=2026-13')).status).toBe(400);
  });
});
