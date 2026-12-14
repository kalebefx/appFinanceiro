import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { describe, expect, test } from 'vitest';
import type { App } from '../src/app';
import type { Banco } from '../src/db/abrir';
import { ajuste_sobra, conta_fixa_status, entrada, excecao_mes, lancamento } from '../src/db/schema';
import { criarAppDeTeste, pedir } from './ajuda';

// 14/12/2026 ao meio-dia em São Paulo: o "mês de hoje" é 2026-12.
const AGORA = new Date('2026-12-14T15:00:00.000Z');

interface Erro {
  codigo: string;
  mensagem: string;
  campos?: Record<string, string>;
}

type Item = Record<string, unknown> & { id: number };

async function preparar() {
  const { app, db, cookie } = await criarAppDeTeste({ agora: () => AGORA });

  /** Pedido com a sessão e, para quem muda dado, uma Chave-Comando nova. */
  const mudar = (metodo: string, caminho: string, corpo?: unknown) =>
    pedir(app, metodo, caminho, { cookie, chave: randomUUID(), ...(corpo !== undefined ? { corpo } : {}) });
  const ler = (caminho: string) => pedir(app, 'GET', caminho, { cookie });

  return { app, db, cookie, mudar, ler };
}

async function json<T>(resposta: Response): Promise<T> {
  return (await resposta.json()) as T;
}

async function erroDe(resposta: Response): Promise<Erro> {
  return (await json<{ erro: Erro }>(resposta)).erro;
}

const SALARIO = {
  nome: 'Salário',
  tipo: 'salario',
  valor_centavos: 300000,
  certeza: 'certa',
  recorrente: 1,
  dia_inicio: 1,
  dia_fim: 5,
};

async function cadastrarSalario(mudar: Awaited<ReturnType<typeof preparar>>['mudar']): Promise<Item> {
  const resposta = await mudar('POST', '/api/v1/entradas', SALARIO);
  expect(resposta.status).toBe(201);
  return (await json<{ item: Item }>(resposta)).item;
}

/** Um lançamento ligado à entrada, gravado direto: o lançamento à mão chega na Tarefa 8. */
function ligarLancamento(db: Banco, entradaId: number): void {
  db.insert(lancamento)
    .values({
      criado_em: AGORA.toISOString(),
      origem: 'tela',
      sentido: 'entra',
      valor_centavos: 300000,
      data: '2026-12-03',
      mes_caixa: '2026-12',
      descricao: 'Salário',
      conferido: 1,
      entrada_id: entradaId,
      ligacao_definida_por: 'pessoa',
    })
    .run();
}

async function desfazer(app: App, cookie: string, operacaoId: number): Promise<Response> {
  return pedir(app, 'POST', `/api/v1/operacoes/${operacaoId}/desfazer`, { cookie, chave: randomUUID() });
}

