// Playwright. `npm run test:e2e:staging` runs the read-only smoke tests in e2e/staging/ against a
// deployed site. Run it by hand after a deploy (docs/firebase-setup.md).
//   BASE_URL  the website, e.g. https://<project-id>.web.app/ (required)
//   API_URL   the backend server without /api (required)
//   COLLAB_URL optional; default wss://<API_URL host>/collab
//   E2E_TOKEN  optional Firebase ID token; without it the signed-in tests are skipped
// There is no local web server: to try it locally, run `npx vite preview` and point BASE_URL at it.
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  forbidOnly: Boolean(process.env.CI),
  reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],
  projects: [
    {
      name: 'staging',
      testDir: './e2e/staging',
      retries: 1,
      timeout: 60_000,
      use: {
        ...devices['Desktop Chrome'],
        baseURL: process.env.BASE_URL,
        trace: 'retain-on-failure',
        screenshot: 'only-on-failure',
      },
    },
  ],
});
