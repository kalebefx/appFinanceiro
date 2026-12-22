// Antes do Playwright: cria o banco temporário do teste (o mesmo CAMINHO_BANCO que o playwright.config.ts passa ao
// servidor) com uma sessão aberta, de token sorteado nesta rodada. Nenhuma conta real, nada fica no repositório.
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';

export default function preparar(): void {
  const caminho = process.env['E2E_BANCO'];
  if (!caminho) throw new Error('Falta E2E_BANCO: o playwright.config.ts deveria ter definido.');
  const token = execFileSync(process.execPath, ['--import', 'tsx', 'test/e2e/preparar-banco.ts', caminho], {
    cwd: resolve(import.meta.dirname, '../../server'),
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  }).trim();
  if (!token) throw new Error('O banco do teste não devolveu a sessão.');
  // Os testes leem daqui; o processo dos testes herda o ambiente deste.
  process.env['E2E_SESSAO'] = token;
}
