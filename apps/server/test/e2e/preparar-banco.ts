// Prepara o banco do teste de ponta a ponta (apps/web/e2e): cria o arquivo, roda as migrações, abre uma sessão e
// escreve o token dela na saída. O login de verdade passa pela página do Google, que um teste não abre: aqui a
// sessão nasce direto no banco, e os specs entram pondo o cookie.
//
// Só para teste, sem nenhum caminho disso no servidor: fica em test/ (fora do build), só aceita um banco dentro
// da pasta temporária do sistema, e o token é sorteado a cada rodada.
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { abrirSessao } from '../../src/auth/sessao';
import { abrirBanco } from '../../src/db/abrir';

/** O banco do teste de ponta a ponta só vale dentro da pasta temporária do sistema: nunca o banco de verdade. */
export function exigirPastaTemporaria(caminho: string): void {
  const dentro = relative(resolve(tmpdir()), resolve(caminho));
  if (dentro === '' || dentro.startsWith('..') || isAbsolute(dentro)) {
    throw new Error('O banco do teste de ponta a ponta precisa ficar na pasta temporária do sistema.');
  }
}

/** Cria o banco com uma sessão aberta e devolve o token dela, que vai no cookie `sessao`. */
export function prepararBancoDeTeste(caminho: string): string {
  exigirPastaTemporaria(caminho);
  mkdirSync(dirname(caminho), { recursive: true });
  const db = abrirBanco(caminho);
  try {
    return abrirSessao(db, new Date(), 'e2e');
  } finally {
    db.$client.close();
  }
}

if (import.meta.main) {
  const [caminho] = process.argv.slice(2);
  try {
    if (!caminho) throw new Error('Use: tsx test/e2e/preparar-banco.ts <caminho do banco>');
    // Só o token na saída: é o que o apps/web/e2e/preparar.ts lê.
    process.stdout.write(prepararBancoDeTeste(caminho));
  } catch (erro) {
    console.error(erro instanceof Error ? erro.message : erro);
    process.exitCode = 1;
  }
}
