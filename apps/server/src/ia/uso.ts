// O uso da IA (RNF04; docs/api.md, blocos 6 e 8): cada pedido à Groq soma na `uso_ia`, por dia e modelo.
// A revisão do dia e o chat dividem o mesmo limite diário (`GROQ_PEDIDOS_DIA`, plano da S03, decisão 6).
import type { Data, Mes } from '@appfinanceiro/core';
import type { Banco } from '../db/abrir';

/**
 * O limite sem `GROQ_PEDIDOS_DIA` no .env: o que a página da Groq mostra para o `gpt-oss-120b` (27/12/2026). O da conta
 * de cada um aparece em console.groq.com/settings/limits.
 */
export const LIMITE_PADRAO_PEDIDOS_DIA = 100;
/** A partir de 80% do limite, o app avisa que está perto. */
const PERTO = 0.8;

export function pedidosHoje(db: Banco, dia: Data): number {
  return db.$client
    .prepare('SELECT coalesce(sum(pedidos), 0) FROM uso_ia WHERE dia = ?')
    .pluck()
    .get(dia) as number;
}

/**
 * O uso é medição, como a `execucao`: entra direto, sem comando nem Desfazer. Soma um pedido, a não ser que
 * `pedidos` seja 0 (os tokens de um pedido já contado pelo `reservarPedido`).
 */
export function somarUso(
  db: Banco,
  dia: Data,
  uso: { modelo: string; entrada: number; saida: number; pedidos?: 0 | 1 },
): void {
  db.$client
    .prepare(
      `INSERT INTO uso_ia (criado_em, dia, modelo, pedidos, tokens_entrada, tokens_saida)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (dia, modelo) DO UPDATE SET pedidos = pedidos + excluded.pedidos,
         tokens_entrada = tokens_entrada + excluded.tokens_entrada,
         tokens_saida = tokens_saida + excluded.tokens_saida`,
    )
    .run(new Date().toISOString(), dia, uso.modelo, uso.pedidos ?? 1, uso.entrada, uso.saida);
}

/**
 * Conta o pedido antes de chamar o modelo, ou devolve `false` no limite do dia. Conferir e contar no mesmo passo,
 * sem `await` no meio, impede duas mensagens juntas de passarem do limite; e o pedido que falha também conta.
 */
export function reservarPedido(db: Banco, dia: Data, modelo: string, limite: number): boolean {
  if (pedidosHoje(db, dia) >= limite) return false;
  somarUso(db, dia, { modelo, entrada: 0, saida: 0 });
  return true;
}

export interface SituacaoDaIa {
  situacao: 'ok' | 'perto' | 'pausada';
  pedidos_hoje: number;
  limite_dia: number;
}

/** `pausada` sem chave ou no limite do dia; `perto` a partir de 80% dele. */
export function situacaoDaIa(db: Banco, dia: Data, cfg: { limite: number; temChave: boolean }): SituacaoDaIa {
  const pedidos = pedidosHoje(db, dia);
  const situacao =
    !cfg.temChave || pedidos >= cfg.limite ? 'pausada' : pedidos >= cfg.limite * PERTO ? 'perto' : 'ok';
  return { situacao, pedidos_hoje: pedidos, limite_dia: cfg.limite };
}

interface UsoDoDia {
  dia: Data;
  pedidos: number;
  tokens_entrada: number;
  tokens_saida: number;
}

/** O uso do mês, somado e dia a dia (Mais → Uso da IA). */
export function usoDoMes(
  db: Banco,
  mes: Mes,
): { pedidos: number; tokens_entrada: number; tokens_saida: number; por_dia: UsoDoDia[] } {
  const por_dia = db.$client
    .prepare(
      `SELECT dia, sum(pedidos) AS pedidos, sum(tokens_entrada) AS tokens_entrada, sum(tokens_saida) AS tokens_saida
         FROM uso_ia WHERE substr(dia, 1, 7) = ? GROUP BY dia ORDER BY dia`,
    )
    .all(mes) as UsoDoDia[];
  const somar = (campo: 'pedidos' | 'tokens_entrada' | 'tokens_saida') =>
    por_dia.reduce((total, d) => total + d[campo], 0);
  return {
    pedidos: somar('pedidos'),
    tokens_entrada: somar('tokens_entrada'),
    tokens_saida: somar('tokens_saida'),
    por_dia,
  };
}
