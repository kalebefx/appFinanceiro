// Editar ou excluir um cadastro que já foi pago ou recebido (RN03, RN06, RN09, RN11): o que aconteceu não muda, e a
// conta não dobra nem perde dinheiro.
import type { DetalheMes } from '@appfinanceiro/core';
import { describe, expect, test } from 'vitest';
import { erroDe, json, prepararComRelogio } from './ajuda';

// 18/12/2026 ao meio-dia em São Paulo.
const AGORA = new Date('2026-12-18T15:00:00.000Z');

type Item = Record<string, unknown> & { id: number };
type P = Awaited<ReturnType<typeof prepararComRelogio>>;

async function criar(p: P, recurso: string, corpo: object): Promise<Item> {
  const r = await p.mudar('POST', `/api/v1/${recurso}`, corpo);
  expect(r.status, await r.clone().text()).toBe(201);
  return (await json<{ item: Item }>(r)).item;
}
const editar = (p: P, recurso: string, id: number, corpo: object) =>
  p.mudar('PATCH', `/api/v1/${recurso}/${id}`, corpo);
async function certo(r: Response | Promise<Response>): Promise<{ operacao_id: number; item: Item | null }> {
  const resposta = await r;
  expect(resposta.status, await resposta.clone().text()).toBeLessThan(300);
  return json(resposta);
}
const mes = async (p: P, m: string) => json<DetalheMes>(await p.ler(`/api/v1/meses/${m}`));
const desfazer = (p: P, id: number) => certo(p.mudar('POST', `/api/v1/operacoes/${id}/desfazer`));
const parcelas = async (p: P) =>
  Promise.all(
    ['2026-12', '2027-01', '2027-02', '2027-03'].map(async (m) => (await mes(p, m)).parcelas_centavos),
  );

async function gasto(p: P, valor_centavos: number): Promise<Item> {
  return criar(p, 'lancamentos', {
    sentido: 'sai',
    descricao: 'Enel',
    valor_centavos,
    data: '2026-12-15',
    forma_pagamento: 'pix',
  });
}

const FRASE_DA_DIVIDA =
  'Já tem parcela paga. Para mudar isso, exclua esta dívida e cadastre só o que falta: o que foi pago continua anotado.';
const FRASE_DA_COMPRA =
  'Já tem parcela paga. Para mudar isso, exclua esta compra e cadastre só o que falta: o que foi pago continua anotado.';

/** A 1ª de 3 parcelas de R$ 100 paga em dezembro. */
const PAGOS: [string, string, (p: P) => Promise<Item>][] = [
  [
    'dividas',
    FRASE_DA_DIVIDA,
    async (p) => {
      const d = await criar(p, 'dividas', {
        pessoa: 'Tia Rosa',
        descricao: 'Geladeira',
        numero_parcelas: 3,
        total_centavos: 30000,
        primeiro_mes: '2026-12',
      });
      await certo(p.mudar('POST', '/api/v1/baixas', { tipo: 'divida', id: d.id, forma_pagamento: 'pix' }));
      return d;
    },
  ],
  [
    'compras-parceladas',
    FRASE_DA_COMPRA,
    async (p) => {
      const c = await criar(p, 'compras-parceladas', {
        descricao: 'Sofá',
        numero_parcelas: 3,
        total_centavos: 30000,
        primeiro_mes: '2026-12',
      });
      // Hoje, quem liga o pagamento na parcela de uma compra é a busca no banco.
      p.db.$client
        .prepare(
          "UPDATE lancamento SET compra_parcelada_id = ?, numero_parcela = 1, ligacao_definida_por = 'regra' WHERE id = ?",
        )
        .run(c.id, (await gasto(p, 10000)).id);
      return c;
    },
  ],
];

