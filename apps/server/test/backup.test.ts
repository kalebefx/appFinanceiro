// Backup diário criptografado no Drive e aviso de falha (RF39; docs/seguranca-e-operacao.md, bloco 2).
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { desc, eq } from 'drizzle-orm';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { abrirBanco, type Banco } from '../src/db/abrir';
import { execucao } from '../src/db/schema';
import { iniciarAgendador } from '../src/rotinas/agendador';
import { backupNaMao } from '../src/cli/backup';
import { escolherParaApagar, fazerBackup, lerTipoDoRemoto, type Rclone } from '../src/rotinas/backup';
import { criarAppDeTeste, pedir } from './ajuda';

const HORA = 60 * 60 * 1000;
const DESTINO = 'backup:';

let pastaBackups: string;
beforeEach(() => {
  pastaBackups = mkdtempSync(join(tmpdir(), 'appfinanceiro-backup-'));
});
afterEach(() => {
  vi.useRealTimers();
  rmSync(pastaBackups, { recursive: true, force: true });
});

/**
 * Um Drive de mentira: guarda os caminhos enviados e confere que o que chega é um SQLite que abre.
 * `falhar` faz o envio dar o erro que o rclone daria.
 */
function driveFalso(jaNoDrive: string[] = [], falhar?: string) {
  const arquivos = new Set(jaNoDrive.map((caminho) => `${DESTINO}${caminho}`));
  const rclone: Rclone = {
    tipoDoRemoto: () => Promise.resolve('crypt'),
    async copiar(origem, destino) {
      if (falhar) throw new Error(falhar);
      const copia = new Database(origem, { readonly: true, fileMustExist: true });
      copia.prepare('SELECT count(*) FROM execucao').get();
      copia.close();
      arquivos.add(destino);
    },
    async listar(pasta) {
      const prefixo = `${pasta}/`;
      return [...arquivos].filter((a) => a.startsWith(prefixo)).map((a) => a.slice(prefixo.length));
    },
    async apagar(caminho) {
      arquivos.delete(caminho);
    },
  };
  const noDrive = () => [...arquivos].map((a) => a.slice(DESTINO.length)).sort();
  return { rclone, noDrive };
}

const cfg = () => ({ pastaBackups, rcloneDestino: DESTINO });

function execucoesDeBackup(db: Banco) {
  return db.select().from(execucao).where(eq(execucao.rotina, 'backup')).orderBy(desc(execucao.id)).all();
}

function gravarBackup(db: Banco, inicio: Date, resultado: 'ok' | 'falhou') {
  db.insert(execucao)
    .values({
      criado_em: inicio.toISOString(),
      rotina: 'backup',
      gatilho: 'agenda',
      inicio_em: inicio.toISOString(),
      fim_em: new Date(inicio.getTime() + 60_000).toISOString(),
      resultado,
      erro: resultado === 'falhou' ? 'o Drive não respondeu' : null,
    })
    .run();
}

// 15/12/2026 é terça; 03:00 em São Paulo é 06:00 UTC.
const TERCA_3H = new Date('2026-12-15T06:00:00.000Z');
const DOMINGO_3H = new Date('2026-12-20T06:00:00.000Z');
const DIA_1_3H = new Date('2027-01-01T06:00:00.000Z');

test('RF39 backup ok grava a execução e manda para diario/', async () => {
  const db = abrirBanco(':memory:');
  const { rclone, noDrive } = driveFalso();

  await fazerBackup(db, cfg(), TERCA_3H, rclone);

  expect(noDrive()).toEqual(['diario/2026-12-15.db']);
  const [feita] = execucoesDeBackup(db);
  expect(feita).toMatchObject({
    rotina: 'backup',
    resultado: 'ok',
    erro: null,
    inicio_em: TERCA_3H.toISOString(),
  });
  expect(feita?.fim_em).not.toBeNull();
  // A cópia local é só o passo antes do Drive: não fica ocupando o disco.
  expect(readdirSync(pastaBackups)).toEqual([]);
});

