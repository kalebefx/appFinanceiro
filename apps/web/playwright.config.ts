// Playwright: os fluxos da S01 com o servidor real, no tamanho de celular, num banco novo em pasta temporária.
// O e2e/preparar.ts sorteia a senha da rodada e grava nesse banco antes dos testes.
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

// Um caminho só por rodada: o config é lido de novo em cada processo, e o ambiente passa para todos.
process.env['E2E_BANCO'] ??= join(tmpdir(), 'appfinanceiro-e2e', `${Date.now()}.db`);
const banco = process.env['E2E_BANCO'];

export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/preparar.ts',
  forbidOnly: !!process.env['CI'],
  reporter: process.env['CI'] ? 'github' : 'list',
  use: {
    ...devices['Pixel 7'],
    baseURL: 'http://localhost:5173',
    trace: 'retain-on-failure',
  },
  // Sobe a tela e o servidor juntos (o mesmo `pnpm dev` da raiz). Sempre um servidor novo, para não
  // usar por engano um `pnpm dev` aberto com o banco do PC. O backup não roda no teste: o rclone fica de fora.
  webServer: {
    command: 'pnpm --dir ../.. dev',
    url: 'http://localhost:5173',
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      PORTA: '3000',
      CAMINHO_BANCO: banco,
      PASTA_BACKUPS: join(tmpdir(), 'appfinanceiro-e2e', 'backups'),
      RCLONE_DESTINO: 'e2e-sem-backup:',
      RCLONE_CONFIG_BACKUP_PASSWORD: 'e2e-sem-backup',
    },
  },
});
