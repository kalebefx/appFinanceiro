import { configDefaults, defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    // PWA: instala no celular e abre sem internet. O service worker é o nosso (src/sw.ts, injectManifest): guarda
    // só a tela (HTML, JS, CSS, fonte e ícones) e mostra as notificações; os dados ficam no cache do TanStack
    // Query no localStorage, e a API nunca passa pelo cache dele.
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      includeAssets: ['icone.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'appFinanceiro',
        short_name: 'appFinanceiro',
        description: 'Quanto sobra no mês e se cabe.',
        lang: 'pt-BR',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#F5F7FB',
        theme_color: '#F5F7FB',
        icons: [
          { src: 'icone-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icone-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icone-mascaravel-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
      },
    }),
  ],
  server: {
    // No PC, o Vite manda /api para o servidor local (pnpm dev sobe os dois). O e2e pode usar outra porta.
    proxy: { '/api': `http://localhost:${process.env['PORTA_API'] ?? '3000'}` },
  },
  test: {
    environment: 'happy-dom',
    setupFiles: ['src/teste/preparar.ts'],
    // Os testes de ponta a ponta (e2e/) rodam no Playwright, não no Vitest.
    exclude: [...configDefaults.exclude, 'e2e/**'],
  },
});
