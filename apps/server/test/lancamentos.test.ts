import type { DetalheMes } from '@appfinanceiro/core';
import { describe, expect, test } from 'vitest';
import { erroDe, json, pedir, prepararComRelogio } from './ajuda';

// 14/12/2026 ao meio-dia em São Paulo: o "mês de hoje" é 2026-12.
const AGORA = new Date('2026-12-14T15:00:00.000Z');

type Item = Record<string, unknown> & { id: number };
type Preparado = Awaited<ReturnType<typeof prepararComRelogio>>;

const SALARIO = {
  nome: 'Salário',
  tipo: 'salario',
  valor_centavos: 300000,
  certeza: 'certa',
  recorrente: 1,
  dia_inicio: 1,
  dia_fim: 5,
};

const LUZ = {
  nome: 'Luz',
  tipo: 'moradia',
  valor_centavos: 13000,
  valor_varia: 1,
  dia_vencimento: 10,
};

async function criar(mudar: Preparado['mudar'], caminho: string, corpo: unknown): Promise<Item> {
  const resposta = await mudar('POST', caminho, corpo);
  expect(resposta.status).toBe(201);
  return (await json<{ item: Item }>(resposta)).item;
}

async function categoriaDeGasto(ler: Preparado['ler']): Promise<number> {
  const categorias = await json<Item[]>(await ler('/api/v1/categorias'));
  const alimentacao = categorias.find((c) => c['codigo'] === 'alimentacao');
  if (!alimentacao) throw new Error('A categoria Alimentação deveria existir desde o começo.');
  return alimentacao.id;
}

async function detalhe(ler: Preparado['ler'], mes: string): Promise<DetalheMes> {
  const resposta = await ler(`/api/v1/meses/${mes}`);
  expect(resposta.status).toBe(200);
  return json<DetalheMes>(resposta);
}

function gasto(categoriaId: number | null, valor = 4000) {
  return {
    sentido: 'sai',
    valor_centavos: valor,
    data: '2026-12-14',
    descricao: 'Mercado',
    categoria_id: categoriaId,
    forma_pagamento: 'pix',
  };
}

