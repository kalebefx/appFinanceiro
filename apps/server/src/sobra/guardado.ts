// Quanto há guardado (RN17), com o que o banco mostra ao lado: a sugestão do valor inicial e a diferença do saldo.
import {
  dataLocal,
  guardado,
  mesDe,
  type Centavos,
  type Data,
  type Guardado,
  type ReservaSobra,
} from '@appfinanceiro/core';
import type { Banco } from '../db/abrir';
import { carregarDadosSobra } from './carregar';

/** Tudo `null` enquanto a pessoa não disse quanto tinha guardado: R$ 0 inventado daria um "não cabe" falso. */
export type GuardadoApi = { [K in keyof Guardado]: Guardado[K] | null } & {
  reservas: ReservaSobra[];
  sugestao_inicial_centavos: Centavos | null;
  diferenca_saldo_centavos: Centavos | null;
};

interface Contas {
  contas: number;
  sem_saldo: number;
  saldo: number;
  desde: Data | null;
}

/**
 * O saldo das contas no começo do mês de hoje: o saldo de agora menos o que andou neste mês. O mês ainda está aberto,
 * e o resultado dele só entra no Guardado quando fechar; sem tirar, contaria duas vezes (RN17). O que a pessoa anotou
 * à mão antes de ligar o banco também andou neste mês. `null` sem conta ligada, ou com alguma ainda sem
 * a primeira busca (é ela que grava o saldo inicial): sem os lançamentos, o saldo de hoje passaria pelo do começo.
 */
export function saldoNoComecoDoMes(db: Banco, hoje: Data): Centavos | null {
  const inicio = `${mesDe(hoje)}-01`;
  const c = db.$client
    .prepare(
      `SELECT count(*) AS contas, coalesce(sum(c.saldo_centavos IS NULL OR c.saldo_inicial_centavos IS NULL), 0) AS sem_saldo,
              coalesce(sum(c.saldo_centavos), 0) AS saldo, min(p.data_inicio) AS desde
         FROM conta_banco c JOIN conexao_pluggy p ON p.id = c.conexao_id
        WHERE c.tipo = 'conta' AND c.excluido_em IS NULL AND p.excluido_em IS NULL`,
    )
    .get() as Contas;
  if (c.contas === 0 || c.sem_saldo > 0) return null;
  // O carimbo do bruto vem em UTC: o SQL só corta o que é velho demais, e o dia de São Paulo decide.
  const brutos = db.$client
    .prepare(
      `SELECT b.data_hora_pluggy AS quando, b.valor_centavos AS valor
         FROM lancamento_bruto b
         JOIN conta_banco c ON c.id = b.conta_banco_id
         JOIN conexao_pluggy p ON p.id = c.conexao_id
        WHERE c.tipo = 'conta' AND c.excluido_em IS NULL AND p.excluido_em IS NULL AND b.pendente = 0 AND b.sumiu_em IS NULL
          AND b.data_hora_pluggy >= ?`,
    )
    .all(inicio) as { quando: string; valor: number }[];
  const andouNoBanco = brutos
    .filter((b) => dataLocal(b.quando) >= inicio)
    .reduce((soma, b) => soma + b.valor, 0);
  const anotadoAntes = db.$client
    .prepare(
      `SELECT coalesce(sum(CASE sentido WHEN 'entra' THEN valor_centavos ELSE -valor_centavos END), 0)
         FROM lancamento
        WHERE origem <> 'banco' AND estado = 'interpretado' AND cartao_id IS NULL AND data >= ? AND data < ?`,
    )
    .pluck()
    .get(inicio, c.desde) as number;
  return c.saldo - andouNoBanco - anotadoAntes;
}

export function lerGuardado(db: Banco, hoje: Data): GuardadoApi {
  const dados = carregarDadosSobra(db, hoje);
  const atual = guardado(dados);
  const saldo = saldoNoComecoDoMes(db, hoje);
  return {
    valor_centavos: null,
    inicial_centavos: null,
    mes_inicio: null,
    meses_fechados_centavos: null,
    reservado_centavos: null,
    ...atual,
    reservas: dados.reservas.filter((r) => r.mes >= mesDe(hoje)),
    sugestao_inicial_centavos: saldo,
    // O dinheiro reservado continua na conta do banco: a comparação é com o Guardado antes das reservas.
    diferenca_saldo_centavos:
      atual && saldo !== null ? saldo - (atual.valor_centavos + atual.reservado_centavos) : null,
  };
}
