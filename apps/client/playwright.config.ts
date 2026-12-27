import { defineConfig } from "@playwright/test";

const playwrightConfig = defineConfig({
  testDir: "src/e2e",
  use: {
    baseURL: process.env.CI
      ? "https://artificial-unintelligence-git-dev-agrattan.vercel.app"
      : "http://localhost:3000",
  },
  projects: [
    {
      name: "setup",
      testMatch: /auth\.setup\.ts/,
    },
    {
      name: "chromium",
      use: {
        storageState: "src/e2e/.auth/user.json",
      },
      dependencies: ["setup"],
    },
  ],
});

if (!process.env.CI) {
  playwrightConfig.webServer = [
    {
      command: "pnpm run dev",
      url: "http://localhost:3000",
      reuseExistingServer: !process.env.CI,
      env: { E2E_TESTING: "true" },
    },
    {
      command: "cd .. && cd server && pnpm run dev",
      url: "http://localhost:8080",
      reuseExistingServer: !process.env.CI,
      env: { E2E_TESTING: "true" },
    },
  ];
}

export default playwrightConfig;