describe('lançamento à mão', () => {
  test('RF10 lança gasto à mão e a sobra do mês cai o valor', async () => {
    const { mudar, ler } = await prepararComRelogio(AGORA);
    await criar(mudar, '/api/v1/entradas', SALARIO);
    const antes = await detalhe(ler, '2026-12');

    await criar(mudar, '/api/v1/lancamentos', gasto(await categoriaDeGasto(ler)));

    const depois = await detalhe(ler, '2026-12');
    expect(depois.livre_centavos).toBe(antes.livre_centavos - 4000);
  });

  test('RF11 guarda forma de pagamento, origem tela e conferido', async () => {
    const { mudar, ler } = await prepararComRelogio(AGORA);
    const categoria = await categoriaDeGasto(ler);

    const resposta = await mudar('POST', '/api/v1/lancamentos', gasto(categoria));
    expect(resposta.status).toBe(201);
    const { operacao_id, item } = await json<{ operacao_id: number; item: Item }>(resposta);
    expect(operacao_id).toBeGreaterThan(0);
    expect(item).toMatchObject({
      origem: 'tela',
      sentido: 'sai',
      valor_centavos: 4000,
      data: '2026-12-14',
      mes_caixa: '2026-12',
      descricao: 'Mercado',
      categoria_id: categoria,
      categoria_definida_por: 'pessoa',
      forma_pagamento: 'pix',
      conferido: 1,
      estado: 'interpretado',
    });

    const lido = await json<Item>(await ler(`/api/v1/lancamentos/${item.id}`));
    expect(lido).toMatchObject({ id: item.id, forma_pagamento: 'pix', bruto: null });

    const lista = await json<{ itens: Item[]; proximo_cursor: string | null }>(
      await ler('/api/v1/lancamentos?mes=2026-12'),
    );
    expect(lista.itens.map((l) => l.id)).toEqual([item.id]);
    expect(lista.proximo_cursor).toBeNull();
    const outroMes = await json<{ itens: Item[] }>(await ler('/api/v1/lancamentos?mes=2026-11'));
    expect(outroMes.itens).toEqual([]);
  });

  test('lista com mais de 500 lançamentos pede um mês, em vez de cortar calada', async () => {
    const { mudar, ler, db } = await prepararComRelogio(AGORA);
    await criar(mudar, '/api/v1/lancamentos', gasto(null));
    const inserir = db.$client.prepare(
      `INSERT INTO lancamento (criado_em, origem, sentido, valor_centavos, data, mes_caixa, descricao, forma_pagamento, conferido)
       SELECT criado_em, origem, sentido, valor_centavos, '2026-10-01', '2026-10', descricao, forma_pagamento, conferido
         FROM lancamento WHERE id = 1`,
    );
    for (let i = 0; i < 500; i++) inserir.run();

    expect((await ler('/api/v1/lancamentos?mes=2026-12')).status).toBe(200);
    const tudo = await ler('/api/v1/lancamentos');
    expect(tudo.status).toBe(400);
    expect((await erroDe(tudo)).campos?.['mes']).toBe('escolha um mês: são mais de 500 lançamentos');
  });

  test('cartão dá VALIDACAO: entra na próxima versão', async () => {
    const { mudar, ler } = await prepararComRelogio(AGORA);
    const resposta = await mudar('POST', '/api/v1/lancamentos', {
      ...gasto(await categoriaDeGasto(ler)),
      forma_pagamento: 'cartao',
    });
    expect(resposta.status).toBe(400);
    const erro = await erroDe(resposta);
    expect(erro.codigo).toBe('VALIDACAO');
    expect(erro.campos?.['forma_pagamento']).toBe('Cartão entra na próxima versão.');
  });

  test('valor zero, negativo ou com vírgula dá VALIDACAO com o campo', async () => {
    const { mudar, ler } = await prepararComRelogio(AGORA);
    const categoria = await categoriaDeGasto(ler);
    for (const valor of [0, -100, 19.9, '1990']) {
      const resposta = await mudar('POST', '/api/v1/lancamentos', {
        ...gasto(categoria),
        valor_centavos: valor,
      });
      expect(resposta.status).toBe(400);
      expect(Object.keys((await erroDe(resposta)).campos ?? {})).toEqual(['valor_centavos']);
    }
  });

  test('RN01 sem teto de valor, só o limite técnico de R$ 90 bilhões: a conta do mês fica exata', async () => {
    const { mudar, ler } = await prepararComRelogio(AGORA);
    const categoria = await categoriaDeGasto(ler);
    for (const valor of [Number.MAX_SAFE_INTEGER, 9_000_000_000_001]) {
      const resposta = await mudar('POST', '/api/v1/lancamentos', {
        ...gasto(categoria),
        valor_centavos: valor,
      });
      expect(resposta.status, `valor ${valor}`).toBe(400);
      expect((await erroDe(resposta)).campos).toEqual({ valor_centavos: 'use no máximo R$ 90 bilhões' });
    }
    // O antigo teto de R$ 10 milhões não existe mais, e R$ 90 bilhões ainda passa.
    for (const valor of [1_000_000_001, 9_000_000_000_000]) {
      const resposta = await mudar('POST', '/api/v1/lancamentos', {
        ...gasto(categoria),
        valor_centavos: valor,
      });
      expect(resposta.status, `valor ${valor}`).toBe(201);
    }
    const noLimite = await mudar('POST', '/api/v1/lancamentos', {
      ...gasto(categoria),
      valor_centavos: 9_000_000_000_000,
    });
    expect(noLimite.status).toBe(201);
    expect(Number.isSafeInteger((await detalhe(ler, '2026-12')).livre_centavos)).toBe(true);
  });

  test('categoria que não existe dá VALIDACAO no campo', async () => {
    const { mudar } = await prepararComRelogio(AGORA);
    const resposta = await mudar('POST', '/api/v1/lancamentos', gasto(9999));
    expect(resposta.status).toBe(400);
    expect((await erroDe(resposta)).campos?.['categoria_id']).toBeDefined();
  });

  test('Desfazer o lançamento volta a sobra de antes', async () => {
    const { mudar, ler } = await prepararComRelogio(AGORA);
    await criar(mudar, '/api/v1/entradas', SALARIO);
    const antes = await detalhe(ler, '2026-12');

    const resposta = await mudar('POST', '/api/v1/lancamentos', gasto(await categoriaDeGasto(ler)));
    const { operacao_id } = await json<{ operacao_id: number }>(resposta);
    expect((await detalhe(ler, '2026-12')).livre_centavos).toBe(antes.livre_centavos - 4000);

    const desfeito = await mudar('POST', `/api/v1/operacoes/${operacao_id}/desfazer`);
    expect(desfeito.status).toBe(200);
    expect((await detalhe(ler, '2026-12')).livre_centavos).toBe(antes.livre_centavos);
  });

  test('mudar categoria marca categoria_definida_por pessoa', async () => {
    const { mudar, ler } = await prepararComRelogio(AGORA);
    const semCategoria = await criar(mudar, '/api/v1/lancamentos', gasto(null));
    expect(semCategoria).toMatchObject({ categoria_id: null, categoria_definida_por: null });

    const categoria = await categoriaDeGasto(ler);
    const resposta = await mudar('PATCH', `/api/v1/lancamentos/${semCategoria.id}`, {
      categoria_id: categoria,
    });
    expect(resposta.status).toBe(200);
    expect((await json<{ item: Item }>(resposta)).item).toMatchObject({
      categoria_id: categoria,
      categoria_definida_por: 'pessoa',
    });
  });

  test('mudar a data muda o mes_caixa', async () => {
    const { mudar } = await prepararComRelogio(AGORA);
    const lancado = await criar(mudar, '/api/v1/lancamentos', gasto(null));
    const resposta = await mudar('PATCH', `/api/v1/lancamentos/${lancado.id}`, { data: '2026-11-30' });
    expect((await json<{ item: Item }>(resposta)).item).toMatchObject({
      data: '2026-11-30',
      mes_caixa: '2026-11',
    });
  });

  test('excluir lançamento à mão apaga, e Desfazer devolve', async () => {
    const { mudar, ler } = await prepararComRelogio(AGORA);
    const lancado = await criar(mudar, '/api/v1/lancamentos', gasto(null));

    const resposta = await mudar('DELETE', `/api/v1/lancamentos/${lancado.id}`);
    expect(resposta.status).toBe(200);
    const { operacao_id, item } = await json<{ operacao_id: number; item: unknown }>(resposta);
    expect(item).toBeNull();
    expect((await ler(`/api/v1/lancamentos/${lancado.id}`)).status).toBe(404);

    await mudar('POST', `/api/v1/operacoes/${operacao_id}/desfazer`);
    expect((await ler(`/api/v1/lancamentos/${lancado.id}`)).status).toBe(200);
  });
});

