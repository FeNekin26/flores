import { defineConfig } from '@playwright/test';

try { process.loadEnvFile('.env.local'); } catch { /* sin .env.local: la prueba se omite */ }

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 180_000,
  workers: 1,
  reporter: 'list',
  use: { baseURL: 'http://localhost:3100', viewport: { width: 1280, height: 900 } },
  webServer: {
    command: 'npx next dev -p 3100',
    url: 'http://localhost:3100/login',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
