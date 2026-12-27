// O Guardado (S05, card 5.3; RF47, RN16–RN18): o valor inicial, as reservas e a comparação com o saldo do banco.
import { randomUUID } from 'node:crypto';
import type { DetalheMes, ResumoMes } from '@appfinanceiro/core';
import { expect, test } from 'vitest';
import { buscarNoBanco } from '../src/banco/esteira/buscar';
import { comandoLigarBanco } from '../src/comandos/banco';
import { executarComando } from '../src/comandos/executar';
import type { Revisao } from '../src/revisao/montar';
import type { RespostaCabeApi } from '../src/sobra/cabe';
import type { GuardadoApi } from '../src/sobra/guardado';
import { erroDe, json, prepararComRelogio } from './ajuda';
import { contaFalsa, criarPluggyFalso, itemFalso, transacaoFalsa } from './pluggy-falso';

const HOJE = new Date('2027-01-10T15:00:00.000Z');
type Mudou<T = { id: number }> = { operacao_id: number; item: T };

/** Livre de R$ 300 todo mês: entram R$ 3.000 e ficam R$ 2.700 para o dia a dia. */
async function preparar(inicial?: number) {
  const p = await prepararComRelogio(HOJE);
  const mudar = async <T = { id: number }>(metodo: string, caminho: string, corpo?: unknown) => {
    const r = await p.mudar(metodo, caminho, corpo);
    expect(r.ok, await r.clone().text()).toBe(true);
    return json<Mudou<T>>(r);
  };
  await mudar('POST', '/api/v1/entradas', {
    nome: 'Salário',
    tipo: 'salario',
    valor_centavos: 300000,
    certeza: 'certa',
    recorrente: 1,
    dia_inicio: 28,
    dia_fim: 28,
  });
  await mudar('PUT', '/api/v1/ajustes', { dia_a_dia_centavos: 270000 });
  if (inicial !== undefined) {
    await mudar('PUT', '/api/v1/guardado-inicial', { valor_centavos: inicial, mes_inicio: '2027-01' });
  }
  return {
    ...p,
    certo: mudar,
    guardado: async () => json<GuardadoApi>(await p.ler('/api/v1/guardado')),
    livres: async () =>
      (await json<ResumoMes[]>(await p.ler('/api/v1/meses?de=2027-01&ate=2027-03'))).map(
        (m) => m.livre_centavos,
      ),
    cabe: async (valor: number, mais: object = {}) =>
      json<RespostaCabeApi>(
        await p.mudar('POST', '/api/v1/cabe', { numero_parcelas: 1, valor_parcela_centavos: valor, ...mais }),
      ),
  };
}

const TV = { descricao: 'TV', mes: '2027-01', total_centavos: 50000 };

test('RN17 sem o valor inicial, tudo vem null, e reservar explica o que falta', async () => {
  const p = await preparar();
  expect(await p.guardado()).toMatchObject({ valor_centavos: null, inicial_centavos: null, reservas: [] });
  const r = await p.mudar('POST', '/api/v1/reservas', { mes: '2027-01', valor_centavos: 100 });
  expect(r.status).toBe(409);
  expect((await erroDe(r)).mensagem).toBe('Diga primeiro quanto você tem guardado, em Ajustes.');
});

test('RN17 o valor inicial pode ser negativo, muda de novo, e o Desfazer volta', async () => {
  const p = await preparar(-5000);
  expect((await p.guardado()).valor_centavos).toBe(-5000);
  const { operacao_id } = await p.certo('PUT', '/api/v1/guardado-inicial', {
    valor_centavos: 80000,
    mes_inicio: '2026-12',
  });
  expect(await p.guardado()).toMatchObject({ valor_centavos: 80000, mes_inicio: '2026-12' });
  await p.certo('POST', `/api/v1/operacoes/${operacao_id}/desfazer`);
  expect(await p.guardado()).toMatchObject({ valor_centavos: -5000, mes_inicio: '2027-01' });
  const futuro = { valor_centavos: 1, mes_inicio: '2027-02' };
  const r = await p.mudar('PUT', '/api/v1/guardado-inicial', futuro);
  expect((await erroDe(r)).campos).toHaveProperty('mes_inicio');
});