describe('baixas', () => {
  test('RF03 recebi o salário: baixa cria o lançamento ligado', async () => {
    const { mudar, ler } = await prepararComRelogio(AGORA);
    const salario = await criar(mudar, '/api/v1/entradas', SALARIO);

    const resposta = await mudar('POST', '/api/v1/baixas', { tipo: 'entrada', id: salario.id });
    expect(resposta.status).toBe(201);
    const { item } = await json<{ item: Item }>(resposta);
    expect(item).toMatchObject({
      origem: 'tela',
      sentido: 'entra',
      valor_centavos: 300000,
      data: '2026-12-14',
      mes_caixa: '2026-12',
      descricao: 'Salário',
      entrada_id: salario.id,
      ligacao_definida_por: 'pessoa',
      conferido: 1,
    });

    const linha = (await detalhe(ler, '2026-12')).linhas.find((l) => l.tipo === 'entrada');
    expect(linha).toMatchObject({ estado: 'real', real_centavos: 300000 });
  });

  test('RN06 salário de fevereiro caído em 30/01 conta em fevereiro', async () => {
    // 02/02/2027 em São Paulo: fevereiro é o mês de hoje, janeiro já fechou.
    const { mudar, ler } = await prepararComRelogio(new Date('2027-02-02T15:00:00.000Z'));
    const salario = await criar(mudar, '/api/v1/entradas', SALARIO);

    const resposta = await mudar('POST', '/api/v1/baixas', {
      tipo: 'entrada',
      id: salario.id,
      mes: '2027-02',
      data: '2027-01-30',
    });
    expect(resposta.status).toBe(201);
    expect((await json<{ item: Item }>(resposta)).item).toMatchObject({
      data: '2027-01-30',
      mes_caixa: '2027-02',
    });

    // Janeiro não ganha um salário a mais, e fevereiro mostra o salário como recebido.
    expect((await detalhe(ler, '2027-01')).entradas_certas_centavos).toBe(0);
    const fevereiro = await detalhe(ler, '2027-02');
    expect(fevereiro.entradas_certas_centavos).toBe(300000);
    expect(fevereiro.linhas.find((l) => l.tipo === 'entrada')).toMatchObject({ estado: 'real' });
  });

  test('RN06 salário de fevereiro pago em 30/01, com fevereiro ainda no futuro, conta o real em fevereiro', async () => {
    // 30/01/2027 em São Paulo: janeiro é o mês de hoje, fevereiro ainda é futuro.
    const { mudar, ler } = await prepararComRelogio(new Date('2027-01-30T15:00:00.000Z'));
    const salario = await criar(mudar, '/api/v1/entradas', SALARIO);
    const luz = await criar(mudar, '/api/v1/contas-fixas', LUZ);

    const recebeu = await mudar('POST', '/api/v1/baixas', {
      tipo: 'entrada',
      id: salario.id,
      mes: '2027-02',
      data: '2027-01-30',
      valor_centavos: 310000,
    });
    expect(recebeu.status).toBe(201);
    const pagou = await mudar('POST', '/api/v1/baixas', {
      tipo: 'conta_fixa',
      id: luz.id,
      mes: '2027-02',
      data: '2027-01-30',
      valor_centavos: 14300,
    });
    expect(pagou.status).toBe(201);

    const fevereiro = await detalhe(ler, '2027-02');
    expect(fevereiro.entradas_certas_centavos).toBe(310000);
    expect(fevereiro.fixas_centavos).toBe(14300);
    expect(fevereiro.linhas.find((l) => l.tipo === 'entrada')).toMatchObject({
      real_centavos: 310000,
      estado: 'real',
    });
    expect(fevereiro.linhas.find((l) => l.tipo === 'conta_fixa')).toMatchObject({
      real_centavos: 14300,
      estado: 'real',
    });
  });

  test('RN03 luz paga por 143 aparece real no detalhe do mês', async () => {
    const { mudar, ler } = await prepararComRelogio(AGORA);
    const luz = await criar(mudar, '/api/v1/contas-fixas', LUZ);

    const resposta = await mudar('POST', '/api/v1/baixas', {
      tipo: 'conta_fixa',
      id: luz.id,
      valor_centavos: 14300,
    });
    expect(resposta.status).toBe(201);
    expect((await json<{ item: Item }>(resposta)).item).toMatchObject({
      sentido: 'sai',
      valor_centavos: 14300,
      conta_fixa_id: luz.id,
      forma_pagamento: 'outro',
    });

    const dezembro = await detalhe(ler, '2026-12');
    expect(dezembro.fixas_centavos).toBe(14300);
    expect(dezembro.linhas.find((l) => l.tipo === 'conta_fixa')).toMatchObject({
      descricao: 'Luz',
      previsto_centavos: 13000,
      real_centavos: 14300,
      estado: 'real',
    });
  });

  test('baixa repetida no mesmo mês dá CONFLITO', async () => {
    const { mudar } = await prepararComRelogio(AGORA);
    const salario = await criar(mudar, '/api/v1/entradas', SALARIO);
    expect((await mudar('POST', '/api/v1/baixas', { tipo: 'entrada', id: salario.id })).status).toBe(201);

    const repetida = await mudar('POST', '/api/v1/baixas', { tipo: 'entrada', id: salario.id });
    expect(repetida.status).toBe(409);
    expect((await erroDe(repetida)).codigo).toBe('CONFLITO');
  });

  test('baixa com lancamento_id liga o lançamento que já existe', async () => {
    const { mudar, ler } = await prepararComRelogio(AGORA);
    const luz = await criar(mudar, '/api/v1/contas-fixas', LUZ);
    const pago = await criar(mudar, '/api/v1/lancamentos', { ...gasto(null, 14300), descricao: 'CEMIG' });

    const resposta = await mudar('POST', '/api/v1/baixas', {
      tipo: 'conta_fixa',
      id: luz.id,
      lancamento_id: pago.id,
    });
    expect(resposta.status).toBe(200);
    expect((await json<{ item: Item }>(resposta)).item).toMatchObject({
      id: pago.id,
      conta_fixa_id: luz.id,
      ligacao_definida_por: 'pessoa',
    });

    // Ligado, o pagamento ocupa o lugar da luz prevista: conta uma vez só, não 143 + 130.
    const dezembro = await detalhe(ler, '2026-12');
    expect(dezembro.fixas_centavos).toBe(14300);
    expect(dezembro.dia_a_dia_centavos).toBe(0);
  });

  test('baixa de quem não existe dá NAO_ENCONTRADO', async () => {
    const { mudar } = await prepararComRelogio(AGORA);
    const resposta = await mudar('POST', '/api/v1/baixas', { tipo: 'entrada', id: 999 });
    expect(resposta.status).toBe(404);
    expect((await erroDe(resposta)).mensagem).toBe('Não achei esse item. Ele pode ter sido excluído.');
  });
});

