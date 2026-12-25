import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4178'
export default defineConfig({
  testDir: './tests/browser',
  workers: 1,
  reporter: 'list',
  use: {
    baseURL, browserName: 'chromium',
    launchOptions: { executablePath: process.env.PIX_CHROMIUM || undefined },
    viewport: { width: 1348, height: 1000 },
    reducedMotion: 'reduce', acceptDownloads: true
  },
  webServer: {
    command: 'node scripts/preview.mjs', url: baseURL, reuseExistingServer: false,
    env: { PIX_TEST: '1', PIX_PORT: '4178' }
  }
})
