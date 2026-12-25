import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:5197'
export default defineConfig({
  testDir: './frontend',
  testMatch: 'test-complete.spec.ts',
  workers: 1,
  use: { baseURL, channel: process.platform === 'win32' ? 'msedge' : undefined },
  webServer: { command: 'pnpm --dir frontend dev --host 127.0.0.1 --port 5197', url: baseURL },
})