describe('decisões do QA da S01 (14/12/2026)', () => {
  test('RN04 gasto anotado com data futura conta no dia a dia do mês dele', async () => {
    const { mudar, ler } = await prepararComRelogio(AGORA);
    await criar(mudar, '/api/v1/entradas', SALARIO);
    const antes = await detalhe(ler, '2027-01');

    await criar(mudar, '/api/v1/lancamentos', { ...gasto(await categoriaDeGasto(ler)), data: '2027-01-10' });

    const depois = await detalhe(ler, '2027-01');
    expect(depois.dia_a_dia_centavos).toBe(antes.dia_a_dia_centavos + 4000);
    expect(depois.livre_centavos).toBe(antes.livre_centavos - 4000);
    // Dezembro não muda.
    expect((await detalhe(ler, '2026-12')).dia_a_dia_centavos).toBe(antes.dia_a_dia_centavos);
  });

  test('data a mais de 10 anos de hoje dá VALIDACAO no lançamento, na correção e na baixa', async () => {
    const { mudar, ler } = await prepararComRelogio(AGORA);
    const categoria = await categoriaDeGasto(ler);
    const certo = 'use uma data até 10 anos antes ou depois de hoje';
    for (const data of ['0000-01-01', '9999-12-31', '2037-01-01', '2016-11-30']) {
      const resposta = await mudar('POST', '/api/v1/lancamentos', { ...gasto(categoria), data });
      expect(resposta.status, data).toBe(400);
      expect((await erroDe(resposta)).campos, data).toEqual({ data: certo });
    }
    // 10 anos para cada lado ainda passa.
    for (const data of ['2036-12-31', '2016-12-01']) {
      const resposta = await mudar('POST', '/api/v1/lancamentos', { ...gasto(categoria), data });
      expect(resposta.status, data).toBe(201);
    }

    const lancado = await criar(mudar, '/api/v1/lancamentos', gasto(categoria));
    const corrigir = await mudar('PATCH', `/api/v1/lancamentos/${lancado.id}`, { data: '9999-12-31' });
    expect(corrigir.status).toBe(400);
    expect((await erroDe(corrigir)).campos).toEqual({ data: certo });

    const salario = await criar(mudar, '/api/v1/entradas', SALARIO);
    const baixa = await mudar('POST', '/api/v1/baixas', {
      tipo: 'entrada',
      id: salario.id,
      data: '0000-01-01',
    });
    expect(baixa.status).toBe(400);
    expect((await erroDe(baixa)).campos).toEqual({ data: certo });
  });

  test('corrigir com sentido diz que o sentido não muda, em vez de "Nada para mudar"', async () => {
    const { mudar, ler } = await prepararComRelogio(AGORA);
    const lancado = await criar(mudar, '/api/v1/lancamentos', gasto(await categoriaDeGasto(ler)));

    for (const corpo of [{ sentido: 'entra' }, { sentido: 'entra', descricao: 'Feira' }]) {
      const resposta = await mudar('PATCH', `/api/v1/lancamentos/${lancado.id}`, corpo);
      expect(resposta.status).toBe(400);
      expect((await erroDe(resposta)).campos).toEqual({
        sentido: 'o sentido não muda: exclua e anote de novo',
      });
    }
    const lido = await json<Item>(await ler(`/api/v1/lancamentos/${lancado.id}`));
    expect(lido).toMatchObject({ sentido: 'sai', descricao: 'Mercado' });
  });

  test('descrição com caractere de controle dá VALIDACAO', async () => {
    const { mudar, ler } = await prepararComRelogio(AGORA);
    const categoria = await categoriaDeGasto(ler);
    for (const descricao of ['Mer\u0000cado', 'Mer\ncado', 'Mer\u007Fcado']) {
      const resposta = await mudar('POST', '/api/v1/lancamentos', { ...gasto(categoria), descricao });
      expect(resposta.status).toBe(400);
      expect((await erroDe(resposta)).campos).toEqual({
        descricao: 'tire os caracteres invisíveis, como a quebra de linha',
      });
    }
  });

  test('Chave-Comando comprida demais dá VALIDACAO; até 128 caracteres passa', async () => {
    const { app, cookie, ler } = await prepararComRelogio(AGORA);
    const corpo = gasto(await categoriaDeGasto(ler));

    const longa = await pedir(app, 'POST', '/api/v1/lancamentos', { cookie, corpo, chave: 'k'.repeat(129) });
    expect(longa.status).toBe(400);
    expect((await erroDe(longa)).campos).toEqual({ 'Chave-Comando': 'use no máximo 128 caracteres' });

    const noLimite = await pedir(app, 'POST', '/api/v1/lancamentos', {
      cookie,
      corpo,
      chave: 'k'.repeat(128),
    });
    expect(noLimite.status).toBe(201);
  });

  test('RN28 a mesma chave noutro lançamento do caminho dá CONFLITO', async () => {
    const { app, cookie, mudar, ler } = await prepararComRelogio(AGORA);
    const categoria = await categoriaDeGasto(ler);
    const um = await criar(mudar, '/api/v1/lancamentos', gasto(categoria));
    const dois = await criar(mudar, '/api/v1/lancamentos', gasto(categoria));
    const corpo = { descricao: 'Feira' };

    const primeira = await pedir(app, 'PATCH', `/api/v1/lancamentos/${um.id}`, {
      cookie,
      corpo,
      chave: 'k1',
    });
    expect(primeira.status).toBe(200);
    const outra = await pedir(app, 'PATCH', `/api/v1/lancamentos/${dois.id}`, { cookie, corpo, chave: 'k1' });
    expect(outra.status).toBe(409);
    expect(await json<Item>(await ler(`/api/v1/lancamentos/${dois.id}`))).toMatchObject({
      descricao: 'Mercado',
    });
  });
});