describe.each(PAGOS)('RN09, RN11 %s com parcela paga', (recurso, frase, comPaga) => {
  test.each<[string, object, string]>([
    ['o total', { total_centavos: 60000 }, 'total_centavos'],
    ['a parcela', { valor_parcela_centavos: 20000 }, 'valor_parcela_centavos'],
    ['o número, com o mesmo total', { numero_parcelas: 6, total_centavos: 30000 }, 'numero_parcelas'],
    ['o número e o total', { numero_parcelas: 2, total_centavos: 60000 }, 'total_centavos'],
    ['o mês da 1ª', { primeiro_mes: '2027-01' }, 'primeiro_mes'],
  ])('mudar %s dá VALIDACAO no campo, e nada muda', async (_oQue, corpo, campo) => {
    const p = await prepararComRelogio(AGORA);
    const item = await comPaga(p);
    const antes = await parcelas(p);
    expect(antes).toEqual([10000, 10000, 10000, 0]);
    const r = await editar(p, recurso, item.id, { descricao: 'Outro nome', ...corpo });
    expect(r.status).toBe(400);
    expect(await erroDe(r)).toEqual({ codigo: 'VALIDACAO', mensagem: frase, campos: { [campo]: frase } });
    expect(await parcelas(p)).toEqual(antes);
  });

  test('os mesmos valores de agora não são mudança, e o nome continua editável', async () => {
    const p = await prepararComRelogio(AGORA);
    const item = await comPaga(p);
    const antes = await parcelas(p);
    for (const iguais of [
      { numero_parcelas: 3, total_centavos: 30000, primeiro_mes: '2026-12' },
      { numero_parcelas: 3 },
      { valor_parcela_centavos: 10000 },
      {},
    ]) {
      const { item: novo } = await certo(editar(p, recurso, item.id, { descricao: 'Outro nome', ...iguais }));
      expect(novo).toMatchObject({
        descricao: 'Outro nome',
        numero_parcelas: 3,
        valor_parcela_centavos: 10000,
        primeiro_mes: '2026-12',
      });
    }
    expect(await parcelas(p)).toEqual(antes);
  });

  test('uma parcela a mais, com o mesmo valor, não mexe no que foi pago', async () => {
    const p = await prepararComRelogio(AGORA);
    const item = await comPaga(p);
    await certo(editar(p, recurso, item.id, { numero_parcelas: 4, valor_parcela_centavos: 10000 }));
    expect(await parcelas(p)).toEqual([10000, 10000, 10000, 10000]);
  });

  test('o caminho da frase funciona: excluir guarda o pago, e o que falta é cadastrado de novo', async () => {
    const p = await prepararComRelogio(AGORA);
    const item = await comPaga(p);
    await certo(p.mudar('DELETE', `/api/v1/${recurso}/${item.id}`));
    expect(await parcelas(p)).toEqual([10000, 0, 0, 0]);
    await criar(p, recurso, {
      ...(recurso === 'dividas' ? { pessoa: 'Tia Rosa' } : {}),
      descricao: 'O que falta',
      numero_parcelas: 2,
      total_centavos: 50000,
      primeiro_mes: '2027-01',
    });
    expect(await parcelas(p)).toEqual([10000, 25000, 25000, 0]);
  });

  test('desfeito o pagamento, dá para mudar tudo de novo', async () => {
    const p = await prepararComRelogio(AGORA);
    const item = await comPaga(p);
    const pago = p.db.$client.prepare('SELECT id FROM lancamento').pluck().get() as number;
    await certo(p.mudar('DELETE', `/api/v1/lancamentos/${pago}`));
    await certo(editar(p, recurso, item.id, { total_centavos: 60000, primeiro_mes: '2027-01' }));
    expect(await parcelas(p)).toEqual([0, 20000, 20000, 20000]);
  });
});

test('RN09 dívida de R$ 100 em 3x: mandar de volta o valor da parcela não some com o centavo da 1ª', async () => {
  const p = await prepararComRelogio(AGORA);
  const d = await criar(p, 'dividas', {
    pessoa: 'Ana',
    descricao: 'Mesa',
    numero_parcelas: 3,
    total_centavos: 10000,
    primeiro_mes: '2026-12',
  });
  const { item } = await certo(
    editar(p, 'dividas', d.id, { pessoa: 'Ana Lima', valor_parcela_centavos: 3333 }),
  );
  expect(item).toMatchObject({ pessoa: 'Ana Lima', total_centavos: 10000, primeira_parcela_centavos: 3334 });
});

test('RN08 compra no cartão com parcela paga: mudar a data só trava se muda o mês da 1ª parcela', async () => {
  const p = await prepararComRelogio(AGORA);
  const cartao = await criar(p, 'cartoes', { apelido: 'Nubank', dia_fechamento: 25, dia_vencimento: 5 });
  const compra = await criar(p, 'compras-parceladas', {
    descricao: 'Fone',
    numero_parcelas: 3,
    total_centavos: 30000,
    cartao_id: cartao.id,
    data_compra: '2026-12-10',
  });
  p.db.$client
    .prepare(
      "UPDATE lancamento SET compra_parcelada_id = ?, numero_parcela = 1, ligacao_definida_por = 'regra' WHERE id = ?",
    )
    .run(compra.id, (await gasto(p, 10000)).id);
  await certo(editar(p, 'compras-parceladas', compra.id, { data_compra: '2026-12-11' }));
  const r = await editar(p, 'compras-parceladas', compra.id, { data_compra: '2026-12-28' });
  expect(r.status).toBe(400);
  expect((await erroDe(r)).campos).toEqual({ data_compra: FRASE_DA_COMPRA });
});

