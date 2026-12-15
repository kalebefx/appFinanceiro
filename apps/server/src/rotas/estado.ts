// GET /api/v1/estado (docs/api.md, bloco 6): o que o app checa ao abrir. Na S01, só o backup
// (RF39; docs/seguranca-e-operacao.md, lista de avisos) e, na S02, a chave da Pluggy que falta. A busca, a revisão e a IA
// entram nas próximas tarefas da S02 e na S03.
import { hojeEmSaoPaulo } from '@appfinanceiro/core';
import { and, desc, eq, isNull, ne } from 'drizzle-orm';
import { Hono } from 'hono';
import type { AmbienteApp } from '../auth/sessao';
import type { Banco } from '../db/abrir';
import { conexao_pluggy, execucao } from '../db/schema';

/** Um aviso da lista única de `docs/seguranca-e-operacao.md` (bloco 4). */
export interface Aviso {
  tipo: 'backup' | 'configuracao';
  mensagem: string;
}

// Bloco 2, item 4: sem cópia boa há mais de 36 horas, o app avisa.
const LIMITE_SEM_COPIA_MS = 36 * 60 * 60 * 1000;

export function rotasEstado(db: Banco, relogio: () => Date, bancoConfigurado: boolean): Hono<AmbienteApp> {
  const rotas = new Hono<AmbienteApp>();

  rotas.get('/estado', (c) => {
    const ultimo = db
      .select({ criado_em: execucao.criado_em, resultado: execucao.resultado })
      .from(execucao)
      .where(eq(execucao.rotina, 'backup'))
      .orderBy(desc(execucao.inicio_em), desc(execucao.id))
      .get();
    const avisos = [...avisosDoBackup(db, relogio()), ...avisosDaConfiguracao(db, bancoConfigurado)];
    return c.json({ ultimo_backup: ultimo ?? null, avisos });
  });

  return rotas;
}

/** O aviso some quando sai uma cópia nova: a última terminada deu certo e tem menos de 36 horas. */
function avisosDoBackup(db: Banco, agora: Date): Aviso[] {
  const doBackup = eq(execucao.rotina, 'backup');
  const ultimaBoa = db
    .select({ inicio_em: execucao.inicio_em })
    .from(execucao)
    .where(and(doBackup, eq(execucao.resultado, 'ok')))
    .orderBy(desc(execucao.inicio_em), desc(execucao.id))
    .get();
  if (!ultimaBoa) return [{ tipo: 'backup', mensagem: 'Ainda não há cópia de segurança.' }];

  const ultimaTerminada = db
    .select({ resultado: execucao.resultado })
    .from(execucao)
    .where(and(doBackup, ne(execucao.resultado, 'rodando')))
    .orderBy(desc(execucao.inicio_em), desc(execucao.id))
    .get();
  const velha = agora.getTime() - Date.parse(ultimaBoa.inicio_em) > LIMITE_SEM_COPIA_MS;
  if (ultimaTerminada?.resultado !== 'falhou' && !velha) return [];

  const [, mes, dia] = hojeEmSaoPaulo(new Date(ultimaBoa.inicio_em)).split('-');
  return [{ tipo: 'backup', mensagem: `A cópia de segurança não roda desde ${dia}/${mes}.` }];
}

/**
 * Decisão 1 do plano da S02: as chaves da Pluggy são opcionais. Sem elas e sem banco ligado, nada a avisar
 * (o app segue no manual, RNF08); com um banco ligado, o banco parou e a pessoa precisa saber.
 */
function avisosDaConfiguracao(db: Banco, bancoConfigurado: boolean): Aviso[] {
  if (bancoConfigurado) return [];
  const ligado = db
    .select({ id: conexao_pluggy.id })
    .from(conexao_pluggy)
    .where(isNull(conexao_pluggy.excluido_em))
    .get();
  if (!ligado) return [];
  return [
    { tipo: 'configuracao', mensagem: 'Falta a chave PLUGGY_CLIENT_ID no servidor: o banco não atualiza.' },
  ];
}
