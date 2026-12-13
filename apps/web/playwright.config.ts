// Playwright: os fluxos da S01 com o servidor real, no tamanho de celular.
// Ainda fora do CI: liga quando as Tarefas 6 a 8 (as rotas) estiverem na main.
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    ...devices['Pixel 7'],
    baseURL: 'http://localhost:5173',
    trace: 'retain-on-failure',
  },
  // Sobe a tela e o servidor juntos (o mesmo `pnpm dev` da raiz), com um banco novo em pasta temporária.
  // A senha do teste vem de E2E_SENHA; como ela é criada no banco depende da Tarefa 6.
  webServer: {
    command: 'pnpm --dir ../.. dev',
    url: 'http://localhost:5173',
    reuseExistingServer: !process.env.CI,
    env: {
      PORTA: '3000',
      CAMINHO_BANCO: join(tmpdir(), `appfinanceiro-e2e-${Date.now()}.db`),
      PASTA_BACKUPS: join(tmpdir(), 'appfinanceiro-e2e-backups'),
    },
  },
});