describe('entradas', () => {
  test('RF01 cadastra salário certo com janela do dia 1 ao 5', async () => {
    const { mudar, ler } = await preparar();

    const resposta = await mudar('POST', '/api/v1/entradas', SALARIO);

    expect(resposta.status).toBe(201);
    const corpo = await json<{ operacao_id: number; item: Item }>(resposta);
    expect(corpo.operacao_id).toBeGreaterThan(0);
    expect(corpo.item).toMatchObject({ ...SALARIO, mes: null, excluido_em: null, excecoes: [] });

    const lista = await json<Item[]>(await ler('/api/v1/entradas'));
    expect(lista).toHaveLength(1);
    expect(lista[0]).toMatchObject(SALARIO);

    const um = await ler(`/api/v1/entradas/${corpo.item.id}`);
    expect(um.status).toBe(200);
    expect(await json<Item>(um)).toMatchObject(SALARIO);
  });

  test('RF05 cadastra freela incerto', async () => {
    const { mudar } = await preparar();

    const resposta = await mudar('POST', '/api/v1/entradas', {
      nome: 'Freela do site',
      tipo: 'freela',
      valor_centavos: 40000,
      certeza: 'incerta',
      recorrente: 0,
      mes: '2027-01',
    });

    expect(resposta.status).toBe(201);
    const { item } = await json<{ item: Item }>(resposta);
    expect(item).toMatchObject({
      tipo: 'freela',
      certeza: 'incerta',
      recorrente: 0,
      mes: '2027-01',
      dia_inicio: null,
      dia_fim: null,
    });
  });

  test('RF06 não vai vir neste mês, e Desfazer volta', async () => {
    const { app, db, cookie, mudar, ler } = await preparar();
    const salario = await cadastrarSalario(mudar);

    const resposta = await mudar('POST', `/api/v1/entradas/${salario.id}/excecoes`, {
      mes: '2026-12',
      tipo: 'nao_vai_vir',
    });

    expect(resposta.status).toBe(201);
    const { operacao_id, item } = await json<{ operacao_id: number; item: Item }>(resposta);
    expect(item).toMatchObject({
      entrada_id: salario.id,
      mes: '2026-12',
      tipo: 'nao_vai_vir',
      data_nova: null,
    });
    const comExcecao = await json<Item>(await ler(`/api/v1/entradas/${salario.id}`));
    expect(comExcecao['excecoes']).toEqual([
      expect.objectContaining({ mes: '2026-12', tipo: 'nao_vai_vir' }),
    ]);

    expect((await desfazer(app, cookie, operacao_id)).status).toBe(200);

    expect(db.select().from(excecao_mes).all()).toHaveLength(0);
    const semExcecao = await json<Item>(await ler(`/api/v1/entradas/${salario.id}`));
    expect(semExcecao['excecoes']).toEqual([]);
  });

  test('RF06 data nova no mesmo mês troca a exceção, e tirar a exceção apaga', async () => {
    const { db, mudar } = await preparar();
    const salario = await cadastrarSalario(mudar);
    await mudar('POST', `/api/v1/entradas/${salario.id}/excecoes`, { mes: '2026-12', tipo: 'nao_vai_vir' });

    const resposta = await mudar('POST', `/api/v1/entradas/${salario.id}/excecoes`, {
      mes: '2026-12',
      tipo: 'data_nova',
      data_nova: '2026-12-15',
    });

    expect(resposta.status).toBe(201);
    const { item } = await json<{ item: Item }>(resposta);
    expect(item).toMatchObject({ tipo: 'data_nova', data_nova: '2026-12-15' });
    expect(db.select().from(excecao_mes).all()).toHaveLength(1);

    const tirar = await mudar('DELETE', `/api/v1/entradas/${salario.id}/excecoes/${item.id}`);
    expect(tirar.status).toBe(200);
    expect(db.select().from(excecao_mes).all()).toHaveLength(0);

    const deNovo = await mudar('DELETE', `/api/v1/entradas/${salario.id}/excecoes/${item.id}`);
    expect(deNovo.status).toBe(404);
  });

  test('RF06 data nova sem a data, ou antes do mês, dá VALIDACAO', async () => {
    const { mudar } = await preparar();
    const salario = await cadastrarSalario(mudar);

    const semData = await mudar('POST', `/api/v1/entradas/${salario.id}/excecoes`, {
      mes: '2026-12',
      tipo: 'data_nova',
    });
    expect(semData.status).toBe(400);
    expect((await erroDe(semData)).campos).toHaveProperty('data_nova');

    const antes = await mudar('POST', `/api/v1/entradas/${salario.id}/excecoes`, {
      mes: '2026-12',
      tipo: 'data_nova',
      data_nova: '2026-11-30',
    });
    expect(antes.status).toBe(400);
    expect((await erroDe(antes)).campos).toHaveProperty('data_nova');
  });

  test('excluir entrada com lançamento ligado só marca excluido_em', async () => {
    const { db, mudar, ler } = await preparar();
    const salario = await cadastrarSalario(mudar);
    ligarLancamento(db, salario.id);

    const resposta = await mudar('DELETE', `/api/v1/entradas/${salario.id}`);

    expect(resposta.status).toBe(200);
    const linha = db.select().from(entrada).where(eq(entrada.id, salario.id)).get();
    expect(linha?.excluido_em).toBe(AGORA.toISOString());
    expect(await json<Item[]>(await ler('/api/v1/entradas'))).toEqual([]);
    expect((await ler(`/api/v1/entradas/${salario.id}`)).status).toBe(404);

    const deNovo = await mudar('DELETE', `/api/v1/entradas/${salario.id}`);
    expect(deNovo.status).toBe(409);
    expect((await erroDe(deNovo)).codigo).toBe('CONFLITO');
  });

  test('excluir entrada sem lançamento apaga', async () => {
    const { db, mudar } = await preparar();
    const salario = await cadastrarSalario(mudar);

    const resposta = await mudar('DELETE', `/api/v1/entradas/${salario.id}`);

    expect(resposta.status).toBe(200);
    expect(await json<{ item: unknown }>(resposta)).toMatchObject({ item: null });
    expect(db.select().from(entrada).all()).toHaveLength(0);
  });

  test('RN28 apagar entrada com exceção e desfazer devolve as exceções', async () => {
    const { app, db, cookie, mudar, ler } = await preparar();
    const salario = await cadastrarSalario(mudar);
    await mudar('POST', `/api/v1/entradas/${salario.id}/excecoes`, { mes: '2026-12', tipo: 'nao_vai_vir' });
    await mudar('POST', `/api/v1/entradas/${salario.id}/excecoes`, {
      mes: '2027-01',
      tipo: 'data_nova',
      data_nova: '2027-01-15',
    });

    const apagar = await mudar('DELETE', `/api/v1/entradas/${salario.id}`);
    expect(apagar.status).toBe(200);
    expect(db.select().from(entrada).all()).toHaveLength(0);
    expect(db.select().from(excecao_mes).all()).toHaveLength(0);

    const { operacao_id } = await json<{ operacao_id: number }>(apagar);
    expect((await desfazer(app, cookie, operacao_id)).status).toBe(200);

    const devolvida = await json<Item>(await ler(`/api/v1/entradas/${salario.id}`));
    expect(devolvida).toMatchObject(SALARIO);
    expect(devolvida['excecoes']).toEqual([
      expect.objectContaining({ mes: '2026-12', tipo: 'nao_vai_vir' }),
      expect.objectContaining({ mes: '2027-01', tipo: 'data_nova', data_nova: '2027-01-15' }),
    ]);
  });

  test('editar muda só o que veio e confere o item inteiro', async () => {
    const { mudar } = await preparar();
    const salario = await cadastrarSalario(mudar);

    const resposta = await mudar('PATCH', `/api/v1/entradas/${salario.id}`, { valor_centavos: 320000 });

    expect(resposta.status).toBe(200);
    expect((await json<{ item: Item }>(resposta)).item).toMatchObject({ ...SALARIO, valor_centavos: 320000 });

    const vira = await mudar('PATCH', `/api/v1/entradas/${salario.id}`, {
      recorrente: 0,
      mes: '2027-02',
      dia_inicio: null,
      dia_fim: null,
    });
    expect(vira.status).toBe(200);
    expect((await json<{ item: Item }>(vira)).item).toMatchObject({
      recorrente: 0,
      mes: '2027-02',
      dia_inicio: null,
    });

    const vazio = await mudar('PATCH', `/api/v1/entradas/${salario.id}`, {});
    expect(vazio.status).toBe(400);

    const sumiu = await mudar('PATCH', '/api/v1/entradas/999', { nome: 'Outro' });
    expect(sumiu.status).toBe(404);
  });

  test('valor zero, negativo ou com vírgula dá VALIDACAO com o campo', async () => {
    const { mudar, db } = await preparar();

    for (const valor of [0, -100, 19.9, '19,90']) {
      const resposta = await mudar('POST', '/api/v1/entradas', { ...SALARIO, valor_centavos: valor });
      expect(resposta.status, `valor ${String(valor)}`).toBe(400);
      const erro = await erroDe(resposta);
      expect(erro.codigo).toBe('VALIDACAO');
      expect(erro.campos).toHaveProperty('valor_centavos');
    }

    const fixa = await mudar('POST', '/api/v1/contas-fixas', {
      nome: 'Aluguel',
      tipo: 'moradia',
      valor_centavos: 0,
      valor_varia: 0,
      dia_vencimento: 10,
    });
    expect(fixa.status).toBe(400);
    expect((await erroDe(fixa)).campos).toHaveProperty('valor_centavos');

    const salario = await cadastrarSalario(mudar);
    const editar = await mudar('PATCH', `/api/v1/entradas/${salario.id}`, { valor_centavos: -1 });
    expect(editar.status).toBe(400);
    expect((await erroDe(editar)).campos).toHaveProperty('valor_centavos');
    expect(db.select().from(entrada).get()?.valor_centavos).toBe(300000);
  });

  test('janela com fim antes do início dá VALIDACAO', async () => {
    const { mudar } = await preparar();

    const resposta = await mudar('POST', '/api/v1/entradas', { ...SALARIO, dia_inicio: 10, dia_fim: 5 });

    expect(resposta.status).toBe(400);
    const erro = await erroDe(resposta);
    expect(erro.codigo).toBe('VALIDACAO');
    expect(erro.campos).toHaveProperty('dia_fim');

    // Editar só o fim também confere com o começo que já está gravado.
    const salario = await cadastrarSalario(mudar);
    const editar = await mudar('PATCH', `/api/v1/entradas/${salario.id}`, { dia_inicio: 6 });
    expect(editar.status).toBe(400);
    expect((await erroDe(editar)).campos).toHaveProperty('dia_fim');

    const diaQueNaoExiste = await mudar('POST', '/api/v1/entradas', { ...SALARIO, dia_fim: 32 });
    expect(diaQueNaoExiste.status).toBe(400);
    expect((await erroDe(diaQueNaoExiste)).campos).toHaveProperty('dia_fim');
  });

  test('mudar dado sem Chave-Comando dá VALIDACAO', async () => {
    const { app, cookie, db } = await preparar();

    const resposta = await pedir(app, 'POST', '/api/v1/entradas', { cookie, corpo: SALARIO });

    expect(resposta.status).toBe(400);
    expect((await erroDe(resposta)).campos).toHaveProperty('Chave-Comando');
    expect(db.select().from(entrada).all()).toHaveLength(0);
  });
});

