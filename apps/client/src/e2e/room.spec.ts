import { expect, test } from "./fixtures";
import {
  closeAuthenticatedContexts,
  createAuthenticatedContext,
} from "./helpers/create-authenticated-context";
import { uniqueNickname } from "./helpers/nicknames";
import { hostRoom, joinRoomFromInvite } from "./helpers/room";

test("shows the invite link and invite action in the lobby", async ({
  browser,
  baseURL,
}) => {
  const resolvedBaseURL = baseURL ?? "http://localhost:3000";
  const hostName = uniqueNickname("Lobby");

  const host = await createAuthenticatedContext(
    browser,
    hostName,
    resolvedBaseURL,
  );

  const roomCode = await hostRoom(host.page, hostName);

  await expect(host.page.locator("#inviteLink")).toContainText(
    `/invite/${roomCode}`,
  );
  await expect(
    host.page.getByRole("button", { name: "Invite Players" }),
  ).toBeVisible();
  await expect(
    host.page.getByText("Need 2 more players to start a game"),
  ).toBeVisible();

  await closeAuthenticatedContexts(host);
});

test("updates lobby messaging as players join", async ({
  browser,
  baseURL,
}) => {
  const resolvedBaseURL = baseURL ?? "http://localhost:3000";
  const hostName = uniqueNickname("RmH");
  const playerTwo = uniqueNickname("Rm2");
  const playerThree = uniqueNickname("Rm3");

  const host = await createAuthenticatedContext(
    browser,
    hostName,
    resolvedBaseURL,
  );

  const roomCode = await hostRoom(host.page, hostName);

  const secondPlayer = await createAuthenticatedContext(
    browser,
    playerTwo,
    resolvedBaseURL,
  );
  await joinRoomFromInvite(secondPlayer.page, roomCode, playerTwo);
  await expect(
    secondPlayer.page.getByText("Need 1 more player to start a game"),
  ).toBeVisible();

  const thirdPlayer = await createAuthenticatedContext(
    browser,
    playerThree,
    resolvedBaseURL,
  );
  await joinRoomFromInvite(thirdPlayer.page, roomCode, playerThree);

  await expect(
    thirdPlayer.page.getByText("Waiting on host to start game..."),
  ).toBeVisible();
  await expect(
    host.page.getByRole("button", { name: "Start Game" }),
  ).toBeVisible();

  await closeAuthenticatedContexts(secondPlayer, thirdPlayer, host);
});
