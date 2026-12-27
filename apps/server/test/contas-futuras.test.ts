// Contas futuras no servidor (S04, card 4.3; RF15, RN12): o cadastro, a baixa, a sobra e o encontro com o banco.
import { randomUUID } from 'node:crypto';
import type { DetalheMes, ResumoMes } from '@appfinanceiro/core';
import { describe, expect, test } from 'vitest';
import { buscarNoBanco } from '../src/banco/esteira/buscar';
import { comandoLigarBanco } from '../src/comandos/banco';
import { executarComando } from '../src/comandos/executar';
import { erroDe, json, prepararComRelogio } from './ajuda';
import { contaFalsa, criarPluggyFalso, itemFalso, transacaoFalsa } from './pluggy-falso';

// 10/01/2027 ao meio-dia em São Paulo.
const AGORA = new Date('2027-01-10T15:00:00.000Z');
type Item = Record<string, unknown> & { id: number };
type Mudou = { operacao_id: number; item: Item };

async function preparar() {
  const p = await prepararComRelogio(AGORA);
  const criar = async (caminho: string, corpo: object) => {
    const r = await p.mudar('POST', `/api/v1/${caminho}`, corpo);
    expect(r.status, await r.clone().text()).toBe(201);
    return json<Mudou>(r);
  };
  return {
    ...p,
    criar,
    ipva: () =>
      criar('contas-futuras', { descricao: 'IPVA', valor_centavos: 90000, vencimento: '2027-03-15' }),
    futuras: async () =>
      (await json<ResumoMes[]>(await p.ler('/api/v1/meses?de=2027-01&ate=2027-04'))).map(
        (m) => m.futuras_centavos,
      ),
    desfazer: async (id: number) =>
      expect((await p.mudar('POST', `/api/v1/operacoes/${id}/desfazer`)).status).toBe(200),
  };
}

const naoAceita = async (resposta: Promise<Response>, status: number) => {
  const r = await resposta;
  expect(r.status).toBe(status);
  return erroDe(r);
};

