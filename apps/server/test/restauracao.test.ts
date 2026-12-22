// Teste semanal de restauração da cópia (RF39; docs/seguranca-e-operacao.md, blocos 2 e 4): baixar a cópia
// do Drive, abrir só para ler, rodar o integrity_check e comparar as contagens. Com um Drive de mentira.
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { desc, eq } from 'drizzle-orm';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { abrirBanco, type Banco } from '../src/db/abrir';
import { execucao } from '../src/db/schema';
import { iniciarAgendador } from '../src/rotinas/agendador';
import { fazerBackup, type Rclone } from '../src/rotinas/backup';
import { testarRestauracao } from '../src/rotinas/restauracao';
import { criarAppDeTeste, pedir } from './ajuda';

const DESTINO = 'backup:';
const DIA = 24 * 60 * 60 * 1000;
// 15/12/2026, 03:00 em São Paulo.
const TERCA_3H = new Date('2026-12-15T06:00:00.000Z');

let pasta: string;
let pastaBackups: string;
beforeEach(() => {
  pasta = mkdtempSync(join(tmpdir(), 'appfinanceiro-restauracao-'));
  pastaBackups = join(pasta, 'backups');
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  rmSync(pasta, { recursive: true, force: true });
});

const cfg = () => ({ pastaBackups, rcloneDestino: DESTINO });

/** Um Drive de mentira que guarda os bytes: o que sobe é o que desce, a não ser que o teste mexa. */
function driveFalso() {
  const arquivos = new Map<string, Buffer>();
  const doDrive = (caminho: string) => caminho.startsWith(DESTINO);
  const baixados: string[] = [];
  const rclone: Rclone = {
    tipoDoRemoto: () => Promise.resolve('crypt'),
    async copiar(origem, destino) {
      if (doDrive(origem)) {
        const bytes = arquivos.get(origem);
        if (!bytes) throw new Error(`rclone copyto falhou: ${origem} não existe`);
        writeFileSync(destino, bytes);
        baixados.push(destino);
      } else {
        arquivos.set(destino, readFileSync(origem));
      }
    },
    async listar(pasta) {
      const prefixo = `${pasta}/`;
      return [...arquivos.keys()].filter((a) => a.startsWith(prefixo)).map((a) => a.slice(prefixo.length));
    },
    async apagar(caminho) {
      arquivos.delete(caminho);
    },
  };
  /** Troca a cópia no Drive pelo que `mexer` fizer com ela (aberta num arquivo de rascunho). */
  const mexerNaCopia = (remoto: string, mexer: (copia: Database.Database) => void) => {
    const rascunho = join(pasta, 'rascunho.db');
    writeFileSync(rascunho, arquivos.get(remoto) ?? Buffer.alloc(0));
    const copia = new Database(rascunho);
    mexer(copia);
    copia.close();
    arquivos.set(remoto, readFileSync(rascunho));
  };
  return { rclone, arquivos, baixados, mexerNaCopia };
}

function testes(db: Banco) {
  return db
    .select()
    .from(execucao)
    .where(eq(execucao.rotina, 'restauracao'))
    .orderBy(desc(execucao.id))
    .all();
}

function gravarTeste(db: Banco, inicio: Date, resultado: 'ok' | 'falhou') {
  db.insert(execucao)
    .values({
      criado_em: inicio.toISOString(),
      rotina: 'restauracao',
      gatilho: 'agenda',
      inicio_em: inicio.toISOString(),
      fim_em: inicio.toISOString(),
      resultado,
      erro: resultado === 'falhou' ? 'A cópia baixada não abre.' : null,
    })
    .run();
}

async function copiaDoDia(db: Banco, rclone: Rclone, agora = TERCA_3H) {
  const copia = await fazerBackup(db, cfg(), agora, rclone);
  if (!copia) throw new Error('a cópia de teste não saiu');
  return copia;
}

test('RF39 a cópia boa passa no teste e fica registrada', async () => {
  const db = abrirBanco(':memory:');
  const { rclone, baixados } = driveFalso();
  const copia = await copiaDoDia(db, rclone);

  expect(copia.arquivo).toBe('backup:diario/2026-12-15.db');
  expect(copia.contagens['execucao']).toBe(1);
  expect(copia.contagens['categoria']).toBeGreaterThan(0);

  await testarRestauracao(db, cfg(), copia, TERCA_3H, rclone);

  expect(baixados).toHaveLength(1);
  expect(testes(db)).toEqual([
    expect.objectContaining({ resultado: 'ok', erro: null, inicio_em: TERCA_3H.toISOString() }),
  ]);
});