describe('contas fixas', () => {
  test('RF07 cadastra conta fixa e ela nasce ativa', async () => {
    const { app, db, cookie, mudar } = await preparar();

    const resposta = await mudar('POST', '/api/v1/contas-fixas', {
      nome: 'Aluguel',
      tipo: 'moradia',
      valor_centavos: 120000,
      valor_varia: 0,
      dia_vencimento: 10,
      nome_extrato: 'IMOBILIARIA SOL',
    });

    expect(resposta.status).toBe(201);
    const { operacao_id, item } = await json<{ operacao_id: number; item: Item }>(resposta);
    expect(item).toMatchObject({
      nome: 'Aluguel',
      tipo: 'moradia',
      valor_centavos: 120000,
      dia_vencimento: 10,
    });
    const status = db.select().from(conta_fixa_status).all();
    expect(status).toEqual([
      expect.objectContaining({ conta_fixa_id: item.id, status: 'ativa', desde_mes: '2026-12' }),
    ]);

    // Desfazer o cadastro leva a conta e o status juntos.
    expect((await desfazer(app, cookie, operacao_id)).status).toBe(200);
    expect(db.select().from(conta_fixa_status).all()).toHaveLength(0);
  });

  test('RF08 conta que varia guarda o valor aproximado e o dia de vencimento', async () => {
    const { mudar } = await preparar();

    const resposta = await mudar('POST', '/api/v1/contas-fixas', {
      nome: 'Luz',
      tipo: 'outro',
      valor_centavos: 18000,
      valor_varia: 1,
      dia_vencimento: 31,
    });

    expect(resposta.status).toBe(201);
    expect((await json<{ item: Item }>(resposta)).item).toMatchObject({ valor_varia: 1, dia_vencimento: 31 });
  });
});

