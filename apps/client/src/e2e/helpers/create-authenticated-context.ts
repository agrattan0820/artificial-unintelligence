import type { Browser } from "@playwright/test";

/**
 * Creates an authenticated browser context for a test user.
 * Calls the test-login endpoint to create a session and set the cookie.
 */
export async function createAuthenticatedContext(
  browser: Browser,
  nickname: string,
  baseURL: string,
) {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 1280, height: 720 },
  });
  const page = await context.newPage();
  await page.goto(
    `/api/auth/test-login?nickname=${encodeURIComponent(nickname)}`,
  );
  await page.goto("/");
  return { context, page };
}
