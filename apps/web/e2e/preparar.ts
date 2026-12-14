// Antes do Playwright: sorteia a senha desta rodada e grava no banco temporário do teste (o mesmo
// CAMINHO_BANCO que o playwright.config.ts passa ao servidor). Nenhuma senha real, nada fica no repositório.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';

export default function preparar(): void {
  const caminho = process.env['E2E_BANCO'];
  if (!caminho) throw new Error('Falta E2E_BANCO: o playwright.config.ts deveria ter definido.');
  const senha = `e2e-${randomUUID()}`;
  execFileSync(process.execPath, ['--import', 'tsx', 'test/e2e/preparar-banco.ts', caminho], {
    cwd: resolve(import.meta.dirname, '../../server'),
    env: { ...process.env, E2E_SENHA: senha },
    stdio: 'inherit',
  });
  // Os testes leem daqui; o processo dos testes herda o ambiente deste.
  process.env['E2E_SENHA'] = senha;
}
