import { defineConfig, devices } from "@playwright/test";

const isCI = Boolean(process.env.CI);
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "src/e2e",
  fullyParallel: true,
  forbidOnly: isCI,
  retries: 0,
  ...(isCI ? { workers: 2 } : {}),
  reporter: isCI ? [["github"], ["list"]] : "list",
  timeout: 120_000,
  expect: {
    timeout: 10_000,
  },
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    viewport: { width: 1280, height: 720 },
  },
  projects: [
    {
      name: "setup",
      testMatch: /auth\.setup\.ts/,
    },
    {
      name: "guest",
      testMatch: /guest\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
      },
    },
    {
      name: "chromium",
      testIgnore: [/auth\.setup\.ts/, /guest\.spec\.ts/],
      use: {
        ...devices["Desktop Chrome"],
        storageState: "src/e2e/.auth/user.json",
      },
      dependencies: ["setup"],
    },
  ],
  webServer: [
    {
      command: "bash -lc 'pnpm run dev || pnpm run dev'",
      cwd: "../server",
      url: "http://localhost:8080/ping",
      reuseExistingServer: !isCI,
      timeout: 120_000,
      env: {
        E2E_TESTING: "true",
        PORT: "8080",
      },
    },
    {
      command: "bash -lc 'pnpm run dev || pnpm run dev'",
      url: "http://localhost:3000",
      reuseExistingServer: !isCI,
      timeout: 120_000,
      env: {
        E2E_TESTING: "true",
        PORT: "3000",
      },
    },
  ],
});
