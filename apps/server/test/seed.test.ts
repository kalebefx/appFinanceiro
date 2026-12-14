import { describe, expect, test } from 'vitest';
import { semear } from '../src/cli/seed';
import { abrirBanco } from '../src/db/abrir';
import { carregarDadosSobra } from '../src/sobra/carregar';
import { detalharMes } from '@appfinanceiro/core';

const AGORA = new Date('2026-12-14T15:00:00.000Z');

describe('seed', () => {
  test('cria a pessoa de mentira num banco vazio, com a sobra calculada pelo core', () => {
    const db = abrirBanco(':memory:');
    semear(db, AGORA);

    const dados = carregarDadosSobra(db, '2026-12-14');
    expect(dados.entradas.map((e) => e.nome)).toEqual(['Salário', 'Freela']);
    expect(dados.contas_fixas.map((f) => f.nome)).toEqual(['Aluguel', 'Luz', 'Academia']);
    expect(dados.ajustes[0]?.dia_a_dia_centavos).toBe(100000);
    expect(dados.lancamentos.length).toBeGreaterThan(0);
    expect(detalharMes(dados, '2026-12').linhas.some((l) => l.estado === 'real')).toBe(true);
  });

  test('recusa um banco que já tem dados', () => {
    const db = abrirBanco(':memory:');
    semear(db, AGORA);
    expect(() => semear(db, AGORA)).toThrow('O seed só roda num banco vazio');
  });
});
