// Backup diário criptografado no Google Drive (RF39; docs/seguranca-e-operacao.md, bloco 2).
// A cópia sai do próprio SQLite (fica certa com o app rodando) e vai pelo rclone para um remoto
// "crypt": quem criptografa é o rclone, com a senha que ele lê do .env (RCLONE_CONFIG_BACKUP_PASSWORD).
import { execFile } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { hojeEmSaoPaulo } from '@appfinanceiro/core';
import Database from 'better-sqlite3';
import { and, eq } from 'drizzle-orm';
import type { Banco } from '../db/abrir';
import { execucao } from '../db/schema';

/** O que o backup usa do rclone. A real chama o binário; os testes usam um Drive de mentira. */
export type Rclone = {
  /** O tipo do remoto do destino ("crypt", "drive"...), ou `null` se o destino não é um remoto que o rclone conhece. */
  tipoDoRemoto(destino: string): Promise<string | null>;
  copiar(origem: string, destino: string): Promise<void>;
  /** Os nomes dos arquivos dentro da pasta (sem o caminho da pasta). */
  listar(pasta: string): Promise<string[]>;
  apagar(caminho: string): Promise<void>;
};

export interface ConfigBackup {
  /** Pasta local onde a cópia fica só até subir para o Drive. */
  pastaBackups: string;
  /** O remoto "crypt" do rclone, ex.: "backup:". */
  rcloneDestino: string;
  /** Quem pediu: o agendador (padrão) ou a pessoa, pelo comando no servidor. */
  gatilho?: 'agenda' | 'pessoa';
}

// Quantas cópias ficam em cada pasta (bloco 2, item 1). As mais velhas são apagadas.
const MANTER = { diario: 7, semanal: 4, mensal: 12 } as const;
type Pasta = keyof typeof MANTER;
export const PASTAS = Object.keys(MANTER) as Pasta[];

// Só os arquivos com o nome que o backup dá entram na conta; o resto da pasta não é tocado.
export const NOME_DA_COPIA = /^\d{4}-\d{2}-\d{2}\.db$/;

// O erro guardado na execução e mostrado no log: o fim da mensagem, que é onde o rclone diz o motivo.
const TAMANHO_DO_ERRO = 500;

/** Os mais velhos além dos `manter` mais novos. O nome é a data, então a ordem do nome é a da data. */
export function escolherParaApagar(arquivos: string[], manter: number): string[] {
  const copias = arquivos.filter((a) => NOME_DA_COPIA.test(a.split('/').pop() ?? '')).sort();
  return copias.slice(0, Math.max(0, copias.length - manter));
}

/** Linhas por tabela. */
export type Contagens = Record<string, number>;

/** A cópia boa do dia: o caminho no Drive e as contagens lidas do arquivo que subiu. */
export interface CopiaFeita {
  arquivo: string;
  contagens: Contagens;
}

/**
 * Faz a cópia do dia: grava a execução, copia o SQLite, manda para `diario/` (e `semanal/` no
 * domingo, `mensal/` no dia 1), apaga as velhas e fecha a execução com `ok` ou `falhou` + erro.
 * Uma falha não sobe: fica na execução e no log, vira aviso no `GET /api/v1/estado`, e a função devolve `null`.
 * Dando certo, devolve a cópia, para o teste de restauração comparar com o que descer do Drive.
 */
export async function fazerBackup(
  db: Banco,
  cfg: ConfigBackup,
  agora: Date,
  rclone: Rclone = rcloneDoSistema(),
): Promise<CopiaFeita | null> {
  const dia = hojeEmSaoPaulo(agora);
  const id = abrirExecucao(db, cfg.gatilho ?? 'agenda', agora);
  const local = join(cfg.pastaBackups, `${dia}.db`);

  try {
    await exigirCriptografia(cfg.rcloneDestino, rclone);
    mkdirSync(cfg.pastaBackups, { recursive: true });
    apagarArquivoDoBanco(local);
    await db.$client.backup(local);
    const contagens = contarLinhas(local);

    const pastas = pastasDoDia(dia);
    for (const pasta of pastas) {
      await rclone.copiar(local, juntar(cfg.rcloneDestino, `${pasta}/${dia}.db`));
    }
    for (const pasta of pastas) {
      const nomes = await rclone.listar(juntar(cfg.rcloneDestino, pasta));
      const velhas = escolherParaApagar(
        nomes.map((nome) => `${pasta}/${nome}`),
        MANTER[pasta],
      );
      for (const velha of velhas) await rclone.apagar(juntar(cfg.rcloneDestino, velha));
    }
    fecharExecucao(db, id, null);
    return { arquivo: juntar(cfg.rcloneDestino, `diario/${dia}.db`), contagens };
  } catch (erro) {
    const motivo = motivoDoErro(erro);
    console.error(`Backup de ${dia} falhou: ${motivo}`);
    fecharExecucao(db, id, motivo);
    return null;
  } finally {
    apagarArquivoDoBanco(local);
  }
}

/**
 * Quem criptografa é o remoto `crypt` do rclone: com o `RCLONE_DESTINO` apontando para outro, a cópia subiria aberta e
 * "daria certo". Conferido a cada cópia, porque a configuração do rclone muda por fora do app.
 */
async function exigirCriptografia(destino: string, rclone: Rclone): Promise<void> {
  const tipo = await rclone.tipoDoRemoto(destino);
  if (tipo === 'crypt') return;
  const qual = tipo === null ? 'o rclone não conhece esse remoto' : `o tipo dele no rclone é "${tipo}"`;
  throw new Error(
    `O destino do backup não criptografa (${qual}), e nada foi enviado. Confira o RCLONE_DESTINO no .env: ele tem de apontar para o remoto "crypt" (infra/LEIA-ME.md, passo 8).`,
  );
}

