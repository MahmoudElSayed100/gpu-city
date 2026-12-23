import { defineConfig, devices } from '@playwright/test';

// Tests run against the built site, the same files that are published.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 4,
  use: { baseURL: 'http://localhost:4173/gpu-city/', trace: 'retain-on-failure' },
  webServer: { command: 'node scripts/serve.mjs', url: 'http://localhost:4173/gpu-city/', reuseExistingServer: true },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    ...(process.env.CI ? [{ name: 'webkit', use: { ...devices['iPhone 13'] }, grepInvert: /presenter|offline|keyboard|space starts|playhead|start button/ }] : []),
  ],
});
