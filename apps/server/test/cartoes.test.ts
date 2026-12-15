// Cartões, compras parceladas e o gasto no cartão (S02, Tarefa 4: RF14, RF16, RN08, RN09).
import type { DetalheMes, ResumoMes } from '@appfinanceiro/core';
import { describe, expect, test } from 'vitest';
import { carregarDadosSobra } from '../src/sobra/carregar';
import { erroDe, json, prepararComRelogio } from './ajuda';

// 14/12/2026 ao meio-dia em São Paulo: o "mês de hoje" é 2026-12.
const AGORA = new Date('2026-12-14T15:00:00.000Z');

type Item = Record<string, unknown> & { id: number };
type Preparado = Awaited<ReturnType<typeof prepararComRelogio>>;

// Fecha dia 25 e vence dia 5 (o exemplo da RN08).
const NUBANK = { apelido: 'Nubank', dia_fechamento: 25, dia_vencimento: 5 };
// Fecha dia 10 e vence dia 20: a fatura é paga no mesmo mês do fechamento.
const INTER = { apelido: 'Inter', dia_fechamento: 10, dia_vencimento: 20 };

async function criar(
  p: Preparado,
  caminho: string,
  corpo: unknown,
): Promise<{ operacao_id: number; item: Item }> {
  const resposta = await p.mudar('POST', caminho, corpo);
  expect(resposta.status, JSON.stringify(await resposta.clone().json())).toBe(201);
  return json(resposta);
}

async function cartao(p: Preparado, corpo: object = NUBANK): Promise<Item> {
  return (await criar(p, '/api/v1/cartoes', corpo)).item;
}

async function categoriaDeGasto(p: Preparado): Promise<number> {
  const categorias = await json<Item[]>(await p.ler('/api/v1/categorias'));
  const gasto = categorias.find((c) => c['tipo'] === 'gasto');
  if (!gasto) throw new Error('Sem categoria de gasto.');
  return gasto.id;
}

async function gastoNoCartao(p: Preparado, cartaoId: number, data = '2027-01-25'): Promise<Item> {
  return (
    await criar(p, '/api/v1/lancamentos', {
      sentido: 'sai',
      valor_centavos: 5000,
      data,
      descricao: 'Mercado',
      categoria_id: await categoriaDeGasto(p),
      forma_pagamento: 'cartao',
      cartao_id: cartaoId,
    })
  ).item;
}

async function meses(p: Preparado, de: string, ate: string): Promise<ResumoMes[]> {
  return json(await p.ler(`/api/v1/meses?de=${de}&ate=${ate}`));
}

async function desfazer(p: Preparado, operacaoId: number): Promise<Response> {
  return p.mudar('POST', `/api/v1/operacoes/${operacaoId}/desfazer`);
}

