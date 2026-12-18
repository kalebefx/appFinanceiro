import type { DetalheMes, ResumoMes } from '@appfinanceiro/core';
import { describe, expect, test } from 'vitest';
import { carregarDadosSobra } from '../src/sobra/carregar';
import { erroDe, json, prepararComRelogio } from './ajuda';

// 14/12/2026 ao meio-dia em São Paulo: o "mês de hoje" é 2026-12.
const AGORA = new Date('2026-12-14T15:00:00.000Z');

describe('meses', () => {
  test('meses devolve 12 meses a partir do atual', async () => {
    const { mudar, ler } = await prepararComRelogio(AGORA);
    await mudar('POST', '/api/v1/entradas', {
      nome: 'Salário',
      tipo: 'salario',
      valor_centavos: 300000,
      certeza: 'certa',
      recorrente: 1,
      dia_inicio: 1,
      dia_fim: 5,
    });

    const resposta = await ler('/api/v1/meses');
    expect(resposta.status).toBe(200);
    const meses = await json<ResumoMes[]>(resposta);
    expect(meses).toHaveLength(12);
    expect(meses[0]?.mes).toBe('2026-12');
    expect(meses[11]?.mes).toBe('2027-11');
    expect(meses[0]).toMatchObject({ entradas_certas_centavos: 300000, situacao: 'cabe' });
    expect(meses[0]).not.toHaveProperty('linhas');
  });

  test('meses aceita de e ate', async () => {
    const { ler } = await prepararComRelogio(AGORA);
    const meses = await json<ResumoMes[]>(await ler('/api/v1/meses?de=2027-01&ate=2027-03'));
    expect(meses.map((m) => m.mes)).toEqual(['2027-01', '2027-02', '2027-03']);
  });

  test('mês fora do formato AAAA-MM dá VALIDACAO', async () => {
    const { ler } = await prepararComRelogio(AGORA);
    for (const caminho of [
      '/api/v1/meses/2026-13',
      '/api/v1/meses/dezembro',
      '/api/v1/meses?de=2026-1',
      '/api/v1/meses?ate=2026',
      '/api/v1/lancamentos?mes=12-2026',
    ]) {
      const resposta = await ler(caminho);
      expect(resposta.status, caminho).toBe(400);
      expect((await erroDe(resposta)).codigo).toBe('VALIDACAO');
    }
  });

  test('de depois de ate, ou mais de 36 meses, dá VALIDACAO', async () => {
    const { ler } = await prepararComRelogio(AGORA);
    expect((await ler('/api/v1/meses?de=2027-03&ate=2027-01')).status).toBe(400);
    expect((await ler('/api/v1/meses?de=2026-01&ate=2029-01')).status).toBe(400);
  });

  test('o detalhe do mês traz o resumo e as linhas', async () => {
    const { ler } = await prepararComRelogio(AGORA);
    const resposta = await ler('/api/v1/meses/2026-12');
    expect(resposta.status).toBe(200);
    const mes = await json<DetalheMes>(resposta);
    expect(mes.mes).toBe('2026-12');
    expect(mes.linhas.map((l) => l.tipo)).toEqual(['dia_a_dia']);
  });

  test('carregarDadosSobra deixa de fora o que foi excluído', async () => {
    const { mudar, db } = await prepararComRelogio(AGORA);
    const criada = await mudar('POST', '/api/v1/contas-fixas', {
      nome: 'Academia',
      tipo: 'saude',
      valor_centavos: 9000,
      valor_varia: 0,
      dia_vencimento: 15,
    });
    const { item } = await json<{ item: { id: number } }>(criada);
    await mudar('POST', '/api/v1/entradas', {
      nome: 'Freela',
      tipo: 'freela',
      valor_centavos: 40000,
      certeza: 'incerta',
      recorrente: 0,
      mes: '2026-12',
    });

    const dados = carregarDadosSobra(db, '2026-12-14');
    expect(dados.hoje).toBe('2026-12-14');
    expect(dados.contas_fixas).toEqual([
      {
        id: item.id,
        nome: 'Academia',
        valor_centavos: 9000,
        dia_vencimento: 15,
        status: [{ status: 'ativa', desde_mes: '2026-12' }],
      },
    ]);
    expect(dados.entradas[0]).toMatchObject({ nome: 'Freela', recorrente: false, mes: '2026-12' });

    await mudar('DELETE', `/api/v1/contas-fixas/${item.id}`);
    expect(carregarDadosSobra(db, '2026-12-14').contas_fixas).toEqual([]);
  });

  test('RN02 a sobra lê as dívidas e só os desejos planejados', async () => {
    const { ler, db } = await prepararComRelogio(AGORA);
    // Os comandos de dívida e desejo chegam na Tarefa 5: aqui, direto no banco.
    const gravar = (sql: string) => db.$client.prepare(sql).run();
    gravar(`INSERT INTO divida (criado_em, pessoa, descricao, total_centavos, numero_parcelas, valor_parcela_centavos,
              primeira_parcela_centavos, primeiro_mes)
            VALUES ('2026-12-14T15:00:00.000Z', 'Banco', 'Empréstimo', 100000, 4, 25000, 25000, '2027-01')`);
    gravar(`INSERT INTO divida (criado_em, pessoa, descricao, total_centavos, numero_parcelas, valor_parcela_centavos,
              primeira_parcela_centavos, primeiro_mes, excluido_em)
            VALUES ('2026-12-14T15:00:00.000Z', 'Tia', 'Antiga', 5000, 1, 5000, 5000, '2027-01', '2026-12-10T12:00:00.000Z')`);
    gravar(`INSERT INTO desejo (criado_em, descricao, valor_parcela_centavos, primeira_parcela_centavos, mes, situacao,
              situacao_em, excluido_em)
            VALUES ('2026-12-14T15:00:00.000Z', 'TV', 20000, 20000, '2027-01', 'planejado', NULL, NULL),
                   ('2026-12-14T15:00:00.000Z', 'Fone', 9000, 9000, '2027-01', 'comprado', '2026-12-12T12:00:00.000Z', NULL),
                   ('2026-12-14T15:00:00.000Z', 'Viagem', 80000, 80000, '2027-01', 'desistiu', '2026-12-12T12:00:00.000Z', NULL),
                   ('2026-12-14T15:00:00.000Z', 'Bota', 30000, 30000, '2027-01', 'planejado', NULL, '2026-12-12T12:00:00.000Z')`);

    const dados = carregarDadosSobra(db, '2026-12-14');
    expect(dados.dividas.map((d) => d.descricao)).toEqual(['Empréstimo']);
    expect(dados.desejos).toEqual([
      {
        id: expect.any(Number),
        descricao: 'TV',
        numero_parcelas: 1,
        valor_parcela_centavos: 20000,
        primeira_parcela_centavos: 20000,
        mes: '2027-01',
      },
    ]);

    const janeiro = await json<DetalheMes>(await ler('/api/v1/meses/2027-01'));
    expect(janeiro).toMatchObject({ parcelas_centavos: 25000, desejos_centavos: 20000 });
  });
});