test('RF39 destino que não criptografa: nada sobe, e o motivo diz o que fazer', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const db = abrirBanco(':memory:');
  const { rclone, noDrive } = driveFalso(['diario/2026-12-01.db']);
  const aberto: Rclone = { ...rclone, tipoDoRemoto: () => Promise.resolve('drive') };

  expect(await fazerBackup(db, cfg(), TERCA_3H, aberto)).toBeNull();

  expect(noDrive()).toEqual(['diario/2026-12-01.db']);
  expect(readdirSync(pastaBackups)).toEqual([]);
  const [feita] = execucoesDeBackup(db);
  expect(feita?.resultado).toBe('falhou');
  expect(feita?.erro).toMatch(/^O destino do backup não criptografa \(o tipo dele no rclone é "drive"/);
  expect(feita?.erro).toContain('RCLONE_DESTINO');
  expect(log).toHaveBeenCalledOnce();
  log.mockRestore();
});

test.each([
  ['backup: crypt\ndrive:  drive\n', 'backup:', 'crypt'],
  ['backup: crypt\ndrive:  drive\n', 'backup:app/financeiro', 'crypt'],
  ['backup: crypt\ndrive:  drive\n', 'drive:aberta', 'drive'],
  ['drive:         drive          O meu Drive\nbackup:        crypt\n', 'backup:', 'crypt'],
  ['backup: crypt\n', 'outro:', null],
  ['backup: crypt\n', '/pasta/do/servidor', null],
  ['backup: crypt\n', ':crypt,remote=x:', null],
  ['', 'backup:', null],
])('RF39 o tipo do remoto sai da lista do rclone: %j, %s', (lista, destino, tipo) => {
  expect(lerTipoDoRemoto(lista, destino)).toBe(tipo);
});

test('RF39 domingo também manda para semanal/', async () => {
  const db = abrirBanco(':memory:');
  const { rclone, noDrive } = driveFalso();

  await fazerBackup(db, cfg(), DOMINGO_3H, rclone);

  expect(noDrive()).toEqual(['diario/2026-12-20.db', 'semanal/2026-12-20.db']);
});

test('RF39 dia 1 também manda para mensal/', async () => {
  const db = abrirBanco(':memory:');
  const { rclone, noDrive } = driveFalso();

  await fazerBackup(db, cfg(), DIA_1_3H, rclone);

  expect(noDrive()).toEqual(['diario/2027-01-01.db', 'mensal/2027-01-01.db']);
});

test('RF39 guarda 7 diários e apaga o mais velho', () => {
  const oitoDias = ['05', '01', '08', '03', '02', '07', '04', '06'].map((d) => `diario/2026-12-${d}.db`);
  expect(escolherParaApagar(oitoDias, 7)).toEqual(['diario/2026-12-01.db']);
});

test('RF39 o backup apaga as cópias velhas no Drive e não mexe em arquivo que não é dele', async () => {
  const db = abrirBanco(':memory:');
  const seteDias = ['08', '09', '10', '11', '12', '13', '14'].map((d) => `diario/2026-12-${d}.db`);
  const { rclone, noDrive } = driveFalso([...seteDias, 'diario/leia-me.txt']);

  await fazerBackup(db, cfg(), TERCA_3H, rclone);

  expect(noDrive()).toEqual([...seteDias.slice(1), 'diario/2026-12-15.db', 'diario/leia-me.txt']);
});

test('RF39 falha do rclone fica como falhou, com o erro, e não derruba o servidor', async () => {
  const db = abrirBanco(':memory:');
  const { rclone, noDrive } = driveFalso([], 'Failed to copy: googleapi: Error 403: quota');
  const erroNoLog = vi.spyOn(console, 'error').mockImplementation(() => {});

  await expect(fazerBackup(db, cfg(), TERCA_3H, rclone)).resolves.toBeNull();

  expect(noDrive()).toEqual([]);
  const [feita] = execucoesDeBackup(db);
  expect(feita).toMatchObject({ resultado: 'falhou' });
  expect(feita?.erro).toContain('Error 403: quota');
  expect(feita?.fim_em).not.toBeNull();
  expect(erroNoLog).toHaveBeenCalled();
  expect(readdirSync(pastaBackups)).toEqual([]);
  erroNoLog.mockRestore();
});