describe('cartões (RF16)', () => {
  test('RF16 cadastra cartão sem número, com fechamento e vencimento', async () => {
    const p = await prepararComRelogio(AGORA);
    const item = await cartao(p, { ...NUBANK, limite_centavos: 300000 });
    expect(item).toMatchObject({
      ...NUBANK,
      limite_centavos: 300000,
      conta_banco_id: null,
      excluido_em: null,
    });
    expect(Object.keys(item).some((k) => k.includes('numero'))).toBe(false);

    const lista = await json<Item[]>(await p.ler('/api/v1/cartoes'));
    expect(lista.map((c) => c['apelido'])).toEqual(['Nubank']);
  });

  test('RF16 campo numero no corpo dá VALIDACAO e nada é gravado', async () => {
    const p = await prepararComRelogio(AGORA);
    for (const campo of ['numero', 'numero_cartao', 'cartao_numero', 'card_number']) {
      const resposta = await p.mudar('POST', '/api/v1/cartoes', { ...NUBANK, [campo]: '5555666677778888' });
      expect(resposta.status, campo).toBe(400);
      const erro = await erroDe(resposta);
      expect(erro.codigo).toBe('VALIDACAO');
      expect(erro.campos?.[campo]).toBe('o número do cartão nunca é guardado: use só o apelido');
    }
    expect(p.db.$client.prepare('SELECT count(*) AS n FROM cartao').get()).toEqual({ n: 0 });
    expect(p.db.$client.prepare('SELECT count(*) AS n FROM operacao').get()).toEqual({ n: 0 });

    const item = await cartao(p);
    const editar = await p.mudar('PATCH', `/api/v1/cartoes/${item.id}`, { numero: '5555666677778888' });
    expect(editar.status).toBe(400);
    const lancar = await p.mudar('POST', '/api/v1/lancamentos', {
      sentido: 'sai',
      valor_centavos: 5000,
      data: '2027-01-10',
      descricao: 'Mercado',
      forma_pagamento: 'cartao',
      cartao_id: item.id,
      numero_cartao: '5555666677778888',
    });
    expect(lancar.status).toBe(400);
    expect((await erroDe(lancar)).campos?.['numero_cartao']).toBeDefined();
  });

  test('RF16 dia de fechamento fora de 1 a 31 dá VALIDACAO no campo', async () => {
    const p = await prepararComRelogio(AGORA);
    const resposta = await p.mudar('POST', '/api/v1/cartoes', { ...NUBANK, dia_fechamento: 32 });
    expect(resposta.status).toBe(400);
    expect((await erroDe(resposta)).campos?.['dia_fechamento']).toBe('informe um dia de 1 a 31');
  });

  test('conta_banco_id que não existe dá VALIDACAO no campo', async () => {
    const p = await prepararComRelogio(AGORA);
    const resposta = await p.mudar('POST', '/api/v1/cartoes', { ...NUBANK, conta_banco_id: 99 });
    expect(resposta.status).toBe(400);
    expect((await erroDe(resposta)).campos?.['conta_banco_id']).toBe('essa conta do banco não existe');
  });

  test('excluir cartão sem nada ligado apaga; com gasto ligado só marca excluido_em', async () => {
    const p = await prepararComRelogio(AGORA);
    const sozinho = await cartao(p, INTER);
    const apagar = await p.mudar('DELETE', `/api/v1/cartoes/${sozinho.id}`);
    expect(apagar.status).toBe(200);
    expect((await json<{ item: Item | null }>(apagar)).item).toBeNull();

    const usado = await cartao(p);
    await gastoNoCartao(p, usado.id);
    const excluir = await p.mudar('DELETE', `/api/v1/cartoes/${usado.id}`);
    expect(excluir.status).toBe(200);
    expect((await json<{ item: Item }>(excluir)).item['excluido_em']).toBe(AGORA.toISOString());
    expect(await json<Item[]>(await p.ler('/api/v1/cartoes'))).toEqual([]);
    expect((await p.ler(`/api/v1/cartoes/${usado.id}`)).status).toBe(404);
    // O gasto continua contando no mês da fatura.
    expect((await meses(p, '2027-03', '2027-03'))[0]?.dia_a_dia_centavos).toBeGreaterThan(0);
    // Gasto novo num cartão excluído não entra.
    const novo = await p.mudar('POST', '/api/v1/lancamentos', {
      sentido: 'sai',
      valor_centavos: 1000,
      data: '2027-01-10',
      descricao: 'Pão',
      forma_pagamento: 'cartao',
      cartao_id: usado.id,
    });
    expect(novo.status).toBe(400);
    expect((await erroDe(novo)).campos?.['cartao_id']).toBe('esse cartão não existe');
  });

  test('excluir cartão com compra parcelada ligada só marca excluido_em', async () => {
    const p = await prepararComRelogio(AGORA);
    const item = await cartao(p);
    await criar(p, '/api/v1/compras-parceladas', {
      descricao: 'Fone',
      numero_parcelas: 3,
      total_centavos: 10000,
      cartao_id: item.id,
      data_compra: '2027-01-10',
    });
    const excluir = await p.mudar('DELETE', `/api/v1/cartoes/${item.id}`);
    expect((await json<{ item: Item | null }>(excluir)).item?.['excluido_em']).toBe(AGORA.toISOString());
  });

  test('desfazer o cadastro de um cartão que já tem gasto dá CONFLITO explicando', async () => {
    const p = await prepararComRelogio(AGORA);
    const { operacao_id, item } = await criar(p, '/api/v1/cartoes', NUBANK);
    await gastoNoCartao(p, item.id);
    const resposta = await desfazer(p, operacao_id);
    expect(resposta.status).toBe(409);
    expect(await erroDe(resposta)).toMatchObject({
      codigo: 'CONFLITO',
      mensagem: 'Isso já está em uso. Desfaça antes o que usa este item.',
    });
  });

  test('RN08 mudar o fechamento do cartão leva os gastos para o mês da fatura nova', async () => {
    const p = await prepararComRelogio(AGORA);
    const item = await cartao(p);
    const gasto = await gastoNoCartao(p, item.id, '2027-01-20');
    expect(gasto['mes_caixa']).toBe('2027-02');

    const editar = await p.mudar('PATCH', `/api/v1/cartoes/${item.id}`, { dia_fechamento: 15 });
    expect(editar.status).toBe(200);
    const depois = await json<Item>(await p.ler(`/api/v1/lancamentos/${gasto.id}`));
    expect(depois['mes_caixa']).toBe('2027-03');

    // O Desfazer volta o cartão e o gasto juntos.
    const { operacao_id } = await json<{ operacao_id: number }>(editar);
    expect((await desfazer(p, operacao_id)).status).toBe(200);
    expect((await json<Item>(await p.ler(`/api/v1/lancamentos/${gasto.id}`)))['mes_caixa']).toBe('2027-02');
  });
});

