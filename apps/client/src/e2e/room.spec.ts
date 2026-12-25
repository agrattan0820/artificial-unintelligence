import { expect, test } from "./fixtures";
import { createAuthenticatedContext } from "./helpers/create-authenticated-context";
import { uniqueNickname } from "./helpers/nicknames";
import { hostRoom, joinRoomFromInvite } from "./helpers/room";

test("shows the invite link and invite action in the lobby", async ({
  browser,
  baseURL,
}) => {
  const resolvedBaseURL = baseURL ?? "http://localhost:3000";
  const hostName = uniqueNickname("Lobby");

  const { context, page } = await createAuthenticatedContext(
    browser,
    hostName,
    resolvedBaseURL,
  );

  const roomCode = await hostRoom(page, hostName);

  await expect(page.locator("#inviteLink")).toContainText(
    `/invite/${roomCode}`,
  );
  await expect(
    page.getByRole("button", { name: "Invite Players" }),
  ).toBeVisible();
  await expect(
    page.getByText("Need 2 more players to start a game"),
  ).toBeVisible();

  await context.close();
});

test("updates lobby messaging as players join", async ({
  browser,
  baseURL,
}) => {
  const resolvedBaseURL = baseURL ?? "http://localhost:3000";
  const hostName = uniqueNickname("RmH");
  const playerTwo = uniqueNickname("Rm2");
  const playerThree = uniqueNickname("Rm3");

  const { context: hostContext, page: hostPage } =
    await createAuthenticatedContext(browser, hostName, resolvedBaseURL);

  const roomCode = await hostRoom(hostPage, hostName);

  const { context: playerTwoContext, page: playerTwoPage } =
    await createAuthenticatedContext(browser, playerTwo, resolvedBaseURL);
  await joinRoomFromInvite(playerTwoPage, roomCode, playerTwo);
  await expect(
    playerTwoPage.getByText("Need 1 more player to start a game"),
  ).toBeVisible();

  const { context: playerThreeContext, page: playerThreePage } =
    await createAuthenticatedContext(browser, playerThree, resolvedBaseURL);
  await joinRoomFromInvite(playerThreePage, roomCode, playerThree);

  await expect(
    playerThreePage.getByText("Waiting on host to start game..."),
  ).toBeVisible();
  await expect(
    hostPage.getByRole("button", { name: "Start Game" }),
  ).toBeVisible();

  await playerTwoContext.close();
  await playerThreeContext.close();
  await hostContext.close();
});
