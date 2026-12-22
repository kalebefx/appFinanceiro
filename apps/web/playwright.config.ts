// Playwright: os fluxos da S01 com o servidor real, no tamanho de celular, num banco novo em pasta temporária.
// O e2e/preparar.ts cria esse banco antes dos testes, com a sessão da rodada (os specs entram pelo e2e/entrar.ts).
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

// Um caminho só por rodada: o config é lido de novo em cada processo, e o ambiente passa para todos.
process.env['E2E_BANCO'] ??= join(tmpdir(), 'appfinanceiro-e2e', `${Date.now()}.db`);
const banco = process.env['E2E_BANCO'];
// As portas de sempre; com outro `pnpm dev` aberto no PC, dá para trocar (E2E_PORTA_API e E2E_PORTA_TELA).
const portaApi = process.env['E2E_PORTA_API'] ?? '3000';
const portaTela = process.env['E2E_PORTA_TELA'] ?? '5173';

export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/preparar.ts',
  forbidOnly: !!process.env['CI'],
  // Um banco só para a rodada inteira: os arquivos rodam um de cada vez, na ordem, para um não mudar o do outro.
  workers: 1,
  reporter: process.env['CI'] ? 'github' : 'list',
  use: {
    ...devices['Pixel 7'],
    baseURL: `http://localhost:${portaTela}`,
    trace: 'retain-on-failure',
    // Sem o navegador do Playwright no PC: E2E_NAVEGADOR=chrome (ou msedge) usa o que já está instalado.
    ...(process.env['E2E_NAVEGADOR'] ? { channel: process.env['E2E_NAVEGADOR'] } : {}),
  },
  // Sobe a tela e o servidor (sempre novos, para não usar por engano um `pnpm dev` aberto com o banco do PC).
  // O servidor é o do teste (apps/server/test/e2e/servidor.ts): o mesmo app, com o Meu Pluggy de mentira,
  // ligado só pelo E2E_PLUGGY_FALSO=1. Sem .env: sem IA, sem notificação, e o backup não roda (rclone de fora).
  webServer: [
    {
      command: 'pnpm --dir ../server e2e:servidor',
      url: `http://localhost:${portaApi}/api/v1/saude`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        E2E_PLUGGY_FALSO: '1',
        PORTA: portaApi,
        CAMINHO_BANCO: banco,
        PASTA_BACKUPS: join(tmpdir(), 'appfinanceiro-e2e', 'backups'),
        RCLONE_DESTINO: 'e2e-sem-backup:',
        RCLONE_CONFIG_BACKUP_PASSWORD: 'e2e-sem-backup',
      },
    },
    {
      command: `pnpm dev --port ${portaTela} --strictPort`,
      url: `http://localhost:${portaTela}`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: { PORTA_API: portaApi },
    },
  ],
});
