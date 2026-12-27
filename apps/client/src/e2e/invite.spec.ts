import { expect, test } from "./fixtures";
import {
  closeAuthenticatedContexts,
  createAuthenticatedContext,
} from "./helpers/create-authenticated-context";
import { uniqueNickname } from "./helpers/nicknames";
import { hostRoom } from "./helpers/room";

test("shows the join form on a live invite link", async ({
  browser,
  baseURL,
}) => {
  const resolvedBaseURL = baseURL ?? "http://localhost:3000";
  const hostName = uniqueNickname("InvH");
  const guestName = uniqueNickname("InvG");

  const host = await createAuthenticatedContext(
    browser,
    hostName,
    resolvedBaseURL,
  );

  const roomCode = await hostRoom(host.page, hostName);

  const guest = await createAuthenticatedContext(
    browser,
    guestName,
    resolvedBaseURL,
  );

  await guest.page.goto(`/invite/${roomCode}`);

  await expect(guest.page.locator("#nickname")).toBeVisible();
  await expect(
    guest.page.getByRole("button", { name: "Join Game" }),
  ).toBeVisible();
  await expect(
    guest.page.getByRole("link", { name: "How to Play" }),
  ).toBeVisible();

  await closeAuthenticatedContexts(guest, host);
});
