import { expect, test } from "./fixtures";
import {
  closeAuthenticatedContexts,
  createAuthenticatedContext,
} from "./helpers/create-authenticated-context";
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

test("hosts a room from the homepage", async ({ browser, baseURL }) => {
  const resolvedBaseURL = baseURL ?? "http://localhost:3000";
  const nickname = uniqueNickname("Host");
  const session = await createAuthenticatedContext(
    browser,
    nickname,
    resolvedBaseURL,
  );

  await hostRoom(session.page, nickname);

  await expect(session.page.getByText(nickname)).toBeVisible();
  await expect(session.page.getByText("host", { exact: true })).toBeVisible();
  await expect(
    session.page.getByRole("button", { name: "Invite Players" }),
  ).toBeVisible();

  await closeAuthenticatedContexts(session);
});

test("lets multiple signed-in players join a hosted room", async ({
  browser,
  baseURL,
}) => {
  const resolvedBaseURL = baseURL ?? "http://localhost:3000";
  const hostName = uniqueNickname("Al");
  const bobName = uniqueNickname("Bob");
  const billName = uniqueNickname("Bill");

  const host = await createAuthenticatedContext(
    browser,
    hostName,
    resolvedBaseURL,
  );
  const bob = await createAuthenticatedContext(
    browser,
    bobName,
    resolvedBaseURL,
  );
  const bill = await createAuthenticatedContext(
    browser,
    billName,
    resolvedBaseURL,
  );

  const roomCode = await hostRoom(host.page, hostName);
  await joinRoomFromInvite(bob.page, roomCode, bobName);
  await joinRoomFromInvite(bill.page, roomCode, billName);

  await expect(host.page.getByText(bobName)).toBeVisible();
  await expect(host.page.getByText(billName)).toBeVisible();
  await expect(host.page.getByText("3 / 8 Players")).toBeVisible();

  await closeAuthenticatedContexts(host, bob, bill);
});
