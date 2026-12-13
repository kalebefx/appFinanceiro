// Cria ou troca a senha do app pelo terminal do servidor (docs/api.md, bloco 2;
// docs/seguranca-e-operacao.md, bloco 1, item 1). A senha é lida sem aparecer na tela e nunca
// vai por argumento, para não ficar no histórico do terminal. Trocar a senha fecha todas as sessões.
//
// No PC:       pnpm --filter @appfinanceiro/server senha            (lê o .env da raiz do repositório)
// No servidor: sudo -u appfinanceiro node dist/definir-senha.js --env /opt/appfinanceiro/.env
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { TAMANHO_MINIMO_SENHA, gerarHashSenha } from '../auth/senha';
import { trocarSenha } from '../auth/sessao';
import { abrirBanco } from '../db/abrir';
import { lerEnv } from '../env';

export function lerArgumentos(argumentos: string[]): { arquivoEnv: string | undefined } {
  const [primeiro, segundo, ...resto] = argumentos;
  if (primeiro === undefined) return { arquivoEnv: undefined };
  if (primeiro !== '--env') {
    throw new Error('A senha não vai por argumento. Rode sem ela: o comando pergunta a senha sem mostrar.');
  }
  if (!segundo || resto.length > 0) throw new Error('Use --env <caminho do .env>, e nada mais.');
  return { arquivoEnv: segundo };
}

/** Lê uma linha do terminal sem mostrar o que é digitado. Ctrl+C ou Ctrl+D cancelam. */
function lerEscondido(pergunta: string): Promise<string> {
  const entrada = process.stdin;
  return new Promise((aceitar, recusar) => {
    let texto = '';
    const terminar = () => {
      entrada.off('data', aoDigitar);
      entrada.setRawMode(false);
      entrada.pause();
      process.stdout.write('\n');
    };
    const aoDigitar = (pedaco: string) => {
      for (const letra of pedaco) {
        if (letra === '\r' || letra === '\n') {
          terminar();
          aceitar(texto);
          return;
        }
        if (letra === '\u0003' || letra === '\u0004') {
          terminar();
          recusar(new Error('Cancelado. Nada foi mudado.'));
          return;
        }
        if (letra === '\u007f' || letra === '\b') texto = [...texto].slice(0, -1).join('');
        else if (letra >= ' ') texto += letra;
      }
    };
    process.stdout.write(pergunta);
    entrada.setEncoding('utf8');
    entrada.setRawMode(true);
    entrada.resume();
    entrada.on('data', aoDigitar);
  });
}

async function principal(): Promise<void> {
  const { arquivoEnv } = lerArgumentos(process.argv.slice(2));
  const caminhoEnv = arquivoEnv ?? resolve(process.cwd(), '../../.env');
  if (arquivoEnv && !existsSync(arquivoEnv)) throw new Error(`Não achei o arquivo ${arquivoEnv}.`);
  if (existsSync(caminhoEnv)) process.loadEnvFile(caminhoEnv);
  const env = lerEnv(process.env);

  if (!process.stdin.isTTY) {
    throw new Error(
      'Rode este comando direto num terminal: a senha é digitada, sem passar por arquivo ou pipe.',
    );
  }

  const senha = await lerEscondido('Senha nova (pelo menos 12 caracteres, vale uma frase): ');
  if ([...senha].length < TAMANHO_MINIMO_SENHA) {
    throw new Error(`A senha precisa de pelo menos ${TAMANHO_MINIMO_SENHA} caracteres. Nada foi mudado.`);
  }
  if ((await lerEscondido('Repita a senha: ')) !== senha) {
    throw new Error('As duas senhas não são iguais. Nada foi mudado.');
  }
  const hash = await gerarHashSenha(senha);

  mkdirSync(dirname(env.CAMINHO_BANCO), { recursive: true });
  const db = abrirBanco(env.CAMINHO_BANCO, { pastaBackups: env.PASTA_BACKUPS });
  try {
    trocarSenha(db, hash, null);
  } finally {
    db.$client.close();
  }
  console.log('Senha gravada. As sessões abertas foram fechadas: entre de novo nos aparelhos.');
}

if (import.meta.main) {
  principal().catch((erro: unknown) => {
    console.error(erro instanceof Error ? erro.message : erro);
    process.exitCode = 1;
  });
}