// ---- Entradas e contas fixas ----

describe('RN03 entradas e contas fixas com o mês já recebido ou pago', () => {
  async function comMesPago() {
    const p = await prepararComRelogio(AGORA);
    const salario = await criar(p, 'entradas', {
      nome: 'Salário',
      tipo: 'salario',
      valor_centavos: 300000,
      certeza: 'certa',
      recorrente: 1,
      dia_inicio: 1,
      dia_fim: 5,
    });
    const bico = await criar(p, 'entradas', {
      nome: 'Bico',
      tipo: 'extra',
      valor_centavos: 50000,
      certeza: 'certa',
      recorrente: 0,
      mes: '2026-12',
    });
    const internet = await criar(p, 'contas-fixas', {
      nome: 'Internet',
      tipo: 'internet_telefone',
      valor_centavos: 12000,
      valor_varia: 0,
      dia_vencimento: 8,
    });
    for (const [tipo, id] of [
      ['entrada', salario.id],
      ['entrada', bico.id],
      ['conta_fixa', internet.id],
    ]) {
      await certo(p.mudar('POST', '/api/v1/baixas', { tipo, id }));
    }
    const conta = async (m: string) => {
      const d = await mes(p, m);
      return [d.entradas_certas_centavos, d.fixas_centavos];
    };
    expect([await conta('2026-12'), await conta('2027-01')]).toEqual([
      [350000, 12000],
      [300000, 12000],
    ]);
    return { p, salario, bico, internet, conta };
  }

  test('mudar o valor ou o dia vale dos meses que faltam em diante; o real fica', async () => {
    const { p, salario, bico, internet, conta } = await comMesPago();
    await certo(editar(p, 'entradas', salario.id, { valor_centavos: 350000, dia_inicio: 6, dia_fim: 10 }));
    await certo(editar(p, 'entradas', bico.id, { valor_centavos: 90000 }));
    await certo(editar(p, 'contas-fixas', internet.id, { valor_centavos: 15000, dia_vencimento: 20 }));
    expect([await conta('2026-12'), await conta('2027-01')]).toEqual([
      [350000, 12000],
      [350000, 15000],
    ]);
  });

  test('excluir guarda o que já caiu e o que já foi pago, e tira a previsão; o Desfazer volta', async () => {
    const { p, salario, bico, internet, conta } = await comMesPago();
    const operacoes: number[] = [];
    for (const [recurso, id] of [
      ['entradas', salario.id],
      ['entradas', bico.id],
      ['contas-fixas', internet.id],
    ] as const) {
      operacoes.push((await certo(p.mudar('DELETE', `/api/v1/${recurso}/${id}`))).operacao_id);
    }
    expect([await conta('2026-12'), await conta('2027-01')]).toEqual([
      [350000, 12000],
      [0, 0],
    ]);
    // O "Linha a linha" continua fechando com o total: o que foi pago tem linha, com o nome.
    const linhas = async (m: string) =>
      (await mes(p, m)).linhas
        .filter((l) => l.tipo !== 'dia_a_dia')
        .map((l) => [l.descricao, l.real_centavos, l.ligado_a]);
    expect(await linhas('2026-12')).toEqual([
      ['Salário', 300000, null],
      ['Bico', 50000, null],
      ['Internet', 12000, null],
    ]);
    expect(await linhas('2027-01')).toEqual([]);
    for (const id of operacoes) await desfazer(p, id);
    expect(await conta('2027-01')).toEqual([300000, 12000]);
  });

  test('a entrada de um mês só que já caiu não muda de mês: contaria duas vezes', async () => {
    const { p, salario, bico, conta } = await comMesPago();
    const frase =
      'Esse dinheiro já caiu. Se vem outro, cadastre uma entrada nova: o que caiu continua anotado.';
    const r = await editar(p, 'entradas', bico.id, { nome: 'Bico', mes: '2027-01' });
    expect(r.status).toBe(400);
    expect(await erroDe(r)).toEqual({ codigo: 'VALIDACAO', mensagem: frase, campos: { mes: frase } });
    await certo(editar(p, 'entradas', bico.id, { nome: 'Bico de Natal', mes: '2026-12' }));
    expect(await conta('2027-01')).toEqual([300000, 12000]);
    // Passar a se repetir não dobra nada: dezembro tem o real, e a previsão começa em janeiro.
    await certo(editar(p, 'entradas', bico.id, { recorrente: 1, mes: null, dia_inicio: 10, dia_fim: 12 }));
    expect([await conta('2026-12'), await conta('2027-01')]).toEqual([
      [350000, 12000],
      [350000, 12000],
    ]);
    // O salário que deixa de se repetir fica só no mês dito, que já tem o real.
    await certo(
      editar(p, 'entradas', salario.id, { recorrente: 0, mes: '2026-12', dia_inicio: null, dia_fim: null }),
    );
    expect(await conta('2026-12')).toEqual([350000, 12000]);
  });

  test('"não vai vir" no mês que já caiu não some com o dinheiro', async () => {
    const { p, salario, conta } = await comMesPago();
    const excecao = await p.mudar('POST', `/api/v1/entradas/${salario.id}/excecoes`, {
      mes: '2026-12',
      tipo: 'nao_vai_vir',
    });
    expect(excecao.status).toBeLessThan(300);
    expect(await conta('2026-12')).toEqual([350000, 12000]);
  });
});

