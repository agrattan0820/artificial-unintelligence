import { expect, test } from "./fixtures";
import { createAuthenticatedContext } from "./helpers/create-authenticated-context";
import { uniqueNickname } from "./helpers/nicknames";
import { hostRoom, joinRoomFromInvite } from "./helpers/room";

test("shows the nickname form for a signed-in player", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("#nickname")).toBeVisible();
  await expect(page.locator("#nickname")).toHaveValue("TestPlayer");
  await expect(page.getByRole("button", { name: "Host Game" })).toBeVisible();
});

test("enforces a 15 character nickname limit", async ({ page }) => {
  await page.goto("/");

  const nicknameInput = page.locator("#nickname");
  await nicknameInput.fill("ThisIsAVeryLongNickname");
  await expect(nicknameInput).toHaveValue("ThisIsAVeryLong");
});

test("hosts a room from the homepage", async ({ page }) => {
  const nickname = uniqueNickname("Host");
  await hostRoom(page, nickname);

  await expect(page.getByText(nickname)).toBeVisible();
  await expect(page.getByText("host", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Invite Players" }),
  ).toBeVisible();
});

test("lets multiple signed-in players join a hosted room", async ({
  browser,
  baseURL,
}) => {
  const resolvedBaseURL = baseURL ?? "http://localhost:3000";
  const hostName = uniqueNickname("Al");
  const bobName = uniqueNickname("Bob");
  const billName = uniqueNickname("Bill");

  const { context: hostContext, page: hostPage } =
    await createAuthenticatedContext(browser, hostName, resolvedBaseURL);
  const { context: bobContext, page: bobPage } =
    await createAuthenticatedContext(browser, bobName, resolvedBaseURL);
  const { context: billContext, page: billPage } =
    await createAuthenticatedContext(browser, billName, resolvedBaseURL);

  const roomCode = await hostRoom(hostPage, hostName);
  await joinRoomFromInvite(bobPage, roomCode, bobName);
  await joinRoomFromInvite(billPage, roomCode, billName);

  await expect(hostPage.getByText(bobName)).toBeVisible();
  await expect(hostPage.getByText(billName)).toBeVisible();
  await expect(hostPage.getByText("3 / 8 Players")).toBeVisible();

  await hostContext.close();
  await bobContext.close();
  await billContext.close();
});
