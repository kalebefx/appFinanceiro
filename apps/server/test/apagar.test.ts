// O comando de apagar os dados (docs/seguranca-e-operacao.md, bloco 4, item 4). Tudo de mentira: pasta temporária
// criada pelo teste, rclone falso e Pluggy falso.
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { apagarTudo, type ConfigApagar } from '../src/cli/apagar';
import { abrirBanco } from '../src/db/abrir';
import { conexao_pluggy } from '../src/db/schema';
import { rcloneDoSistema, type Rclone } from '../src/rotinas/backup';
import { contaFalsa, criarPluggyFalso, itemFalso } from './pluggy-falso';

const DESTINO = 'backup:';
const COPIAS = ['diario/2026-12-21.db', 'diario/2026-12-22.db', 'semanal/2026-12-20.db'];

let raiz: string;
beforeEach(() => {
  raiz = mkdtempSync(join(tmpdir(), 'appfinanceiro-apagar-'));
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(raiz, { recursive: true, force: true });
});

function driveFalso(tipo = 'crypt') {
  const arquivos = new Set([...COPIAS, 'diario/leia-me.txt'].map((a) => `${DESTINO}${a}`));
  const rclone: Rclone = {
    tipoDoRemoto: () => Promise.resolve(tipo),
    copiar: () => Promise.reject(new Error('o comando de apagar não copia nada')),
    listar: (pasta) =>
      Promise.resolve(
        [...arquivos].filter((a) => a.startsWith(`${pasta}/`)).map((a) => a.slice(pasta.length + 1)),
      ),
    apagar(caminho) {
      arquivos.delete(caminho);
      return Promise.resolve();
    },
  };
  return { rclone, noDrive: () => [...arquivos].map((a) => a.slice(DESTINO.length)).sort() };
}

/** Um servidor parado: o banco com uma conexão ligada e uma desligada, e as cópias locais. */
function preparar(extra: Partial<ConfigApagar> = {}) {
  const caminhoBanco = join(raiz, 'dados', 'financeiro.db');
  const pastaBackups = join(raiz, 'backups');
  mkdirSync(join(raiz, 'dados'));
  mkdirSync(pastaBackups);
  for (const nome of [
    'antes-de-migrar-2026-12-20T10-00-00-000Z.db',
    'restauracao-2026-12-20.db',
    'restauracao-2026-12-20.db-wal',
    '2026-12-21.db',
    'fotos.zip',
  ]) {
    writeFileSync(join(pastaBackups, nome), 'de mentira');
  }

  const db = abrirBanco(caminhoBanco);
  for (const [id, excluido_em] of [
    ['item-a', null],
    ['item-b', '2026-12-20T10:00:00.000Z'],
  ] as const) {
    db.insert(conexao_pluggy)
      .values({
        criado_em: '2026-12-15T10:00:00.000Z',
        item_id_pluggy: id,
        banco_nome: `Banco ${id}`,
        status_pluggy: 'UPDATED',
        data_inicio: '2026-12-01',
        excluido_em,
      })
      .run();
  }
  db.$client.close();

  const deMentira = (id: string) => ({
    item: itemFalso(id, `Banco ${id}`),
    contas: [contaFalsa(`conta-${id}`)],
    documento: null,
  });
  const pluggy = criarPluggyFalso({
    itens: { 'item-a': deMentira('item-a'), 'item-b': deMentira('item-b') },
  });
  const drive = driveFalso();
  const ditos: string[] = [];
  const cfg: ConfigApagar = {
    caminhoBanco,
    pastaBackups,
    rcloneDestino: DESTINO,
    pluggy,
    rclone: drive.rclone,
    dizer: (linha) => ditos.push(linha),
    perguntar: () => Promise.resolve('apagar'),
    ...extra,
  };
  const intacto = () => {
    expect(existsSync(caminhoBanco)).toBe(true);
    expect(readdirSync(pastaBackups)).toHaveLength(5);
  };
  return { cfg, pluggy, drive, texto: () => ditos.join('\n'), intacto };
}

test('apaga as conexões, inclusive a desligada, as cópias do Drive, as locais e o banco', async () => {
  const p = preparar();

  expect(await apagarTudo(p.cfg)).toBe('apagado');

  expect(p.pluggy.chamadas).toEqual(['apagar:item-a', 'apagar:item-b']);
  // O que não é cópia do app fica onde está.
  expect(p.drive.noDrive()).toEqual(['diario/leia-me.txt']);
  expect(readdirSync(p.cfg.pastaBackups)).toEqual(['fotos.zip']);
  expect(readdirSync(join(raiz, 'dados'))).toEqual([]);
  expect(p.texto()).toContain('Pronto. Todos os dados foram apagados.');
  expect(p.texto()).not.toContain('NÃO apagado');
});

test('antes de perguntar, diz o que vai ser apagado e que não tem volta', async () => {
  let antes = '';
  const p = preparar({
    perguntar: () => {
      antes = p.texto();
      return Promise.resolve('');
    },
  });

  await apagarTudo(p.cfg);

  for (const parte of [
    'Não tem volta',
    'Banco item-a, Banco item-b',
    DESTINO,
    p.cfg.pastaBackups,
    p.cfg.caminhoBanco,
  ]) {
    expect(antes).toContain(parte);
  }
});