/** Lê o tipo na saída do `rclone listremotes --long`: uma linha por remoto, com o nome, o tipo e a descrição. */
export function lerTipoDoRemoto(lista: string, destino: string): string | null {
  const nome = /^[^:/\\]+:/.exec(destino)?.[0];
  const linha = lista.split('\n').find((l) => nome !== undefined && l.startsWith(nome));
  return (nome && linha?.slice(nome.length).trim().split(/\s+/)[0]) || null;
}

/** Conta as linhas de cada tabela do arquivo, aberto só para ler. */
export function contarLinhas(caminho: string): Contagens {
  const sqlite = new Database(caminho, { readonly: true, fileMustExist: true });
  try {
    const tabelas = sqlite
      .prepare(
        `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`,
      )
      .pluck()
      .all() as string[];
    const contagens: Contagens = {};
    for (const tabela of tabelas) {
      contagens[tabela] = sqlite.prepare(`SELECT count(*) FROM "${tabela}"`).pluck().get() as number;
    }
    return contagens;
  } finally {
    sqlite.close();
  }
}

/** Apaga o arquivo e o `-wal` e o `-shm` que abrir uma cópia em WAL pode deixar ao lado. */
export function apagarArquivoDoBanco(caminho: string): void {
  for (const sufixo of ['', '-wal', '-shm']) rmSync(`${caminho}${sufixo}`, { force: true });
}

/** O motivo que vai para a execução e para o log (ver `TAMANHO_DO_ERRO`). */
export function motivoDoErro(erro: unknown): string {
  const motivo = (erro instanceof Error ? erro.message : String(erro)).trim().slice(-TAMANHO_DO_ERRO);
  return motivo || 'erro sem mensagem';
}

function abrirExecucao(db: Banco, gatilho: 'agenda' | 'pessoa', agora: Date): number {
  const rodando = db
    .select({ id: execucao.id })
    .from(execucao)
    .where(and(eq(execucao.rotina, 'backup'), eq(execucao.resultado, 'rodando')))
    .get();
  if (rodando) throw new Error('Já tem uma cópia de segurança rodando. Espere ela terminar.');

  const inicio = agora.toISOString();
  return db
    .insert(execucao)
    .values({ criado_em: inicio, rotina: 'backup', gatilho, inicio_em: inicio, resultado: 'rodando' })
    .returning({ id: execucao.id })
    .get().id;
}

export function fecharExecucao(db: Banco, id: number, erro: string | null): void {
  db.update(execucao)
    .set({ resultado: erro === null ? 'ok' : 'falhou', erro, fim_em: new Date().toISOString() })
    .where(eq(execucao.id, id))
    .run();
}

function pastasDoDia(dia: string): Pasta[] {
  const pastas: Pasta[] = ['diario'];
  if (new Date(`${dia}T12:00:00Z`).getUTCDay() === 0) pastas.push('semanal');
  if (dia.endsWith('-01')) pastas.push('mensal');
  return pastas;
}

/** "backup:" + "diario" → "backup:diario"; "backup:app" + "diario" → "backup:app/diario". */
export function juntar(destino: string, caminho: string): string {
  return destino.endsWith(':') || destino.endsWith('/') ? `${destino}${caminho}` : `${destino}/${caminho}`;
}

const executar = promisify(execFile);

/**
 * O rclone de verdade. Ele acha a configuração no lugar padrão do usuário que roda o app
 * (`~/.config/rclone/rclone.conf`) e a senha do remoto "backup" no ambiente. Nada de segredo vai
 * na linha do comando. `semLixeira`: o que for apagado some de vez, em vez de ficar 30 dias na lixeira do Drive.
 */
export function rcloneDoSistema({ semLixeira = false } = {}): Rclone {
  const rodar = async (argumentos: string[]): Promise<string> => {
    try {
      const { stdout } = await executar('rclone', argumentos, {
        timeout: 10 * 60 * 1000,
        maxBuffer: 10 * 1024 * 1024,
      });
      return stdout;
    } catch (erro) {
      throw new Error(`rclone ${argumentos[0]} falhou: ${motivoDoRclone(erro)}`, { cause: erro });
    }
  };
  return {
    async tipoDoRemoto(destino) {
      // O `listremotes` mostra só o nome e o tipo; o `config show` mostraria a chave do Drive.
      return lerTipoDoRemoto(await rodar(['listremotes', '--long']), destino);
    },
    async copiar(origem, destino) {
      await rodar(['copyto', origem, destino]);
    },
    async listar(pasta) {
      const saida = await rodar(['lsf', '--files-only', pasta]).catch((erro: unknown) => {
        if (pastaNaoExiste(erro)) return '';
        throw erro;
      });
      return saida
        .split('\n')
        .map((linha) => linha.trim())
        .filter(Boolean);
    },
    async apagar(caminho) {
      await rodar(['deletefile', ...(semLixeira ? ['--drive-use-trash=false'] : []), caminho]);
    },
  };
}

/** O rclone sai com 3 quando a pasta não existe: sem um domingo ainda, não há `semanal/`. */
function pastaNaoExiste(erro: unknown): boolean {
  return erro instanceof Error && (erro.cause as { code?: unknown } | undefined)?.code === 3;
}

function motivoDoRclone(erro: unknown): string {
  const falha = erro as { code?: unknown; killed?: boolean; stderr?: string; message?: string };
  if (falha.code === 'ENOENT') return 'o rclone não está instalado neste servidor.';
  if (falha.killed) return 'passou de 10 minutos e foi parado.';
  return (falha.stderr?.trim() || falha.message || 'erro sem mensagem').slice(-TAMANHO_DO_ERRO);
}
