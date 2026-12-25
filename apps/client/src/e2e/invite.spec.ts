import { expect, test } from "./fixtures";
import { createAuthenticatedContext } from "./helpers/create-authenticated-context";
import { uniqueNickname } from "./helpers/nicknames";
import { hostRoom } from "./helpers/room";

test("shows the join form on a live invite link", async ({
  browser,
  baseURL,
}) => {
  const resolvedBaseURL = baseURL ?? "http://localhost:3000";
  const hostName = uniqueNickname("InvH");
  const guestName = uniqueNickname("InvG");

  const { context: hostContext, page: hostPage } =
    await createAuthenticatedContext(browser, hostName, resolvedBaseURL);

  const roomCode = await hostRoom(hostPage, hostName);

  const { context: guestContext, page: guestPage } =
    await createAuthenticatedContext(browser, guestName, resolvedBaseURL);

  await guestPage.goto(`/invite/${roomCode}`);

  await expect(guestPage.locator("#nickname")).toBeVisible();
  await expect(
    guestPage.getByRole("button", { name: "Join Game" }),
  ).toBeVisible();
  await expect(
    guestPage.getByRole("link", { name: "How to Play" }),
  ).toBeVisible();

  await guestContext.close();
  await hostContext.close();
});
