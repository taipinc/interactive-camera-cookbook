import { defineConfig, devices } from '@playwright/test';

// E2E_PORT: run the tests on another port when 4173 is busy (say, with a server for phones).
const PORT = Number(process.env.E2E_PORT ?? 4173);

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'on-first-retry',
  },
  // `*.speed.ts` files are timing tests: they run alone, after everything else.
  testMatch: '**/*.spec.ts',
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        permissions: ['camera'],
        launchOptions: {
          args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
        },
      },
    },
    // Firefox is skipped for now: Chrome and Safari are the priority.
    // WebKit has no fake camera, so camera tests skip it.
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    {
      name: 'speed',
      testMatch: '**/*.speed.ts',
      dependencies: ['chromium', 'webkit'],
      fullyParallel: false,
      use: { ...devices['Desktop Safari'], browserName: 'webkit' },
    },
  ],
  webServer: {
    command: `npm run build && npm run preview -- --port ${PORT} --strictPort --bypass-lock`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