describe('excluir o que uma pergunta ou uma regra ainda usa', () => {
  test.each([
    ['aberta', null],
    ['respondida', 'Não'],
  ])('a conta fixa com pergunta %s sai, e o Desfazer devolve as duas', async (_como, resposta) => {
    const p = await prepararComRelogio(AGORA);
    const luz = await criar(p, 'contas-fixas', {
      nome: 'Luz',
      tipo: 'moradia',
      valor_centavos: 13000,
      valor_varia: 1,
      dia_vencimento: 15,
    });
    const pago = await gasto(p, 13100);
    p.db.$client
      .prepare(
        `INSERT INTO pergunta (criado_em, tipo, texto, opcoes_json, chave, lancamento_id, conta_fixa_id, mes,
                               criada_por, resposta, respondida_em)
         VALUES ('x', 'ligacao', 'R$ 131: é Luz?', '["Sim","Não"]', 'ligacao:1', ?, ?, '2026-12', 'busca', ?, ?)`,
      )
      .run(pago.id, luz.id, resposta, resposta && 'x');
    const perguntas = () => p.db.$client.prepare('SELECT * FROM pergunta').all();
    const antes = perguntas();

    const { operacao_id } = await certo(p.mudar('DELETE', `/api/v1/contas-fixas/${luz.id}`));
    expect(await json<Item[]>(await p.ler('/api/v1/contas-fixas'))).toEqual([]);
    // A aberta perguntaria por uma conta que não existe mais; a respondida é história, e fica.
    expect(perguntas()).toEqual(resposta === null ? [] : antes);
    // O gasto continua na conta, uma vez só, agora no dia a dia.
    expect((await mes(p, '2026-12')).dia_a_dia_centavos).toBe(13100);

    await desfazer(p, operacao_id);
    expect(perguntas()).toEqual(antes);
    expect(await json<Item[]>(await p.ler('/api/v1/contas-fixas'))).toHaveLength(1);
  });

  test('a entrada com pergunta aberta também sai', async () => {
    const p = await prepararComRelogio(AGORA);
    const e = await criar(p, 'entradas', {
      nome: 'Bico',
      tipo: 'extra',
      valor_centavos: 50000,
      certeza: 'certa',
      recorrente: 0,
      mes: '2026-12',
    });
    p.db.$client
      .prepare(
        `INSERT INTO pergunta (criado_em, tipo, texto, opcoes_json, chave, entrada_id, mes, criada_por)
         VALUES ('x', 'entrada_atrasada', 'O Bico veio?', '["Sim","Não"]', 'atrasada:1', ?, '2026-12', 'busca')`,
      )
      .run(e.id);
    await certo(p.mudar('DELETE', `/api/v1/entradas/${e.id}`));
    expect((await mes(p, '2026-12')).entradas_certas_centavos).toBe(0);
  });

  test('a categoria usada por uma regra aprendida ou por uma compra parcelada só é marcada', async () => {
    const p = await prepararComRelogio(AGORA);
    const pets = await criar(p, 'categorias', { nome: 'Pets', tipo: 'gasto' });
    p.db.$client
      .prepare(
        "INSERT INTO regra_aprendida (criado_em, tipo_chave, chave, categoria_id) VALUES ('x', 'descricao', 'PET', ?)",
      )
      .run(pets.id);
    const obra = await criar(p, 'categorias', { nome: 'Obra', tipo: 'gasto' });
    await criar(p, 'compras-parceladas', {
      descricao: 'Piso',
      numero_parcelas: 3,
      total_centavos: 30000,
      primeiro_mes: '2026-12',
      categoria_id: obra.id,
    });
    for (const c of [pets, obra]) {
      const { item } = await certo(p.mudar('DELETE', `/api/v1/categorias/${c.id}`));
      expect(item?.['excluido_em']).toEqual(expect.any(String));
    }
  });
});