test('RF39 arquivo corrompido: falhou, com aviso no GET /estado', async () => {
  const agora = new Date('2026-12-15T15:00:00.000Z');
  const { app, db, cookie } = await criarAppDeTeste({ agora: () => agora });
  const { rclone, arquivos } = driveFalso();
  const copia = await copiaDoDia(db, rclone);
  arquivos.set(copia.arquivo, Buffer.from('isto não é um banco'));
  vi.spyOn(console, 'error').mockImplementation(() => {});

  await expect(testarRestauracao(db, cfg(), copia, TERCA_3H, rclone)).resolves.toBeUndefined();

  const [feito] = testes(db);
  expect(feito).toMatchObject({ resultado: 'falhou' });
  expect(feito?.erro).toContain('A cópia baixada não abre');
  const corpo = (await (await pedir(app, 'GET', '/api/v1/estado', { cookie })).json()) as {
    ultima_restauracao: { resultado: string };
    avisos: unknown[];
  };
  expect(corpo.ultima_restauracao.resultado).toBe('falhou');
  expect(corpo.avisos).toEqual([
    { tipo: 'restauracao', mensagem: 'O teste de restauração da cópia de 15/12 falhou.' },
  ]);
});

test('RF39 uma linha a menos numa tabela: falhou, dizendo qual tabela', async () => {
  const db = abrirBanco(':memory:');
  const { rclone, mexerNaCopia } = driveFalso();
  const copia = await copiaDoDia(db, rclone);
  mexerNaCopia(copia.arquivo, (c) => c.prepare('DELETE FROM execucao').run());
  vi.spyOn(console, 'error').mockImplementation(() => {});

  await testarRestauracao(db, cfg(), copia, TERCA_3H, rclone);

  const [feito] = testes(db);
  expect(feito).toMatchObject({ resultado: 'falhou' });
  expect(feito?.erro).toBe('A tabela execucao tem 0 linhas na cópia baixada e 1 na cópia feita.');
});

test('com um teste bom há 3 dias, não baixa de novo', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  const db = abrirBanco(':memory:');
  gravarTeste(db, new Date(TERCA_3H.getTime() - 3 * DIA), 'ok');
  const { rclone, baixados } = driveFalso();
  const parar = iniciarAgendador(db, { ...cfg(), rclone, pluggy: null }, () => TERCA_3H);

  await vi.advanceTimersByTimeAsync(60_000);
  await vi.waitFor(() =>
    expect(db.select().from(execucao).where(eq(execucao.rotina, 'backup')).get()?.resultado).toBe('ok'),
  );
  parar();

  expect(baixados).toEqual([]);
  expect(testes(db)).toHaveLength(1);
});

test('o teste que falhou ontem roda de novo hoje, e o aviso some quando passa', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  let agora = TERCA_3H;
  const { app, db, cookie } = await criarAppDeTeste({ agora: () => agora });
  gravarTeste(db, new Date(TERCA_3H.getTime() - DIA), 'falhou');
  const avisos = async () =>
    ((await (await pedir(app, 'GET', '/api/v1/estado', { cookie })).json()) as { avisos: { tipo: string }[] })
      .avisos;
  expect((await avisos()).map((a) => a.tipo)).toContain('restauracao');

  const { rclone } = driveFalso();
  const parar = iniciarAgendador(db, { ...cfg(), rclone, pluggy: null }, () => agora);
  await vi.advanceTimersByTimeAsync(60_000);
  await vi.waitFor(() => expect(testes(db)[0]?.resultado).toBe('ok'));
  parar();

  agora = new Date('2026-12-15T15:00:00.000Z');
  expect(await avisos()).toEqual([]);
});

test('o arquivo baixado é apagado mesmo quando falha, e o banco em uso não muda', async () => {
  const caminho = join(pasta, 'financeiro.db');
  const db = abrirBanco(caminho);
  const { rclone, mexerNaCopia, baixados } = driveFalso();
  const copia = await copiaDoDia(db, rclone);
  mexerNaCopia(copia.arquivo, (c) => c.prepare('DELETE FROM categoria').run());
  const antes = db.$client.prepare('SELECT count(*) FROM categoria').pluck().get();
  vi.spyOn(console, 'error').mockImplementation(() => {});

  await testarRestauracao(db, cfg(), copia, TERCA_3H, rclone);

  expect(testes(db)[0]?.resultado).toBe('falhou');
  expect(baixados).toHaveLength(1);
  expect(readdirSync(pastaBackups)).toEqual([]);
  expect(db.$client.prepare('SELECT count(*) FROM categoria').pluck().get()).toBe(antes);
  expect(db.$client.name).toBe(caminho);
  db.$client.close();
});