describe('gasto no cartão (RN08)', () => {
  test('RN08 gasto no cartão em 25/01 cai em março no GET /meses', async () => {
    const p = await prepararComRelogio(AGORA);
    const item = await cartao(p);
    const gasto = await gastoNoCartao(p, item.id, '2027-01-25');
    expect(gasto).toMatchObject({ forma_pagamento: 'cartao', cartao_id: item.id, mes_caixa: '2027-03' });

    const [janeiro, fevereiro, marco] = await meses(p, '2027-01', '2027-03');
    expect(marco?.dia_a_dia_centavos).toBeGreaterThan(fevereiro?.dia_a_dia_centavos ?? 0);
    expect(janeiro?.dia_a_dia_centavos).toBe(fevereiro?.dia_a_dia_centavos);
    const linha = (await json<DetalheMes>(await p.ler('/api/v1/meses/2027-03'))).linhas.find(
      (l) => l.tipo === 'dia_a_dia',
    );
    expect(linha?.real_centavos).toBe(5000);
  });

  test('RN08 gasto no cartão em 24/01 cai em fevereiro', async () => {
    const p = await prepararComRelogio(AGORA);
    const item = await cartao(p);
    expect((await gastoNoCartao(p, item.id, '2027-01-24'))['mes_caixa']).toBe('2027-02');
  });

  test('cartão que não existe, ou cartão numa entrada, dá VALIDACAO', async () => {
    const p = await prepararComRelogio(AGORA);
    const semCartao = await p.mudar('POST', '/api/v1/lancamentos', {
      sentido: 'sai',
      valor_centavos: 1000,
      data: '2027-01-10',
      descricao: 'Pão',
      forma_pagamento: 'cartao',
      cartao_id: 99,
    });
    expect((await erroDe(semCartao)).campos?.['cartao_id']).toBe('esse cartão não existe');

    const item = await cartao(p);
    const pix = await p.mudar('POST', '/api/v1/lancamentos', {
      sentido: 'sai',
      valor_centavos: 1000,
      data: '2027-01-10',
      descricao: 'Pão',
      forma_pagamento: 'pix',
      cartao_id: item.id,
    });
    expect((await erroDe(pix)).campos?.['cartao_id']).toBe('cartão só com forma_pagamento = cartao');

    const entrada = await p.mudar('POST', '/api/v1/lancamentos', {
      sentido: 'entra',
      valor_centavos: 1000,
      data: '2027-01-10',
      descricao: 'Estorno',
      forma_pagamento: 'cartao',
      cartao_id: item.id,
    });
    expect((await erroDe(entrada)).campos?.['forma_pagamento']).toBe('cartão só vale para gasto');
  });

  test('mudar o cartão de um gasto muda o mês dele', async () => {
    const p = await prepararComRelogio(AGORA);
    const nubank = await cartao(p);
    const inter = await cartao(p, INTER);
    const gasto = await gastoNoCartao(p, nubank.id, '2027-01-25');

    const trocar = async (corpo: object) => {
      const resposta = await p.mudar('PATCH', `/api/v1/lancamentos/${gasto.id}`, corpo);
      expect(resposta.status, JSON.stringify(await resposta.clone().json())).toBe(200);
      return (await json<{ item: Item }>(resposta)).item;
    };
    // Inter fecha dia 10: a compra de 25/01 vai na fatura que fecha em fevereiro e vence em 20/02.
    expect((await trocar({ cartao_id: inter.id }))['mes_caixa']).toBe('2027-02');
    // Mudar a data também recalcula: 05/01 é antes do fechamento do Inter, fatura de janeiro.
    expect((await trocar({ data: '2027-01-05' }))['mes_caixa']).toBe('2027-01');
    // Sair do cartão: o cartão sai junto e o mês volta a ser o da data.
    const pix = await trocar({ forma_pagamento: 'pix' });
    expect(pix).toMatchObject({ forma_pagamento: 'pix', cartao_id: null, mes_caixa: '2027-01' });
    // Voltar para o cartão sem dizer qual dá VALIDACAO.
    const sem = await p.mudar('PATCH', `/api/v1/lancamentos/${gasto.id}`, { forma_pagamento: 'cartao' });
    expect((await erroDe(sem)).campos?.['cartao_id']).toBe('escolha o cartão');
    expect((await trocar({ forma_pagamento: 'cartao', cartao_id: nubank.id }))['mes_caixa']).toBe('2027-02');
  });

  test('baixa de conta fixa paga no cartão pede o cartão e fica no mês da conta (RN06)', async () => {
    const p = await prepararComRelogio(AGORA);
    const item = await cartao(p);
    const { item: luz } = await criar(p, '/api/v1/contas-fixas', {
      nome: 'Luz',
      tipo: 'moradia',
      valor_centavos: 13000,
      valor_varia: 1,
      dia_vencimento: 10,
    });
    const semCartao = await p.mudar('POST', '/api/v1/baixas', {
      tipo: 'conta_fixa',
      id: luz.id,
      data: '2026-12-10',
      forma_pagamento: 'cartao',
    });
    expect((await erroDe(semCartao)).campos?.['cartao_id']).toBe('escolha o cartão');

    const baixa = await p.mudar('POST', '/api/v1/baixas', {
      tipo: 'conta_fixa',
      id: luz.id,
      data: '2026-12-10',
      forma_pagamento: 'cartao',
      cartao_id: item.id,
    });
    expect(baixa.status).toBe(201);
    expect((await json<{ item: Item }>(baixa)).item).toMatchObject({
      forma_pagamento: 'cartao',
      cartao_id: item.id,
      mes_caixa: '2026-12',
    });
  });
});