describe('contas futuras (RF15, RN12)', () => {
  test('RN12 cadastrar pesa em março desde já; editar, excluir e Desfazer refazem a conta', async () => {
    const p = await preparar();
    const { item, operacao_id } = await p.ipva();
    expect(item).toMatchObject({ descricao: 'IPVA', categoria_id: null, paga: false, lancamento_id: null });
    expect(await p.futuras()).toEqual([0, 0, 90000, 0]);

    await p.mudar('PATCH', `/api/v1/contas-futuras/${item.id}`, { vencimento: '2027-02-10' });
    expect(await p.futuras()).toEqual([0, 90000, 0, 0]);
    const excluiu = await json<Mudou>(await p.mudar('DELETE', `/api/v1/contas-futuras/${item.id}`));
    expect(await p.futuras()).toEqual([0, 0, 0, 0]);
    await p.desfazer(excluiu.operacao_id);
    expect(await p.futuras()).toEqual([0, 90000, 0, 0]);
    expect(operacao_id).toBeGreaterThan(0);
  });

  test('RN12 pago adiantado em janeiro conta em janeiro e sai de março, e o Desfazer volta', async () => {
    const p = await preparar();
    const { item } = await p.ipva();
    const pagou = await p.criar('baixas', { tipo: 'conta_futura', id: item.id, valor_centavos: 87000 });
    expect(pagou.item).toMatchObject({
      descricao: 'IPVA',
      mes_caixa: '2027-01',
      data: '2027-01-10',
      valor_centavos: 87000,
      conta_futura_id: item.id,
      forma_pagamento: 'outro',
    });
    expect(await p.futuras()).toEqual([87000, 0, 0, 0]);

    const outra = await naoAceita(
      p.mudar('POST', '/api/v1/baixas', { tipo: 'conta_futura', id: item.id }),
      409,
    );
    expect(outra.mensagem).toBe('IPVA já foi paga. Desfaça o pagamento antes.');
    await p.desfazer(pagou.operacao_id);
    expect(await p.futuras()).toEqual([0, 0, 90000, 0]);
  });

  test('RN12 mudar a data do pagamento muda o mês; no cartão, vale o mês da fatura (RN08)', async () => {
    const p = await preparar();
    const { item } = await p.ipva();
    const pagou = await p.criar('baixas', { tipo: 'conta_futura', id: item.id, data: '2027-01-05' });
    await p.mudar('PATCH', `/api/v1/lancamentos/${pagou.item.id}`, { data: '2027-02-05' });
    expect(await p.futuras()).toEqual([0, 90000, 0, 0]);
    await p.mudar('DELETE', `/api/v1/lancamentos/${pagou.item.id}`);

    const cartao = await p.criar('cartoes', { apelido: 'Roxo', dia_fechamento: 3, dia_vencimento: 10 });
    const noCartao = await p.criar('baixas', {
      tipo: 'conta_futura',
      id: item.id,
      forma_pagamento: 'cartao',
      cartao_id: cartao.item.id,
    });
    // Comprado em 10/01, depois do fechamento do dia 3: cai na fatura de fevereiro.
    expect(noCartao.item['mes_caixa']).toBe('2027-02');
  });

  test('RN12 ligar um gasto que já existe tira ele do dia a dia e não conta duas vezes', async () => {
    const p = await preparar();
    const categoria = p.db.$client
      .prepare("SELECT id FROM categoria WHERE codigo = 'transporte'")
      .pluck()
      .get() as number;
    const { item } = await p.criar('contas-futuras', {
      descricao: 'IPVA',
      valor_centavos: 90000,
      vencimento: '2027-03-15',
      categoria_id: categoria,
    });
    const gasto = await p.criar('lancamentos', {
      sentido: 'sai',
      valor_centavos: 87000,
      data: '2027-01-08',
      descricao: 'Detran',
      forma_pagamento: 'pix',
    });
    const r = await p.mudar('POST', '/api/v1/baixas', {
      tipo: 'conta_futura',
      id: item.id,
      lancamento_id: gasto.item.id,
    });
    expect((await json<Mudou>(r)).item).toMatchObject({ mes_caixa: '2027-01', categoria_id: categoria });
    const janeiro = await json<DetalheMes>(await p.ler('/api/v1/meses/2027-01'));
    expect(janeiro).toMatchObject({ futuras_centavos: 87000, dia_a_dia_centavos: 0 });
  });

  test('paga e depois excluída: só sai da lista, e o pago continua na conta com o nome', async () => {
    const p = await preparar();
    const { item } = await p.ipva();
    await p.criar('baixas', { tipo: 'conta_futura', id: item.id });
    await p.mudar('DELETE', `/api/v1/contas-futuras/${item.id}`);
    expect(await json(await p.ler('/api/v1/contas-futuras'))).toEqual([]);
    const { linhas } = await json<DetalheMes>(await p.ler('/api/v1/meses/2027-01'));
    expect(linhas.find((l) => l.tipo === 'conta_futura')).toMatchObject({
      descricao: 'IPVA',
      ligado_a: null,
    });
  });

  test('o que não vale é recusado com o campo', async () => {
    const p = await preparar();
    const { item } = await p.ipva();
    const nova = { descricao: 'IPVA', valor_centavos: 1, vencimento: '2027-03-15' };
    for (const [corpo, campo] of [
      [{ ...nova, vencimento: '2027-02-30' }, 'vencimento'],
      [{ ...nova, vencimento: '2050-01-01' }, 'vencimento'],
      [{ ...nova, valor_centavos: 0 }, 'valor_centavos'],
      [{ ...nova, categoria_id: 999 }, 'categoria_id'],
    ] as const) {
      const erro = await naoAceita(p.mudar('POST', '/api/v1/contas-futuras', corpo), 400);
      expect(erro.campos).toHaveProperty(campo);
    }
    const mes = { tipo: 'conta_futura', id: item.id, mes: '2027-03' };
    expect((await naoAceita(p.mudar('POST', '/api/v1/baixas', mes), 400)).campos).toHaveProperty('mes');
  });

  test('excluir a categoria usada por uma conta futura só a tira da lista', async () => {
    const p = await preparar();
    const categoria = await p.criar('categorias', { nome: 'Impostos', tipo: 'gasto' });
    await p.criar('contas-futuras', {
      descricao: 'IPVA',
      valor_centavos: 90000,
      vencimento: '2027-03-15',
      categoria_id: categoria.item.id,
    });
    expect((await p.mudar('DELETE', `/api/v1/categorias/${categoria.item.id}`)).status).toBe(200);
  });

  test('RN21 pago à mão e depois vindo do banco: um gasto só, ligado à conta futura', async () => {
    const p = await preparar();
    const { item } = await p.ipva();
    await p.criar('baixas', { tipo: 'conta_futura', id: item.id, valor_centavos: 87000 });

    const dados = { item: itemFalso('item-a', 'Banco'), contas: [contaFalsa('conta-a')], documento: null };
    const pluggy = criarPluggyFalso({
      itens: { 'item-a': dados },
      lancamentos: [
        transacaoFalsa({
          id: 't1',
          conta_id: 'conta-a',
          data_hora: '2027-01-11T15:00:00.000Z',
          valor_centavos: -87000,
          descricao: 'DETRAN',
        }),
      ],
    });
    executarComando(
      p.db,
      comandoLigarBanco(dados, '2027-01-01', {
        agora: AGORA.toISOString(),
        hoje: '2027-01-10',
        mes: '2027-01',
      }),
      { item_id_pluggy: 'item-a', data_inicio: '2027-01-01' },
      { chave: randomUUID(), quem: 'pessoa' },
    );
    await buscarNoBanco(p.db, pluggy, new Date('2027-01-11T18:00:00.000Z'), 'agenda');
    expect(await p.futuras()).toEqual([87000, 0, 0, 0]);
    expect(
      p.db.$client
        .prepare("SELECT origem FROM lancamento WHERE conta_futura_id = ? AND estado = 'interpretado'")
        .pluck()
        .all(item.id),
    ).toEqual(['banco']);
  });
});