test.each(['', 'sim', 'APAGAR', 'apagar tudo'])('sem digitar "apagar", nada muda: %j', async (resposta) => {
  const p = preparar({ perguntar: () => Promise.resolve(resposta) });

  expect(await apagarTudo(p.cfg)).toBe('cancelado');

  p.intacto();
  expect(p.pluggy.chamadas).toEqual([]);
  expect(p.drive.noDrive()).toHaveLength(4);
  expect(p.texto()).toContain('Nada foi apagado.');
});

test('com o servidor no ar, para antes de perguntar', async () => {
  const perguntar = vi.fn(() => Promise.resolve('apagar'));
  const p = preparar({ perguntar });
  const servidor = abrirBanco(p.cfg.caminhoBanco);
  try {
    await expect(apagarTudo(p.cfg)).rejects.toThrow('Pare o servidor antes');
  } finally {
    servidor.$client.close();
  }

  p.intacto();
  expect(perguntar).not.toHaveBeenCalled();
  expect(p.pluggy.chamadas).toEqual([]);
});

test('sem o banco no caminho do .env, não apaga nada', async () => {
  const p = preparar();

  await expect(apagarTudo({ ...p.cfg, caminhoBanco: join(raiz, 'outro.db') })).rejects.toThrow(
    'Não achei o banco',
  );

  p.intacto();
  expect(existsSync(join(raiz, 'outro.db'))).toBe(false);
});

test('Pluggy fora: o Drive é apagado, o banco fica, e rodar de novo termina', async () => {
  const p = preparar();
  p.pluggy.cenario.fora = true;

  expect(await apagarTudo(p.cfg)).toBe('incompleto');

  p.intacto();
  expect(p.drive.noDrive()).toEqual(['diario/leia-me.txt']);
  expect(p.texto()).toContain('NÃO apagado: a conexão Banco item-a na Pluggy.');
  expect(p.texto()).toContain('Apagado: as cópias do Drive em backup:diario (arquivos: 2).');
  expect(p.texto()).toContain(`NÃO apagado: o banco de dados (${p.cfg.caminhoBanco})`);

  p.pluggy.cenario.fora = false;
  expect(await apagarTudo(p.cfg)).toBe('apagado');
  expect(existsSync(p.cfg.caminhoBanco)).toBe(false);
});

test('conexão que a Pluggy já não tem não trava o resto', async () => {
  const p = preparar();
  delete p.pluggy.cenario.itens['item-b'];

  expect(await apagarTudo(p.cfg)).toBe('apagado');

  expect(p.texto()).toContain('Banco item-b na Pluggy (já não existia para essas chaves)');
});

test('sem as chaves da Pluggy e com banco ligado, diz que a conexão ficou', async () => {
  const p = preparar({ pluggy: null });

  expect(await apagarTudo(p.cfg)).toBe('incompleto');

  p.intacto();
  expect(p.texto()).toContain('faltam as chaves da Pluggy no .env');
});

test('cópia que o Drive não apaga: tenta as outras, conta as que ficaram e segura o banco', async () => {
  const p = preparar();
  const { apagar } = p.cfg.rclone;
  p.cfg.rclone.apagar = (caminho) =>
    caminho.endsWith('2026-12-21.db') ? Promise.reject(new Error('Error 403: quota')) : apagar(caminho);

  expect(await apagarTudo(p.cfg)).toBe('incompleto');

  p.intacto();
  expect(p.drive.noDrive()).toEqual(['diario/2026-12-21.db', 'diario/leia-me.txt']);
  expect(p.texto()).toContain(
    'NÃO apagado: as cópias do Drive em backup:diario. Motivo: ficaram 1 de 2. Error 403: quota',
  );
});

test('destino que não é o remoto do backup: nada é apagado nele', async () => {
  const outro = driveFalso('drive');
  const p = preparar({ rclone: outro.rclone });

  expect(await apagarTudo(p.cfg)).toBe('incompleto');

  p.intacto();
  expect(outro.noDrive()).toHaveLength(4);
});

// Um "rclone" de mentira no PATH, para conferir os argumentos: precisa de um script que o Linux (e o CI) executa.
test.skipIf(process.platform === 'win32')(
  'o rclone apaga sem passar pela lixeira, e pasta que não existe é pasta vazia',
  async () => {
    const chamadas = join(raiz, 'chamadas.txt');
    const falso = join(raiz, 'rclone');
    writeFileSync(
      falso,
      `#!/bin/sh\necho "$@" >> "${chamadas}"\ncase "$*" in\n  *mensal*) exit 3 ;;\n  *quebrada*) exit 1 ;;\nesac\n`,
    );
    chmodSync(falso, 0o755);
    vi.stubEnv('PATH', `${raiz}:${process.env['PATH']}`);

    const rclone = rcloneDoSistema({ semLixeira: true });
    expect(await rclone.listar('backup:mensal')).toEqual([]);
    await expect(rclone.listar('backup:quebrada')).rejects.toThrow('rclone lsf falhou');
    await rclone.apagar('backup:diario/2026-12-21.db');
    await rcloneDoSistema().apagar('backup:diario/2026-12-22.db');

    expect(readFileSync(chamadas, 'utf8').trim().split('\n').slice(2)).toEqual([
      'deletefile --drive-use-trash=false backup:diario/2026-12-21.db',
      'deletefile backup:diario/2026-12-22.db',
    ]);
  },
);