test('RF39 último backup com mais de 36 horas vira aviso no estado', async () => {
  const agora = new Date('2026-12-16T15:00:00.000Z');
  const { app, db, cookie } = await criarAppDeTeste({ agora: () => agora });
  gravarBackup(db, new Date(agora.getTime() - 37 * HORA), 'ok'); // 15/12 às 02:00 UTC = 14/12 em SP

  const resposta = await pedir(app, 'GET', '/api/v1/estado', { cookie });

  expect(resposta.status).toBe(200);
  expect(await resposta.json()).toEqual({
    ultima_busca: null,
    ultima_revisao: null,
    ultimo_backup: { criado_em: '2026-12-15T02:00:00.000Z', resultado: 'ok' },
    ultima_restauracao: null,
    ia: { situacao: 'pausada', pedidos_hoje: 0, limite_dia: 1000 },
    avisos: [{ tipo: 'backup', mensagem: 'A cópia de segurança não roda desde 14/12.' }],
  });
});

test('RF39 backup de 2 horas atrás não vira aviso', async () => {
  const agora = new Date('2026-12-16T15:00:00.000Z');
  const { app, db, cookie } = await criarAppDeTeste({ agora: () => agora });
  gravarBackup(db, new Date(agora.getTime() - 2 * HORA), 'ok');

  const resposta = await pedir(app, 'GET', '/api/v1/estado', { cookie });

  expect(((await resposta.json()) as { avisos: unknown[] }).avisos).toEqual([]);
});

test('RF39 backup que falhou vira aviso mesmo com uma cópia boa recente', async () => {
  const agora = new Date('2026-12-16T15:00:00.000Z');
  const { app, db, cookie } = await criarAppDeTeste({ agora: () => agora });
  gravarBackup(db, new Date(agora.getTime() - 26 * HORA), 'ok'); // 15/12 às 13:00 UTC = 15/12 em SP
  gravarBackup(db, new Date(agora.getTime() - 2 * HORA), 'falhou');

  const corpo = (await (await pedir(app, 'GET', '/api/v1/estado', { cookie })).json()) as {
    ultimo_backup: { resultado: string };
    avisos: unknown[];
  };

  expect(corpo.ultimo_backup.resultado).toBe('falhou');
  expect(corpo.avisos).toEqual([{ tipo: 'backup', mensagem: 'A cópia de segurança não roda desde 15/12.' }]);
});

test('RF39 sem nenhuma cópia ainda, o estado avisa', async () => {
  const { app, cookie } = await criarAppDeTeste();

  const corpo = await (await pedir(app, 'GET', '/api/v1/estado', { cookie })).json();

  expect(corpo).toEqual({
    ultima_busca: null,
    ultima_revisao: null,
    ultimo_backup: null,
    ultima_restauracao: null,
    ia: { situacao: 'pausada', pedidos_hoje: 0, limite_dia: 1000 },
    avisos: [{ tipo: 'backup', mensagem: 'Ainda não há cópia de segurança.' }],
  });
});

test('RF39 o estado pede sessão', async () => {
  const { app } = await criarAppDeTeste();
  expect((await pedir(app, 'GET', '/api/v1/estado')).status).toBe(401);
});

