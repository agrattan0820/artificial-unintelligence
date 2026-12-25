import { expect, test } from "./fixtures";
import { createAuthenticatedContext } from "./helpers/create-authenticated-context";
import { uniqueNickname } from "./helpers/nicknames";

test.describe("Account page", () => {
  test("displays account details for the signed-in player", async ({
    page,
  }) => {
    await page.goto("/account");

    await expect(
      page.getByRole("heading", { name: "Your Account" }),
    ).toBeVisible();
    await expect(page.getByText("Name: E2E TestPlayer")).toBeVisible();
    await expect(
      page.getByText("Email: e2e-test-testplayer@e2e.test"),
    ).toBeVisible();
  });

  test("opens and dismisses the delete account confirmation", async ({
    page,
  }) => {
    await page.goto("/account");

    await page.getByRole("button", { name: "Delete Account" }).click();
    await expect(
      page.getByText("Are you sure you would like to delete your account?"),
    ).toBeVisible();

    await page.getByRole("button", { name: "No, nevermind" }).click();
    await expect(
      page.getByText("Are you sure you would like to delete your account?"),
    ).not.toBeVisible();
  });

  test("signs the player out and returns to the homepage", async ({
    browser,
    baseURL,
  }) => {
    const resolvedBaseURL = baseURL ?? "http://localhost:3000";
    const nickname = uniqueNickname("Out");
    const { context, page } = await createAuthenticatedContext(
      browser,
      nickname,
      resolvedBaseURL,
    );

    await page.goto("/account");
    await page
      .getByRole("main")
      .getByRole("button", { name: "Sign Out", exact: true })
      .click();

    await page.waitForURL(
      (url) =>
        url.pathname === "/" || url.pathname.startsWith("/api/auth/signout"),
    );

    if (new URL(page.url()).pathname.startsWith("/api/auth/signout")) {
      await page.getByRole("button", { name: "Sign out", exact: true }).click();
    }

    await expect(page).toHaveURL("/");
    await expect(page.locator("#nickname")).toHaveValue("");

    await page.goto("/account");
    await expect(page).toHaveURL("/");
    await context.close();
  });
});
