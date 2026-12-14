import { defineConfig } from '@playwright/test';

// Emni's web defaults to 3100 because port 3000 belongs to another app on this
// machine. The suite starts its own servers (`reuseExistingServer: false`) so it
// can never silently reuse an unrelated app that happens to hold the port.
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:3100';
const apiUrl = (process.env.SMOKE_API_URL ?? 'http://localhost:4000/api/v1').replace(/\/+$/, '');

export default defineConfig({
  testDir: './e2e',
  // Dev servers compile each page on first visit; the composer alone can take a minute cold.
  timeout: 180_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  webServer: [
    {
      command: 'pnpm --filter @emni/api dev',
      url: `${apiUrl}/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
    {
      command: 'pnpm --filter @emni/web dev',
      url: baseURL,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
  ],
});
