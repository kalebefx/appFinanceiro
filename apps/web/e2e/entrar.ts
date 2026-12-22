// Entrar nos testes de ponta a ponta: a página do Google não abre num teste, então a sessão que o preparar.ts
// abriu no banco temporário entra pelo cookie, igual ao que o servidor grava na volta do Google.
import type { Page } from '@playwright/test';

export async function entrar(page: Page, caminho = '/'): Promise<void> {
  const token = process.env['E2E_SESSAO'];
  if (!token) throw new Error('Falta E2E_SESSAO: o e2e/preparar.ts abre a sessão da rodada.');
  await page.context().addCookies([
    {
      name: 'sessao',
      value: token,
      domain: 'localhost',
      path: '/',
      httpOnly: true,
      secure: true,
      sameSite: 'Strict',
    },
  ]);
  await page.goto(caminho);
}
