// Apaga todos os dados da pessoa, pelo terminal do servidor (docs/seguranca-e-operacao.md, bloco 4, item 4;
// infra/LEIA-ME.md, passo 10): as conexões na Pluggy, as cópias no Drive e, por último, as cópias locais e o banco.
// Não tem volta. Só age com o servidor parado e depois de a pessoa digitar "apagar".
//
// No servidor: sudo -u appfinanceiro -H node dist/apagar.js --env /opt/appfinanceiro/.env
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import Database from 'better-sqlite3';
import { criarClientePluggy, type ClientePluggy } from '../banco/cliente';
import { lerEnv } from '../env';
import {
  apagarArquivoDoBanco,
  juntar,
  motivoDoErro,
  NOME_DA_COPIA,
  PASTAS,
  rcloneDoSistema,
  type Rclone,
} from '../rotinas/backup';

const PALAVRA = 'apagar';

/** O que o app grava em `PASTA_BACKUPS`: a cópia do dia, a do teste de restauração e a de antes de migrar. */
const COPIA_LOCAL =
  /^(?:\d{4}-\d{2}-\d{2}|restauracao-\d{4}-\d{2}-\d{2}|antes-de-migrar-[\dTZ-]+)\.db(?:-wal|-shm|-journal)?$/;

export interface ConfigApagar {
  caminhoBanco: string;
  pastaBackups: string;
  rcloneDestino: string;
  /** `null`: sem as chaves da Pluggy no .env. */
  pluggy: Pick<ClientePluggy, 'apagarItem'> | null;
  rclone: Rclone;
  /** Mostra uma linha no terminal. */
  dizer: (linha: string) => void;
  /** Faz a pergunta e devolve o que a pessoa digitou. */
  perguntar: (pergunta: string) => Promise<string>;
}

interface Conexao {
  item_id_pluggy: string;
  banco_nome: string;
}

/**
 * Uma parte que falha não impede as outras, mas segura o banco: os ids das conexões estão nele, e com ele a pessoa
 * roda o comando de novo.
 */
export async function apagarTudo(cfg: ConfigApagar): Promise<'apagado' | 'cancelado' | 'incompleto'> {
  const { dizer } = cfg;
  if (!existsSync(cfg.caminhoBanco)) {
    throw new Error(`Não achei o banco em ${cfg.caminhoBanco}. Nada foi apagado.`);
  }
  const sqlite = abrirSozinho(cfg.caminhoBanco);
  try {
    // As desligadas também: desligar no app não apaga a conexão na Pluggy.
    const conexoes = sqlite
      .prepare('SELECT item_id_pluggy, banco_nome FROM conexao_pluggy ORDER BY id')
      .all() as Conexao[];

    avisar(cfg, conexoes);
    if ((await cfg.perguntar(`Para apagar tudo, digite ${PALAVRA}: `)).trim() !== PALAVRA) {
      dizer('Nada foi apagado.');
      return 'cancelado';
    }

    const naPluggy = await apagarConexoes(cfg, conexoes);
    const noDrive = await apagarCopiasDoDrive(cfg);
    const oQueFalta = `o banco de dados (${cfg.caminhoBanco}) e as cópias em ${cfg.pastaBackups}`;
    if (!naPluggy || !noDrive) {
      dizer(`NÃO apagado: ${oQueFalta}. Ficaram para você resolver o que falhou e rodar o comando de novo.`);
      return 'incompleto';
    }

    const noServidor = await tentar(dizer, `as cópias em ${cfg.pastaBackups}`, () => {
      const copias = existsSync(cfg.pastaBackups)
        ? readdirSync(cfg.pastaBackups).filter((nome) => COPIA_LOCAL.test(nome))
        : [];
      for (const copia of copias) rmSync(join(cfg.pastaBackups, copia));
      return `as cópias em ${cfg.pastaBackups} (arquivos: ${copias.length})`;
    });
    if (!noServidor) {
      dizer(`NÃO apagado: o banco de dados (${cfg.caminhoBanco}). Resolva o que falhou e rode de novo.`);
      return 'incompleto';
    }
    sqlite.close();
    const oBanco = `o banco de dados (${cfg.caminhoBanco})`;
    const foi = await tentar(dizer, oBanco, () => {
      apagarArquivoDoBanco(cfg.caminhoBanco);
      return oBanco;
    });
    if (!foi) return 'incompleto';
    dizer('Pronto. Todos os dados foram apagados.');
    return 'apagado';
  } finally {
    sqlite.close();
  }
}

/**
 * Abre o banco só para este comando. Com o servidor no ar, ele seguiria gravando no arquivo apagado e mandaria outra
 * cópia para o Drive às 3h. Sair do WAL falha se mais alguém tem o banco aberto, e a trava impede que alguém o abra.
 */
function abrirSozinho(caminho: string): Database.Database {
  const sqlite = new Database(caminho, { fileMustExist: true, timeout: 1000 });
  try {
    sqlite.pragma('journal_mode = DELETE');
    sqlite.exec('BEGIN EXCLUSIVE');
    return sqlite;
  } catch (erro) {
    sqlite.close();
    if ((erro as { code?: unknown }).code !== 'SQLITE_BUSY') throw erro;
    throw new Error(
      'O banco está em uso. Pare o servidor antes (sudo systemctl stop appfinanceiro) e rode de novo. Nada foi apagado.',
      { cause: erro },
    );
  }
}

