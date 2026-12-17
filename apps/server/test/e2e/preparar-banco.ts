// Prepara o banco do teste de ponta a ponta (apps/web/e2e): cria o arquivo, roda as migrações e grava a
// senha que vem em E2E_SENHA. É o que o `pnpm senha` faz, sem terminal, para o Playwright rodar no CI.
//
// Só para teste: fica em test/ (fora do build que vai para o servidor), só aceita um banco dentro da pasta
// temporária do sistema e a senha é sorteada a cada rodada pelo próprio Playwright (apps/web/e2e/preparar.ts).
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { TAMANHO_MINIMO_SENHA, gerarHashSenha } from '../../src/auth/senha';
import { trocarSenha } from '../../src/auth/sessao';
import { abrirBanco } from '../../src/db/abrir';

/** O banco do teste de ponta a ponta só vale dentro da pasta temporária do sistema: nunca o banco de verdade. */
export function exigirPastaTemporaria(caminho: string): void {
  const dentro = relative(resolve(tmpdir()), resolve(caminho));
  if (dentro === '' || dentro.startsWith('..') || isAbsolute(dentro)) {
    throw new Error('O banco do teste de ponta a ponta precisa ficar na pasta temporária do sistema.');
  }
}

export async function prepararBancoDeTeste(caminho: string, senha: string): Promise<void> {
  exigirPastaTemporaria(caminho);
  if ([...senha].length < TAMANHO_MINIMO_SENHA) {
    throw new Error(`A senha do teste precisa de pelo menos ${TAMANHO_MINIMO_SENHA} caracteres.`);
  }
  mkdirSync(dirname(caminho), { recursive: true });
  const db = abrirBanco(caminho);
  try {
    trocarSenha(db, await gerarHashSenha(senha), null);
  } finally {
    db.$client.close();
  }
}

if (import.meta.main) {
  const [caminho] = process.argv.slice(2);
  const senha = process.env['E2E_SENHA'];
  if (!caminho || !senha) {
    console.error('Use: E2E_SENHA=<senha> tsx test/e2e/preparar-banco.ts <caminho do banco>');
    process.exitCode = 1;
  } else {
    prepararBancoDeTeste(caminho, senha).catch((erro: unknown) => {
      console.error(erro instanceof Error ? erro.message : erro);
      process.exitCode = 1;
    });
  }
}