describe('categorias', () => {
  test('RNF12 começa com 8 categorias e aceita criar mais', async () => {
    const { mudar, ler } = await preparar();

    const comeco = await json<Item[]>(await ler('/api/v1/categorias'));
    expect(comeco.map((c) => c['nome'])).toEqual([
      'Alimentação',
      'Transporte',
      'Casa',
      'Saúde',
      'Estudos',
      'Lazer',
      'Compras',
      'Outro',
    ]);

    const resposta = await mudar('POST', '/api/v1/categorias', { nome: 'Pets', tipo: 'gasto' });

    expect(resposta.status).toBe(201);
    const { item } = await json<{ item: Item }>(resposta);
    expect(item).toMatchObject({ nome: 'Pets', tipo: 'gasto', codigo: null, ordem: 9 });
    expect(await json<Item[]>(await ler('/api/v1/categorias'))).toHaveLength(9);

    const repetida = await mudar('POST', '/api/v1/categorias', { nome: 'Pets', tipo: 'gasto' });
    expect(repetida.status).toBe(400);
    expect((await erroDe(repetida)).campos).toHaveProperty('nome');
  });
});

describe('categorias · excluir', () => {
  test('excluir uma das 8 de começo só marca excluido_em, para não perder o codigo', async () => {
    const { db, mudar, ler } = await preparar();
    const lazer = (await json<Item[]>(await ler('/api/v1/categorias'))).find((c) => c['codigo'] === 'lazer');

    const resposta = await mudar('DELETE', `/api/v1/categorias/${lazer?.id}`);

    expect(resposta.status).toBe(200);
    const linha = db.$client.prepare('SELECT codigo, excluido_em FROM categoria WHERE id = ?').get(lazer?.id);
    expect(linha).toEqual({ codigo: 'lazer', excluido_em: AGORA.toISOString() });
  });

  test('RN28 desfazer a exclusão com outra categoria de mesmo nome dá CONFLITO', async () => {
    const { app, cookie, mudar } = await preparar();
    const primeira = await json<{ item: Item }>(
      await mudar('POST', '/api/v1/categorias', { nome: 'Pets', tipo: 'gasto' }),
    );
    // Outra categoria depois dela: a Pets nova ganha outro id (o SQLite reaproveitaria o id apagado).
    await mudar('POST', '/api/v1/categorias', { nome: 'Gatos', tipo: 'gasto' });
    const excluir = await json<{ operacao_id: number }>(
      await mudar('DELETE', `/api/v1/categorias/${primeira.item.id}`),
    );
    await mudar('POST', '/api/v1/categorias', { nome: 'Pets', tipo: 'gasto' });

    const resposta = await desfazer(app, cookie, excluir.operacao_id);

    expect(resposta.status).toBe(409);
    expect((await erroDe(resposta)).codigo).toBe('CONFLITO');
  });
});