function avisar(cfg: ConfigApagar, conexoes: Conexao[]): void {
  const bancos = conexoes.map((c) => c.banco_nome).join(', ') || 'nenhuma';
  for (const linha of [
    'Isto apaga todos os seus dados do appFinanceiro. Não tem volta: nem o Desfazer nem uma cópia trazem de novo.',
    '',
    'Vai ser apagado:',
    `- As conexões com o banco na Pluggy: ${bancos}.`,
    `- As cópias de segurança no Drive, em ${cfg.rcloneDestino} (${PASTAS.join(', ')}).`,
    `- As cópias em ${cfg.pastaBackups}.`,
    `- O banco de dados, em ${cfg.caminhoBanco}: lançamentos, cadastros, conversas e sessões.`,
    '',
    'Não é apagado por aqui: o .env, a configuração do rclone, a autorização dada no Meu Pluggy (meu.pluggy.ai) e as',
    'cópias antigas que já estavam na lixeira do Drive, onde ficam até 30 dias.',
    '',
  ]) {
    cfg.dizer(linha);
  }
}

/** Roda uma parte e diz o que aconteceu com ela. `apagar` devolve o que foi apagado, com a contagem. */
async function tentar(
  dizer: ConfigApagar['dizer'],
  oQue: string,
  apagar: () => string | Promise<string>,
): Promise<boolean> {
  try {
    dizer(`Apagado: ${await apagar()}.`);
    return true;
  } catch (erro) {
    dizer(`NÃO apagado: ${oQue}. Motivo: ${motivoDoErro(erro)}`);
    return false;
  }
}

async function apagarConexoes({ pluggy, dizer }: ConfigApagar, conexoes: Conexao[]): Promise<boolean> {
  let tudo = true;
  for (const { item_id_pluggy, banco_nome } of conexoes) {
    const oQue = `a conexão ${banco_nome} na Pluggy`;
    const foi = await tentar(dizer, oQue, async () => {
      if (!pluggy) throw new Error('faltam as chaves da Pluggy no .env.');
      return (await pluggy.apagarItem(item_id_pluggy)) ? oQue : `${oQue} (já não existia para essas chaves)`;
    });
    tudo &&= foi;
  }
  return tudo;
}

async function apagarCopiasDoDrive({ rclone, rcloneDestino, dizer }: ConfigApagar): Promise<boolean> {
  let tudo = true;
  for (const nome of PASTAS) {
    const pasta = juntar(rcloneDestino, nome);
    const foi = await tentar(dizer, `as cópias do Drive em ${pasta}`, async () => {
      // Num destino trocado, a pasta não existiria, e "nenhuma cópia" pareceria certo.
      if ((await rclone.tipoDoRemoto(rcloneDestino)) !== 'crypt') {
        throw new Error('o RCLONE_DESTINO do .env não é o remoto "crypt" do backup.');
      }
      const copias = (await rclone.listar(pasta)).filter((arquivo) => NOME_DA_COPIA.test(arquivo));
      const falhas: unknown[] = [];
      for (const copia of copias) {
        await rclone.apagar(`${pasta}/${copia}`).catch((erro: unknown) => falhas.push(erro));
      }
      if (falhas.length > 0) {
        throw new Error(`ficaram ${falhas.length} de ${copias.length}. ${motivoDoErro(falhas[0])}`);
      }
      return `as cópias do Drive em ${pasta} (arquivos: ${copias.length})`;
    });
    tudo &&= foi;
  }
  return tudo;
}

/** Ctrl+C ou Ctrl+D na pergunta vale como resposta vazia: nada é apagado. */
function perguntarNoTerminal(pergunta: string): Promise<string> {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((responder) => {
    terminal.once('close', () => responder(''));
    terminal.question(pergunta, (resposta) => {
      responder(resposta);
      terminal.close();
    });
  });
}

async function principal(): Promise<void> {
  const [opcao, arquivoEnv, ...resto] = process.argv.slice(2);
  if (opcao !== '--env' || !arquivoEnv || resto.length > 0) {
    throw new Error('Use: node dist/apagar.js --env <caminho do .env>');
  }
  if (!existsSync(arquivoEnv)) throw new Error(`Não achei o arquivo ${arquivoEnv}.`);
  if (!process.stdin.isTTY) {
    throw new Error('Rode num terminal: este comando só age depois de você digitar a confirmação.');
  }
  process.loadEnvFile(arquivoEnv);
  const env = lerEnv(process.env);

  const resultado = await apagarTudo({
    caminhoBanco: env.CAMINHO_BANCO,
    pastaBackups: env.PASTA_BACKUPS,
    rcloneDestino: env.RCLONE_DESTINO,
    pluggy: env.pluggy ? criarClientePluggy(env.pluggy) : null,
    rclone: rcloneDoSistema({ semLixeira: true }),
    dizer: (linha) => console.log(linha),
    perguntar: perguntarNoTerminal,
  });
  if (resultado === 'incompleto') process.exitCode = 1;
}

if (import.meta.main) {
  principal().catch((erro: unknown) => {
    console.error(erro instanceof Error ? erro.message : erro);
    process.exitCode = 1;
  });
}