describe('compras parceladas (RF14, RN09)', () => {
  test('RF14 fone de R$ 100 em 3x no cartão: parcelas de fevereiro a abril, e o resumo dos meses mostra', async () => {
    const p = await prepararComRelogio(AGORA);
    const item = await cartao(p);
    const { item: fone } = await criar(p, '/api/v1/compras-parceladas', {
      descricao: 'Fone',
      numero_parcelas: 3,
      total_centavos: 10000,
      cartao_id: item.id,
      data_compra: '2027-01-10',
    });
    expect(fone).toMatchObject({
      descricao: 'Fone',
      cartao_id: item.id,
      numero_parcelas: 3,
      primeira_parcela_centavos: 3334,
      valor_parcela_centavos: 3333,
      primeiro_mes: '2027-02',
      parcelas: [
        { numero: 1, mes: '2027-02', valor_centavos: 3334 },
        { numero: 2, mes: '2027-03', valor_centavos: 3333 },
        { numero: 3, mes: '2027-04', valor_centavos: 3333 },
      ],
    });

    expect((await meses(p, '2027-01', '2027-05')).map((m) => m.parcelas_centavos)).toEqual([
      0, 3334, 3333, 3333, 0,
    ]);
    const fevereiro = await json<DetalheMes>(await p.ler('/api/v1/meses/2027-02'));
    expect(fevereiro.linhas).toContainEqual(
      expect.objectContaining({ tipo: 'parcela', descricao: 'Fone (1/3)', previsto_centavos: 3334 }),
    );
    // O GET do item e a lista também trazem as parcelas.
    expect((await json<Item>(await p.ler(`/api/v1/compras-parceladas/${fone.id}`)))['parcelas']).toHaveLength(
      3,
    );
  });

  test('RF14 carnê sem cartão usa o primeiro_mes informado', async () => {
    const p = await prepararComRelogio(AGORA);
    const { item } = await criar(p, '/api/v1/compras-parceladas', {
      descricao: 'Geladeira',
      numero_parcelas: 10,
      valor_parcela_centavos: 20000,
      primeiro_mes: '2027-01',
    });
    expect(item).toMatchObject({
      cartao_id: null,
      primeiro_mes: '2027-01',
      primeira_parcela_centavos: 20000,
      valor_parcela_centavos: 20000,
    });
    const resumo = await meses(p, '2027-01', '2027-11');
    expect(resumo.map((m) => m.parcelas_centavos)).toEqual([...Array<number>(10).fill(20000), 0]);
  });

  test('RF14 corpo que não fecha dá VALIDACAO no campo certo', async () => {
    const p = await prepararComRelogio(AGORA);
    const item = await cartao(p);
    const base = { descricao: 'Fone', numero_parcelas: 3, total_centavos: 10000 };
    const casos: [object, string, string][] = [
      [
        { ...base, cartao_id: item.id },
        'data_compra',
        'informe a data da compra: o mês sai da fatura do cartão',
      ],
      [
        { ...base, cartao_id: item.id, data_compra: '2027-01-10', primeiro_mes: '2027-02' },
        'primeiro_mes',
        'com cartão, o mês sai da data da compra',
      ],
      [base, 'primeiro_mes', 'informe o mês da 1ª parcela'],
      [
        { ...base, primeiro_mes: '2027-01', data_compra: '2027-01-10' },
        'data_compra',
        'sem cartão, vale o primeiro_mes',
      ],
      [
        { descricao: 'Fone', numero_parcelas: 3, primeiro_mes: '2027-01' },
        'total_centavos',
        'informe o total ou o valor da parcela',
      ],
      [
        { ...base, valor_parcela_centavos: 3333, primeiro_mes: '2027-01' },
        'valor_parcela_centavos',
        'mande o total ou o valor da parcela, não os dois',
      ],
      [{ ...base, numero_parcelas: 1, primeiro_mes: '2027-01' }, 'numero_parcelas', 'use de 2 a 72 parcelas'],
      [
        { ...base, numero_parcelas: 73, primeiro_mes: '2027-01' },
        'numero_parcelas',
        'use de 2 a 72 parcelas',
      ],
      [
        { ...base, total_centavos: 2, primeiro_mes: '2027-01' },
        'total_centavos',
        'o total precisa dar ao menos 1 centavo por parcela',
      ],
      [
        { ...base, primeiro_mes: '2040-01' },
        'primeiro_mes',
        'use uma data até 10 anos antes ou depois de hoje',
      ],
      [{ ...base, cartao_id: 99, data_compra: '2027-01-10' }, 'cartao_id', 'esse cartão não existe'],
      [
        { ...base, primeiro_mes: '2027-01', numero_cartao: '5555' },
        'numero_cartao',
        'o número do cartão nunca é guardado: use só o apelido',
      ],
    ];
    for (const [corpo, campo, mensagem] of casos) {
      const resposta = await p.mudar('POST', '/api/v1/compras-parceladas', corpo);
      expect(resposta.status, JSON.stringify(corpo)).toBe(400);
      expect((await erroDe(resposta)).campos?.[campo], JSON.stringify(corpo)).toBe(mensagem);
    }
    expect(p.db.$client.prepare('SELECT count(*) AS n FROM compra_parcelada').get()).toEqual({ n: 0 });
  });

  test('editar a compra recalcula as parcelas; mudar o número sem o valor dá VALIDACAO', async () => {
    const p = await prepararComRelogio(AGORA);
    const nubank = await cartao(p);
    const inter = await cartao(p, INTER);
    const { item } = await criar(p, '/api/v1/compras-parceladas', {
      descricao: 'Fone',
      numero_parcelas: 3,
      total_centavos: 10000,
      cartao_id: nubank.id,
      data_compra: '2027-01-10',
    });
    const editar = async (corpo: object) => p.mudar('PATCH', `/api/v1/compras-parceladas/${item.id}`, corpo);

    const novo = await editar({ numero_parcelas: 4, total_centavos: 10002 });
    expect(novo.status).toBe(200);
    expect((await json<{ item: Item }>(novo)).item).toMatchObject({
      numero_parcelas: 4,
      primeira_parcela_centavos: 2502,
      valor_parcela_centavos: 2500,
      primeiro_mes: '2027-02',
    });

    expect((await erroDe(await editar({ numero_parcelas: 5 }))).campos?.['total_centavos']).toBe(
      'informe o total ou o valor da parcela',
    );
    expect((await erroDe(await editar({ cartao_id: inter.id }))).campos?.['data_compra']).toBe(
      'informe a data da compra: o mês sai da fatura do cartão',
    );
    const trocar = await editar({ cartao_id: inter.id, data_compra: '2027-01-05' });
    expect((await json<{ item: Item }>(trocar)).item['primeiro_mes']).toBe('2027-01');
    const carne = await editar({ cartao_id: null, primeiro_mes: '2027-05' });
    expect((await json<{ item: Item }>(carne)).item).toMatchObject({
      cartao_id: null,
      primeiro_mes: '2027-05',
    });
  });

  test('Desfazer a compra parcelada tira as parcelas dos meses', async () => {
    const p = await prepararComRelogio(AGORA);
    const item = await cartao(p);
    const { operacao_id } = await criar(p, '/api/v1/compras-parceladas', {
      descricao: 'Fone',
      numero_parcelas: 3,
      total_centavos: 10000,
      cartao_id: item.id,
      data_compra: '2027-01-10',
    });
    expect((await meses(p, '2027-02', '2027-02'))[0]?.parcelas_centavos).toBe(3334);

    expect((await desfazer(p, operacao_id)).status).toBe(200);
    expect((await meses(p, '2027-01', '2027-05')).map((m) => m.parcelas_centavos)).toEqual([0, 0, 0, 0, 0]);
    expect(await json<Item[]>(await p.ler('/api/v1/compras-parceladas'))).toEqual([]);
  });

  test('compra parcelada excluída sai dos meses', async () => {
    const p = await prepararComRelogio(AGORA);
    const { item } = await criar(p, '/api/v1/compras-parceladas', {
      descricao: 'Geladeira',
      numero_parcelas: 2,
      valor_parcela_centavos: 20000,
      primeiro_mes: '2027-01',
    });
    expect((await p.mudar('DELETE', `/api/v1/compras-parceladas/${item.id}`)).status).toBe(200);
    expect((await meses(p, '2027-01', '2027-02')).map((m) => m.parcelas_centavos)).toEqual([0, 0]);
  });
});

