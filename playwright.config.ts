import { defineConfig, devices } from '@playwright/test'

const server = (port: number, mode = '') => ({
  command: `npx vite preview ${mode} --port ${port} --strictPort`,
  url: `http://localhost:${port}/`,
  reuseExistingServer: !process.env.CI,
})

export default defineConfig({
  testDir: 'e2e',
  timeout: 120_000,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? 'github' : 'list',
  // The service worker would fetch Python for every test; the offline test allows it.
  use: { serviceWorkers: 'block' },
  projects: [
    {
      name: 'pages',
      testIgnore: 'artifact.spec.ts',
      use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:4173/' },
    },
    {
      name: 'artifact',
      testMatch: 'artifact.spec.ts',
      use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:4174/' },
    },
  ],
  webServer: [server(4173), server(4174, '--mode artifact')],
})
