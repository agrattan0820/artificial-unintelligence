import { expect, type Page } from "@playwright/test";

export function roomCodeFromUrl(url: string): string {
  const match = /\/room\/([^/?#]+)/.exec(new URL(url).pathname);
  const code = match?.[1];

  if (!code) {
    throw new Error(`Expected a room URL, received ${url}`);
  }

  return code;
}

export async function hostRoom(page: Page, nickname: string): Promise<string> {
  await page.goto("/");
  await expect(page.locator("#nickname")).toBeVisible();
  await page.locator("#nickname").fill(nickname);
  await page.getByRole("button", { name: "Host Game" }).click();
  await expect(page).toHaveURL(/\/room\/[^/]+$/, { timeout: 20_000 });
  return roomCodeFromUrl(page.url());
}

export async function joinRoomFromInvite(
  page: Page,
  roomCode: string,
  nickname: string,
): Promise<void> {
  await page.goto(`/invite/${roomCode}`);
  await expect(page.locator("#nickname")).toBeVisible();
  await page.locator("#nickname").fill(nickname);
  await page.getByRole("button", { name: "Join Game" }).click();
  await expect(page).toHaveURL(new RegExp(`/room/${roomCode}$`), {
    timeout: 20_000,
  });
}