describe('ajustes', () => {
  test('RF63 dia a dia novo vale do mês atual em diante', async () => {
    const { db, mudar, ler } = await preparar();
    db.insert(ajuste_sobra)
      .values({
        criado_em: AGORA.toISOString(),
        desde_mes: '2026-10',
        dia_a_dia_centavos: 80000,
        folga_pct_centesimos: 800,
        folga_minima_centavos: 5000,
      })
      .run();

    const resposta = await mudar('PUT', '/api/v1/ajustes', { dia_a_dia_centavos: 100000 });

    expect(resposta.status).toBe(200);
    const esperado = {
      desde_mes: '2026-12',
      dia_a_dia_centavos: 100000,
      folga_pct_centesimos: 800,
      folga_minima_centavos: 5000,
      sugestao_dia_a_dia_centavos: null,
    };
    expect((await json<{ item: unknown }>(resposta)).item).toEqual(esperado);
    expect(await json<unknown>(await ler('/api/v1/ajustes'))).toEqual(esperado);

    // O mês passado continua com o valor que valia nele.
    const linhas = db.select().from(ajuste_sobra).orderBy(ajuste_sobra.desde_mes).all();
    expect(linhas.map((l) => [l.desde_mes, l.dia_a_dia_centavos])).toEqual([
      ['2026-10', 80000],
      ['2026-12', 100000],
    ]);

    // Mudar de novo no mesmo mês atualiza a linha do mês, sem criar outra.
    await mudar('PUT', '/api/v1/ajustes', { folga_minima_centavos: 10000 });
    const depois = db.select().from(ajuste_sobra).orderBy(ajuste_sobra.desde_mes).all();
    expect(depois).toHaveLength(2);
    expect(depois[1]).toMatchObject({ dia_a_dia_centavos: 100000, folga_minima_centavos: 10000 });
  });

  test('RN13 folga acima de 100% ou dia a dia gigante dá VALIDACAO', async () => {
    const { mudar } = await preparar();
    const folga = await mudar('PUT', '/api/v1/ajustes', {
      dia_a_dia_centavos: 100000,
      folga_pct_centesimos: 10001,
    });
    expect(folga.status).toBe(400);
    expect((await erroDe(folga)).campos).toEqual({ folga_pct_centesimos: 'use no máximo 100% (10000)' });
    const diaADia = await mudar('PUT', '/api/v1/ajustes', { dia_a_dia_centavos: Number.MAX_SAFE_INTEGER });
    expect(diaADia.status).toBe(400);
    expect((await erroDe(diaADia)).campos).toHaveProperty('dia_a_dia_centavos');
  });

  test('RF63 sem dia a dia definido, o primeiro PUT pede o valor', async () => {
    const { mudar, ler } = await preparar();

    expect(await json<unknown>(await ler('/api/v1/ajustes'))).toEqual({
      desde_mes: null,
      dia_a_dia_centavos: null,
      folga_pct_centesimos: 500,
      folga_minima_centavos: 5000,
      sugestao_dia_a_dia_centavos: null,
    });

    const semValor = await mudar('PUT', '/api/v1/ajustes', { folga_pct_centesimos: 700 });
    expect(semValor.status).toBe(400);
    expect((await erroDe(semValor)).campos).toHaveProperty('dia_a_dia_centavos');

    const comValor = await mudar('PUT', '/api/v1/ajustes', { dia_a_dia_centavos: 90000 });
    expect(comValor.status).toBe(200);
    expect((await json<{ item: unknown }>(comValor)).item).toMatchObject({
      desde_mes: '2026-12',
      dia_a_dia_centavos: 90000,
      folga_pct_centesimos: 500,
      folga_minima_centavos: 5000,
    });
  });
});
