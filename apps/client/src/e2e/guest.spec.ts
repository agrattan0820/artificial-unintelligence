import { expect, test } from "@playwright/test";

import { trackPageErrors } from "./helpers/console";
import {
  closeAuthenticatedContexts,
  createAuthenticatedContext,
} from "./helpers/create-authenticated-context";
import { hostRoom } from "./helpers/room";

test.describe("Public pages", () => {
  test("renders the homepage for signed-out visitors", async ({ page }) => {
    const errors = trackPageErrors(page);

    await page.goto("/");

    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      "Unintelligence",
    );
    await expect(page.locator("#nickname")).toBeVisible();
    await expect(page.locator("#nickname")).toHaveValue("");
    await expect(page.getByRole("button", { name: "Host Game" })).toBeVisible();
    await expect(page.getByRole("link", { name: "How to Play" })).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Privacy Policy" }),
    ).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("navigates to How to Play and Privacy Policy", async ({ page }) => {
    const errors = trackPageErrors(page);

    await page.goto("/");
    await page.getByRole("link", { name: "How to Play" }).click();
    await expect(page).toHaveURL("/how-to-play");
    await expect(
      page.getByRole("heading", { name: "How to Play" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Generation Phase" }),
    ).toBeVisible();

    await page.getByRole("link", { name: "Back to Homepage" }).click();
    await expect(page).toHaveURL("/");

    await page.getByRole("link", { name: "Privacy Policy" }).click();
    await expect(page).toHaveURL("/privacy-policy");
    await expect(
      page.getByRole("heading", { name: "Privacy Policy", exact: true }),
    ).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("asks visitors to choose a nickname before Google sign-in", async ({
    page,
  }) => {
    const errors = trackPageErrors(page);

    await page.goto("/sign-in");

    await expect(
      page.getByText(
        "Choose a nickname on the homepage before signing in with Google.",
      ),
    ).toBeVisible();
    await page.getByRole("link", { name: "Go to the Homepage" }).click();
    await expect(page).toHaveURL("/");
    expect(errors, errors.join("\n")).toEqual([]);
  });
});

test.describe("Unauthenticated play flow", () => {
  test("sends first-time hosts to account creation", async ({ page }) => {
    const errors = trackPageErrors(page);

    await page.goto("/");
    await page.evaluate(() => {
      window.localStorage.removeItem("existing-user");
    });
    await page.reload();

    await page.locator("#nickname").fill("Pat");
    await page.getByRole("button", { name: "Host Game" }).click();

    await expect(page).toHaveURL("/create-account/Pat");
    await expect(
      page.getByRole("heading", { name: "Create an account to play for free" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Continue with Google" }),
    ).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("sends returning hosts to Google sign-in", async ({ page }) => {
    const errors = trackPageErrors(page);

    await page.goto("/");
    await page.evaluate(() => {
      window.localStorage.setItem("existing-user", "true");
    });
    await page.reload();

    await page.locator("#nickname").fill("Pat");
    await page.getByRole("button", { name: "Host Game" }).click();

    await expect(page).toHaveURL("/sign-in/Pat");
    await expect(
      page.getByRole("heading", { name: /Welcome back!/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Continue with Google" }),
    ).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("starts Google sign-in from the create-account page", async ({
    page,
  }) => {
    await page.goto("/create-account/Pat");

    const googleSignIn = page.waitForRequest(
      (request) =>
        request.method() === "POST" &&
        request.url().includes("/api/auth/signin/google"),
    );

    await page.getByRole("button", { name: "Continue with Google" }).click();
    await googleSignIn;
  });

  test("lets invited guests open the join form before signing in", async ({
    browser,
    page,
    baseURL,
  }) => {
    const resolvedBaseURL = baseURL ?? "http://localhost:3000";
    const host = await createAuthenticatedContext(
      browser,
      "InviteHost",
      resolvedBaseURL,
    );
    const roomCode = await hostRoom(host.page, "InviteHost");

    await page.goto(`/invite/${roomCode}`);
    await expect(page.getByRole("button", { name: "Join Game" })).toBeVisible();
    await page.locator("#nickname").fill("Guest");
    await page.getByRole("button", { name: "Join Game" }).click();
    await expect(page).toHaveURL(
      new RegExp(`/create-account/Guest\\?code=${roomCode}`),
    );

    await closeAuthenticatedContexts(host);
  });
});

test.describe("Auth-gated routes", () => {
  test("redirects signed-out visitors away from account and room pages", async ({
    page,
  }) => {
    await page.goto("/account");
    await expect(page).toHaveURL("/");
    await expect(page.locator("#nickname")).toBeVisible();

    await page.goto("/room/does-not-exist");
    await expect(page).toHaveURL("/");
  });

  test("redirects signed-out host and join API calls to the homepage", async ({
    request,
  }) => {
    const host = await request.get("/api/host?nickname=Pat", {
      maxRedirects: 0,
    });
    expect(host.status()).toBeGreaterThanOrEqual(300);
    expect(host.status()).toBeLessThan(400);
    expect(host.headers().location).toBe("/");

    const join = await request.get("/api/join?nickname=Pat&code=abcd1234", {
      maxRedirects: 0,
    });
    expect(join.status()).toBeGreaterThanOrEqual(300);
    expect(join.status()).toBeLessThan(400);
    expect(join.headers().location).toBe("/");
  });
});

test.describe("Error states", () => {
  test("shows a retry path when Google sign-in fails", async ({ page }) => {
    const errors = trackPageErrors(page);

    await page.goto("/auth/error?error=OAuthCallback");
    await expect(
      page.getByText(
        "Google sign-in could not be completed. Please try again.",
      ),
    ).toBeVisible();

    await page.getByRole("link", { name: "Try signing in again" }).click();
    await expect(page).toHaveURL("/");
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("shows a recoverable error for an unknown invite code", async ({
    page,
  }) => {
    const response = await page.goto("/invite/does-not-exist");

    expect(response?.status()).toBe(404);
    await expect(
      page.getByText(
        "We couldn't find a room for that invite link. Check the code and try again.",
      ),
    ).toBeVisible();
    await page.getByRole("link", { name: "Go to the Homepage" }).click();
    await expect(page).toHaveURL("/");
    await expect(page.locator("#nickname")).toBeVisible();
  });
});
