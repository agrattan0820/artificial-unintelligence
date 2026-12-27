import { expect, test as setup } from "@playwright/test";

const authFile = "src/e2e/.auth/user.json";

setup("authenticate", async ({ page }) => {
  const response = await page.goto("/api/auth/test-login?nickname=TestPlayer");
  expect(response?.ok()).toBeTruthy();

  await page.goto("/");
  await expect(page.locator("#nickname")).toHaveValue("TestPlayer");
  await page.context().storageState({ path: authFile });
});