test('RN17 um gasto que chega depois num mês fechado muda o Guardado sozinho', async () => {
  const p = await preparar();
  await p.certo('PUT', '/api/v1/guardado-inicial', { valor_centavos: 50000, mes_inicio: '2026-12' });
  await p.certo('POST', '/api/v1/lancamentos', {
    sentido: 'sai',
    valor_centavos: 4000,
    data: '2026-12-30',
    descricao: 'Farmácia',
    categoria_id: null,
    forma_pagamento: 'pix',
  });
  expect((await p.guardado()).valor_centavos).toBe(46000);
});

test('RN16 livre de R$ 300, TV de R$ 500 e R$ 1.000 guardados: cabe usando R$ 200', async () => {
  const p = await preparar(100000);
  expect(await p.cabe(50000)).toMatchObject({
    resposta: 'cabe_com_guardado',
    guardado_necessario_centavos: 20000,
    reservas_necessarias: [{ mes: '2027-01', valor_centavos: 20000 }],
  });
  // Perguntar não reserva nada.
  expect((await p.guardado()).valor_centavos).toBe(100000);
});

test('RN16, RN18 guardar o desejo usando o Guardado reserva junto, com um Desfazer só', async () => {
  const p = await preparar(100000);
  const { operacao_id, item } = await p.certo('POST', '/api/v1/desejos', {
    ...TV,
    usar_guardado_centavos: 20000,
  });
  expect(await p.livres()).toEqual([0, 30000, 30000]);
  expect(await p.guardado()).toMatchObject({
    valor_centavos: 80000,
    reservado_centavos: 20000,
    reservas: [{ mes: '2027-01', valor_centavos: 20000, desejo_id: item.id }],
  });
  // Reavaliar o próprio desejo dá a mesma resposta de antes, sem contar a reserva dele duas vezes.
  expect(await p.cabe(50000, { desejo_id: item.id })).toMatchObject({
    resposta: 'cabe_com_guardado',
    guardado_necessario_centavos: 20000,
  });
  await p.certo('POST', `/api/v1/operacoes/${operacao_id}/desfazer`);
  expect(await p.guardado()).toMatchObject({ valor_centavos: 100000, reservas: [] });
  expect(await p.livres()).toEqual([30000, 30000, 30000]);
});

test('RN16 se a conta mudou desde a resposta, nada é gravado', async () => {
  const p = await preparar(100000);
  const r = await p.mudar('POST', '/api/v1/desejos', { ...TV, usar_guardado_centavos: 15000 });
  expect(r.status).toBe(409);
  expect(await json<unknown[]>(await p.ler('/api/v1/desejos'))).toEqual([]);
});

test('RN18 mudar de mês, desistir, excluir ou comprar em outro mês solta a reserva do desejo', async () => {
  const p = await preparar(100000);
  for (const soltar of [
    (id: number) => p.certo('PATCH', `/api/v1/desejos/${id}`, { mes: '2027-03' }),
    (id: number) => p.certo('POST', `/api/v1/desejos/${id}/desistir`),
    (id: number) => p.certo('DELETE', `/api/v1/desejos/${id}`),
    (id: number) =>
      p.certo('POST', `/api/v1/desejos/${id}/comprar`, { data: '2027-02-01', forma_pagamento: 'pix' }),
  ]) {
    const { item } = await p.certo('POST', '/api/v1/desejos', { ...TV, usar_guardado_centavos: 20000 });
    expect((await p.guardado()).reservado_centavos).toBe(20000);
    const { operacao_id } = await soltar(item.id);
    expect((await p.guardado()).reservas).toEqual([]);
    await p.certo('POST', `/api/v1/operacoes/${operacao_id}/desfazer`);
    expect((await p.guardado()).reservado_centavos).toBe(20000);
    await p.certo('DELETE', `/api/v1/desejos/${item.id}`);
  }
  // Mudar só o nome não mexe na reserva.
  const { item } = await p.certo('POST', '/api/v1/desejos', { ...TV, usar_guardado_centavos: 20000 });
  await p.certo('PATCH', `/api/v1/desejos/${item.id}`, { descricao: 'TV da sala' });
  expect((await p.guardado()).reservado_centavos).toBe(20000);
});

