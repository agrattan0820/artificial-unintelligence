import { expect, type Browser, type BrowserContext } from "@playwright/test";

import { trackPageErrors } from "./console";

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
  const errors = trackPageErrors(page);
  await page.goto(
    `/api/auth/test-login?nickname=${encodeURIComponent(nickname)}`,
  );
  await page.goto("/");
  return { context, page, errors };
}

export async function closeAuthenticatedContexts(
  ...sessions: Array<{ context: BrowserContext; errors: string[] }>
) {
  const errors = sessions.flatMap((session) => session.errors);
  await Promise.all(sessions.map((session) => session.context.close()));
  expect(errors, errors.join("\n")).toEqual([]);
}