describe('carregarDadosSobra lê cartão, parcelas e o "a conferir"', () => {
  test('cartões e compras sem os excluídos, e os campos novos do lançamento', async () => {
    const p = await prepararComRelogio(AGORA);
    const item = await cartao(p);
    const excluido = await cartao(p, INTER);
    await p.mudar('DELETE', `/api/v1/cartoes/${excluido.id}`);
    const { item: fone } = await criar(p, '/api/v1/compras-parceladas', {
      descricao: 'Fone',
      numero_parcelas: 3,
      total_centavos: 10000,
      cartao_id: item.id,
      data_compra: '2027-01-10',
    });
    // A 1ª parcela paga, gravada direto como a esteira do banco fará (Tarefa 7).
    p.db.$client
      .prepare(
        `INSERT INTO lancamento (criado_em, origem, sentido, valor_centavos, data, mes_caixa, descricao,
           forma_pagamento, cartao_id, conferido, estado, compra_parcelada_id, numero_parcela, ligacao_definida_por)
         VALUES (?, 'tela', 'sai', 3334, '2027-01-10', '2027-02', 'Fone 1/3', 'cartao', ?, 1, 'interpretado', ?, 1, 'pessoa')`,
      )
      .run(AGORA.toISOString(), item.id, fone.id);

    const dados = carregarDadosSobra(p.db, '2026-12-14');
    expect(dados.cartoes).toEqual([{ id: item.id, ...NUBANK }]);
    expect(dados.compras_parceladas).toEqual([
      {
        id: fone.id,
        descricao: 'Fone',
        cartao_id: item.id,
        numero_parcelas: 3,
        valor_parcela_centavos: 3333,
        primeira_parcela_centavos: 3334,
        primeiro_mes: '2027-02',
      },
    ]);
    expect(dados.lancamentos[0]).toMatchObject({
      cartao_id: item.id,
      compra_parcelada_id: fone.id,
      numero_parcela: 1,
      fatura_cartao_id: null,
      fatura_mes: null,
      motivo_fora: null,
      ocupa: null,
    });
    const fevereiro = await json<DetalheMes>(await p.ler('/api/v1/meses/2027-02'));
    expect(fevereiro.linhas).toContainEqual(
      expect.objectContaining({
        tipo: 'parcela',
        descricao: 'Fone (1/3)',
        real_centavos: 3334,
        estado: 'real',
      }),
    );
  });

  test('RN09 a compra não fica com menos parcelas que a parcela já paga', async () => {
    const p = await prepararComRelogio(AGORA);
    const { item: carne } = await criar(p, '/api/v1/compras-parceladas', {
      descricao: 'Geladeira',
      numero_parcelas: 3,
      valor_parcela_centavos: 20000,
      primeiro_mes: '2027-01',
    });
    p.db.$client
      .prepare(
        `INSERT INTO lancamento (criado_em, origem, sentido, valor_centavos, data, mes_caixa, descricao,
           forma_pagamento, conferido, estado, compra_parcelada_id, numero_parcela, ligacao_definida_por)
         VALUES (?, 'tela', 'sai', 20000, '2027-03-05', '2027-03', 'Geladeira 3/3', 'pix', 1, 'interpretado', ?, 3, 'pessoa')`,
      )
      .run(AGORA.toISOString(), carne.id);
    const editar = (numero_parcelas: number) =>
      p.mudar('PATCH', `/api/v1/compras-parceladas/${carne.id}`, {
        numero_parcelas,
        valor_parcela_centavos: 20000,
      });
    const menos = await editar(2);
    expect(menos.status).toBe(409);
    expect((await erroDe(menos)).mensagem).toBe(
      'A parcela 3 já foi paga. Use 3 parcelas ou mais, ou desfaça o pagamento antes.',
    );
    expect((await editar(4)).status).toBe(200);
  });

  test('RN08 mudar o fechamento não mexe no mês do gasto que veio do banco', async () => {
    const p = await prepararComRelogio(AGORA);
    const item = await cartao(p);
    const gasto = await gastoNoCartao(p, item.id, '2027-01-20');
    // Faz de conta que veio do banco, com o mês que a Pluggy mandou (o bruto chega na Tarefa 6).
    p.db.$client.pragma('ignore_check_constraints = ON');
    p.db.$client
      .prepare(`UPDATE lancamento SET origem = 'banco', mes_caixa = '2027-04' WHERE id = ?`)
      .run(gasto.id);
    p.db.$client.pragma('ignore_check_constraints = OFF');

    expect((await p.mudar('PATCH', `/api/v1/cartoes/${item.id}`, { dia_fechamento: 15 })).status).toBe(200);
    expect((await json<Item>(await p.ler(`/api/v1/lancamentos/${gasto.id}`)))['mes_caixa']).toBe('2027-04');
  });

  test('RN03 pergunta de ligação sem resposta vira o "ocupa" do lançamento', async () => {
    const p = await prepararComRelogio(AGORA);
    const { item: luz } = await criar(p, '/api/v1/contas-fixas', {
      nome: 'Luz',
      tipo: 'moradia',
      valor_centavos: 13000,
      valor_varia: 1,
      dia_vencimento: 20,
    });
    const { item: cemig } = await criar(p, '/api/v1/lancamentos', {
      sentido: 'sai',
      valor_centavos: 18000,
      data: '2026-12-12',
      descricao: 'CEMIG',
      forma_pagamento: 'pix',
    });
    const inserir = p.db.$client.prepare(
      `INSERT INTO pergunta (criado_em, tipo, texto, opcoes_json, chave, lancamento_id, conta_fixa_id, mes,
         resposta, respondida_em, criada_por)
       VALUES (?, 'ligacao', 'É a luz?', '[]', ?, ?, ?, '2026-12', ?, ?, 'busca')`,
    );
    inserir.run(AGORA.toISOString(), 'ligacao:1', cemig.id, luz.id, null, null);

    const dados = carregarDadosSobra(p.db, '2026-12-14');
    expect(dados.lancamentos.find((l) => l.id === cemig.id)?.ocupa).toEqual({
      tipo: 'conta_fixa',
      id: luz.id,
    });
    // RN03: conta 180, não 310.
    const dezembro = await json<DetalheMes>(await p.ler('/api/v1/meses/2026-12'));
    expect(dezembro.fixas_centavos).toBe(18000);

    // Respondida, deixa de ocupar.
    p.db.$client.prepare(`UPDATE pergunta SET resposta = 'nao', respondida_em = ?`).run(AGORA.toISOString());
    expect(
      carregarDadosSobra(p.db, '2026-12-14').lancamentos.find((l) => l.id === cemig.id)?.ocupa,
    ).toBeNull();
  });
});