test('agendador roda às 3h de São Paulo e só uma vez por dia', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  const db = abrirBanco(':memory:');
  const { rclone, noDrive } = driveFalso();
  let agora = new Date('2026-12-15T05:58:00.000Z'); // 02:58 em SP
  const parar = iniciarAgendador(db, { ...cfg(), rclone, pluggy: null }, () => agora);

  agora = new Date('2026-12-15T05:59:00.000Z');
  await vi.advanceTimersByTimeAsync(60_000);
  expect(execucoesDeBackup(db)).toEqual([]);

  agora = TERCA_3H;
  await vi.advanceTimersByTimeAsync(60_000);
  await vi.waitFor(() => expect(execucoesDeBackup(db)[0]?.resultado).toBe('ok'));

  for (const minuto of ['06:01', '06:02', '15:00']) {
    agora = new Date(`2026-12-15T${minuto}:00.000Z`);
    await vi.advanceTimersByTimeAsync(60_000);
  }
  expect(execucoesDeBackup(db)).toHaveLength(1);
  expect(noDrive()).toEqual(['diario/2026-12-15.db']);

  // No dia seguinte, às 3h, roda de novo.
  agora = new Date('2026-12-16T06:00:00.000Z');
  await vi.advanceTimersByTimeAsync(60_000);
  await vi.waitFor(() => expect(execucoesDeBackup(db)).toHaveLength(2));
  parar();
});

test('agendador tenta uma vez só por dia, mesmo quando a cópia falha', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  const db = abrirBanco(':memory:');
  const { rclone } = driveFalso([], 'o Drive não respondeu');
  const erroNoLog = vi.spyOn(console, 'error').mockImplementation(() => {});
  let agora = TERCA_3H;
  const parar = iniciarAgendador(db, { ...cfg(), rclone, pluggy: null }, () => agora);

  await vi.advanceTimersByTimeAsync(60_000);
  await vi.waitFor(() => expect(execucoesDeBackup(db)[0]?.resultado).toBe('falhou'));
  agora = new Date('2026-12-15T06:05:00.000Z');
  await vi.advanceTimersByTimeAsync(5 * 60_000);

  expect(execucoesDeBackup(db)).toHaveLength(1);
  parar();
  erroNoLog.mockRestore();
});

test('agendador fecha como falhou a cópia que ficou rodando quando o servidor caiu', () => {
  const db = abrirBanco(':memory:');
  db.insert(execucao)
    .values({
      criado_em: TERCA_3H.toISOString(),
      rotina: 'backup',
      gatilho: 'agenda',
      inicio_em: TERCA_3H.toISOString(),
      resultado: 'rodando',
    })
    .run();

  const erroNoLog = vi.spyOn(console, 'error').mockImplementation(() => {});

  const parar = iniciarAgendador(db, { ...cfg(), pluggy: null }, () => new Date('2026-12-15T09:00:00.000Z'));
  parar();

  const [presa] = execucoesDeBackup(db);
  expect(presa).toMatchObject({ resultado: 'falhou', fim_em: '2026-12-15T09:00:00.000Z' });
  expect(presa?.erro).toContain('O servidor parou no meio da cópia');
  expect(erroNoLog).toHaveBeenCalled();
  erroNoLog.mockRestore();
});

test('RF39 backup à mão diz onde a cópia foi parar e fica com o gatilho da pessoa', async () => {
  const db = abrirBanco(':memory:');
  const { rclone } = driveFalso();

  const mensagem = await backupNaMao(db, cfg(), TERCA_3H, rclone);

  expect(mensagem).toBe('Cópia de 15/12 enviada para backup:diario/2026-12-15.db.');
  expect(execucoesDeBackup(db)[0]).toMatchObject({ gatilho: 'pessoa', resultado: 'ok' });
});

test('RF39 backup à mão que falha mostra o motivo', async () => {
  const db = abrirBanco(':memory:');
  const { rclone } = driveFalso([], "didn't find section in config file");
  vi.spyOn(console, 'error').mockImplementation(() => {});

  await expect(backupNaMao(db, cfg(), TERCA_3H, rclone)).rejects.toThrow(
    "A cópia falhou: didn't find section in config file",
  );
  vi.restoreAllMocks();
});