test('RF47, RN18 cobrir um mês negativo, tirar a reserva, e o que o Guardado não cobre dá CONFLITO', async () => {
  const p = await preparar(30000);
  await p.certo('POST', '/api/v1/desejos', { ...TV, mes: '2027-02' });
  expect(await p.livres()).toEqual([30000, -20000, 10000]);
  const { item } = await p.certo('POST', '/api/v1/reservas', { mes: '2027-02', valor_centavos: 20000 });
  expect(await p.livres()).toEqual([30000, 0, 30000]);
  const { linhas } = await json<DetalheMes>(await p.ler('/api/v1/meses/2027-02'));
  expect(linhas.find((l) => l.tipo === 'guardado')).toMatchObject({ ligado_a: item.id });

  const demais = await p.mudar('POST', '/api/v1/reservas', { mes: '2027-03', valor_centavos: 10001 });
  expect(demais.status).toBe(409);
  expect((await erroDe(demais)).mensagem).toBe('O Guardado não cobre: há R$ 100.');
  const passou = await p.mudar('POST', '/api/v1/reservas', { mes: '2026-12', valor_centavos: 1 });
  expect((await erroDe(passou)).campos).toHaveProperty('mes');

  await p.certo('DELETE', `/api/v1/reservas/${item.id}`);
  expect(await p.livres()).toEqual([30000, -20000, 10000]);
  expect((await p.mudar('DELETE', `/api/v1/reservas/${item.id}`)).status).toBe(404);
});

/** Um banco de mentira com R$ 1.500 hoje, que recebeu R$ 1.000 em janeiro: começou o mês com R$ 500. */
async function comBanco(inicial?: number) {
  const p = await preparar(inicial);
  const dados = { item: itemFalso('item-a', 'Banco'), contas: [contaFalsa('conta-a')], documento: null };
  for (const c of dados.contas) c.saldo_centavos = 150000;
  const pluggy = criarPluggyFalso({ itens: { 'item-a': dados } });
  executarComando(
    p.db,
    comandoLigarBanco(dados, '2027-01-01', { agora: HOJE.toISOString(), hoje: '2027-01-10', mes: '2027-01' }),
    { item_id_pluggy: 'item-a', data_inicio: '2027-01-01' },
    { chave: randomUUID(), quem: 'pessoa' },
  );
  pluggy.cenario.lancamentos.push(
    transacaoFalsa({
      id: 't-1',
      conta_id: 'conta-a',
      data_hora: '2027-01-05T15:00:00.000Z',
      valor_centavos: 100000,
      descricao: 'PIX RECEBIDO',
    }),
  );
  await buscarNoBanco(p.db, pluggy, HOJE, 'agenda');
  return {
    ...p,
    buscar: () => buscarNoBanco(p.db, pluggy, HOJE, 'agenda'),
    avisos: async () =>
      (await json<Revisao>(await p.ler('/api/v1/revisao'))).perguntas.filter((q) =>
        q.texto.includes('Guardado'),
      ),
  };
}

test('RN17 a conta que saiu do banco ligado não entra no saldo sugerido', async () => {
  const p = await comBanco();
  p.db.$client
    .prepare(
      `INSERT INTO conta_banco (criado_em, conexao_id, conta_id_pluggy, tipo, nome, saldo_centavos, saldo_inicial_centavos, excluido_em)
       SELECT criado_em, conexao_id, 'conta-velha', 'conta', 'Velha', 99900, 99900, criado_em FROM conta_banco LIMIT 1`,
    )
    .run();
  expect(await p.guardado()).toMatchObject({ sugestao_inicial_centavos: 50000 });
});

