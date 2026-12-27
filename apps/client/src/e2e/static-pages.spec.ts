import { expect, test } from "./fixtures";

test.describe("How to Play page", () => {
  test("displays the main heading and game phase sections", async ({
    page,
  }) => {
    await page.goto("/how-to-play");

    await expect(
      page.getByRole("heading", { name: "How to Play" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Generation Phase" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Face-Off Phase" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Scoring and Winning the Game" }),
    ).toBeVisible();
  });
});

test.describe("Privacy Policy page", () => {
  test("displays the privacy policy heading and contact email", async ({
    page,
  }) => {
    await page.goto("/privacy-policy");

    await expect(
      page.getByRole("heading", { name: "Privacy Policy", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "alex@grattan.me" }),
    ).toBeVisible();
  });
});

test.describe("Homepage navigation", () => {
  test("opens How to Play from the homepage", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "How to Play" }).click();
    await expect(page).toHaveURL("/how-to-play");
  });
});