test('RN17 a sugestão é o saldo no começo do mês: o que andou em janeiro não conta duas vezes', async () => {
  const p = await comBanco();
  expect(await p.guardado()).toMatchObject({
    valor_centavos: null,
    sugestao_inicial_centavos: 50000,
    diferenca_saldo_centavos: null,
  });
  expect(await p.avisos()).toEqual([]);
});

test('RN17 longe mais de R$ 100 do saldo real, a revisão avisa uma vez; a reserva não conta como diferença', async () => {
  const perto = await comBanco(40000);
  await perto.certo('POST', '/api/v1/reservas', { mes: '2027-02', valor_centavos: 30000 });
  await perto.buscar();
  expect((await perto.guardado()).diferenca_saldo_centavos).toBe(10000);
  expect(await perto.avisos()).toEqual([]);

  const longe = await comBanco(39999);
  await longe.buscar();
  const avisos = await longe.avisos();
  expect(avisos.map((a) => a.texto)).toEqual([
    'O banco mostra R$ 100,01 a mais que o Guardado do app. Dá para acertar o valor em Ajustes.',
  ]);
});

test('RN16 a falta de fevereiro não entra na TV de março: cobre fevereiro antes, e aí a TV cabe', async () => {
  const p = await preparar(100000);
  await p.certo('POST', '/api/v1/contas-futuras', {
    descricao: 'IPVA',
    valor_centavos: 80000,
    vencimento: '2027-02-15',
  });
  expect(await p.livres()).toEqual([30000, -50000, -20000]);
  expect(await p.cabe(20000, { mes: '2027-03' })).toMatchObject({
    resposta: 'nao_cabe',
    guardado_necessario_centavos: null,
    cobrir_antes: '2027-02',
  });
  const { item } = await p.certo('POST', '/api/v1/desejos', {
    descricao: 'TV',
    mes: '2027-03',
    total_centavos: 20000,
  });
  const naLista = async () =>
    (await json<{ cabe: { resposta: string; motivo: string } }[]>(await p.ler('/api/v1/desejos')))[0]?.cabe;
  expect((await naLista())?.motivo).toBe('cubra fevereiro com o Guardado primeiro');
  const caminho = `/api/v1/desejos/${item.id}/usar-guardado`;
  expect((await p.mudar('POST', caminho, { valor_centavos: 40000 })).status).toBe(409);
  await p.certo('POST', '/api/v1/reservas', { mes: '2027-02', valor_centavos: 50000 });
  expect(await p.livres()).toEqual([30000, 0, 10000]);
  expect((await naLista())?.resposta).toBe('apertado');
});

test('RN16 usar o Guardado num desejo que já está na lista: o valor que ela mostra, e nenhum outro', async () => {
  const p = await preparar(100000);
  const { item } = await p.certo('POST', '/api/v1/desejos', TV);
  const [naLista] = await json<{ cabe: { guardado_necessario_centavos: number; motivo: string } }[]>(
    await p.ler('/api/v1/desejos'),
  );
  expect(naLista?.cabe).toMatchObject({
    guardado_necessario_centavos: 20000,
    motivo: 'usando R$ 200 do Guardado',
  });
  const caminho = `/api/v1/desejos/${item.id}/usar-guardado`;
  expect((await p.mudar('POST', caminho, { valor_centavos: 100 })).status).toBe(409);
  await p.certo('POST', caminho, { valor_centavos: 20000 });
  expect(await p.livres()).toEqual([0, 30000, 30000]);
  // Já coberto: não há mais o que reservar.
  expect((await p.mudar('POST', caminho, { valor_centavos: 20000 })).status).toBe(409);
});
