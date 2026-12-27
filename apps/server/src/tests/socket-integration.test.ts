import crypto from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, test } from "vitest";
import {
  db,
  games,
  generations,
  questions,
  questionsToGames,
  rooms,
  sessions,
  users as usersTable,
  usersToGames,
  usersToRooms,
  votes,
} from "database";
import { eq, inArray } from "drizzle-orm";
import { io as ioClient, type Socket as ClientSocket } from "socket.io-client";
import type { Server } from "socket.io";

import type { ClientToServerEvents, ServerToClientEvents } from "../types";

function isLocalDatabaseUrl(url: string | undefined): boolean {
  if (!url) {
    return false;
  }

  try {
    const parsed = new URL(url);
    return parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  } catch {
    return false;
  }
}

const databaseUrl = process.env.POSTGRES_URL ?? process.env.DATABASE_URL;
const canRunIntegration =
  Boolean(process.env.REDIS_URL) && isLocalDatabaseUrl(databaseUrl);
const describeIntegration = canRunIntegration ? describe : describe.skip;

type AppHandle = {
  url: string;
  io: Server<ClientToServerEvents, ServerToClientEvents>;
  close: () => Promise<void>;
};

type TestUsers = {
  hostId: string;
  guestId: string;
  hostSession: string;
  guestSession: string;
};

function waitForEvent<T>(
  socket: ClientSocket,
  event: string,
  timeoutMs = 5_000,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for ${event}`));
    }, timeoutMs);

    socket.once(event, (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

function connectPlayer({
  url,
  userId,
  sessionToken,
  roomCode,
  gameId,
}: {
  url: string;
  userId: string;
  sessionToken: string;
  roomCode: string;
  gameId?: string;
}): ClientSocket {
  return ioClient(url, {
    transports: ["websocket"],
    auth: {
      userId,
      roomCode,
      gameId: gameId ?? "",
    },
    extraHeaders: {
      cookie: `next-auth.session-token=${sessionToken}`,
    },
  });
}

describeIntegration("socket.io integration", () => {
  let app: AppHandle | undefined;
  let users: TestUsers | undefined;
  const clients: ClientSocket[] = [];
  let roomCode = "";
  let gameId = 0;

  beforeAll(async () => {
    process.env.DISCONNECT_GRACE_MS = "200";
    process.env.E2E_TESTING = "true";
    process.env.APP_URL = "http://localhost:3000";

    const { buildServer } = await import("../server");

    const hostId = crypto.randomUUID();
    const guestId = crypto.randomUUID();
    const hostSession = `session-${crypto.randomUUID()}`;
    const guestSession = `session-${crypto.randomUUID()}`;
    roomCode = crypto.randomBytes(4).toString("hex");
    users = { hostId, guestId, hostSession, guestSession };

    await db.insert(usersTable).values([
      {
        id: hostId,
        nickname: "Host",
        email: `${hostId}@example.test`,
      },
      {
        id: guestId,
        nickname: "Guest",
        email: `${guestId}@example.test`,
      },
    ]);
    await db.insert(sessions).values([
      {
        sessionToken: hostSession,
        userId: hostId,
        expires: new Date(Date.now() + 60_000),
      },
      {
        sessionToken: guestSession,
        userId: guestId,
        expires: new Date(Date.now() + 60_000),
      },
    ]);
    await db.insert(rooms).values({
      code: roomCode,
      hostId,
    });
    await db.insert(usersToRooms).values([
      { userId: hostId, roomCode },
      { userId: guestId, roomCode },
    ]);
    const createdGames = await db
      .insert(games)
      .values({
        roomCode,
        state: "START_GAME",
        round: 1,
      })
      .returning();
    const createdGame = createdGames[0];
    if (!createdGame) {
      throw new Error("Failed to create integration game");
    }
    gameId = createdGame.id;
    await db.insert(usersToGames).values([
      { userId: hostId, gameId },
      { userId: guestId, gameId },
    ]);

    const built = buildServer();
    await new Promise<void>((resolve) => {
      built.server.listen(0, "127.0.0.1", () => {
        resolve();
      });
    });
    const address = built.server.address();
    if (address === null || typeof address === "string") {
      throw new Error("Expected the integration server to bind a TCP port");
    }

    app = {
      url: `http://127.0.0.1:${String(address.port)}`,
      io: built.io,
      close: built.close,
    };
  });

  afterEach(async () => {
    for (const client of clients) {
      client.close();
    }
    clients.length = 0;
    await new Promise((resolve) => {
      setTimeout(resolve, 300);
    });
  });

  afterAll(async () => {
    for (const client of clients) {
      client.close();
    }

    await app?.close();

    if (gameId) {
      await db.delete(usersToGames).where(eq(usersToGames.gameId, gameId));
      await db.delete(games).where(eq(games.id, gameId));
    }
    if (roomCode) {
      await db.delete(usersToRooms).where(eq(usersToRooms.roomCode, roomCode));
      await db.delete(rooms).where(eq(rooms.code, roomCode));
    }
    if (users) {
      await db.delete(sessions).where(eq(sessions.userId, users.hostId));
      await db.delete(sessions).where(eq(sessions.userId, users.guestId));
      await db.delete(usersTable).where(eq(usersTable.id, users.hostId));
      await db.delete(usersTable).where(eq(usersTable.id, users.guestId));
    }
    await db.$client.end();
  });

  function requireApp(): AppHandle {
    if (!app) {
      throw new Error("Integration server was not started");
    }
    return app;
  }

  function requireUsers(): TestUsers {
    if (!users) {
      throw new Error("Integration users were not created");
    }
    return users;
  }

  test("registers handlers before async room sync so early events are kept", async () => {
    const currentApp = requireApp();
    const { hostId, hostSession } = requireUsers();
    const client = connectPlayer({
      url: currentApp.url,
      userId: hostId,
      sessionToken: hostSession,
      roomCode: "",
    });
    clients.push(client);

    const roomState = waitForEvent<{ code: string }>(client, "roomState");
    client.on("connect", () => {
      client.emit("connectToRoom", { code: roomCode, userId: hostId });
    });

    await expect(roomState).resolves.toMatchObject({ code: roomCode });
  });

  test("removes a player who joined through connectToRoom with an empty handshake room", async () => {
    const currentApp = requireApp();
    const { guestId, guestSession } = requireUsers();
    const { getRoom } = await import("../services/room.service");
    const client = connectPlayer({
      url: currentApp.url,
      userId: guestId,
      sessionToken: guestSession,
      roomCode: "",
    });
    clients.push(client);

    const roomState = waitForEvent<{ code: string }>(client, "roomState");
    client.on("connect", () => {
      client.emit("connectToRoom", { code: roomCode, userId: guestId });
    });
    await expect(roomState).resolves.toMatchObject({ code: roomCode });

    client.disconnect();
    await new Promise((resolve) => {
      setTimeout(resolve, 400);
    });

    const roomAfterGrace = await getRoom({ code: roomCode });
    expect(
      roomAfterGrace?.players.some((player) => player.id === guestId),
    ).toBe(false);

    await db
      .insert(usersToRooms)
      .values({ userId: guestId, roomCode })
      .onConflictDoNothing();
  });

  test("resyncs room and game snapshots after reconnect", async () => {
    const currentApp = requireApp();
    const { guestId, guestSession } = requireUsers();
    const client = connectPlayer({
      url: currentApp.url,
      userId: guestId,
      sessionToken: guestSession,
      roomCode,
      gameId: String(gameId),
    });
    clients.push(client);

    const initialGameState = waitForEvent<{ game: { id: number } }>(
      client,
      "gameState",
    );
    await expect(initialGameState).resolves.toMatchObject({
      game: { id: gameId },
    });

    client.disconnect();

    const reconnected = connectPlayer({
      url: currentApp.url,
      userId: guestId,
      sessionToken: guestSession,
      roomCode,
      gameId: String(gameId),
    });
    clients.push(reconnected);

    const [roomState, gameState] = await Promise.all([
      waitForEvent<{ code: string; players: { id: string }[] }>(
        reconnected,
        "roomState",
      ),
      waitForEvent<{
        game: { id: number; state: string };
        faceOffComplete: boolean;
        votedPlayers: unknown[];
      }>(reconnected, "gameState"),
    ]);

    expect(roomState.code).toBe(roomCode);
    expect(roomState.players.some((player) => player.id === guestId)).toBe(
      true,
    );
    expect(gameState.game.id).toBe(gameId);
    expect(gameState.faceOffComplete).toBe(false);
    expect(gameState.votedPlayers).toEqual([]);
  });

  test("keeps a player in the room when they reconnect within the grace period", async () => {
    const currentApp = requireApp();
    const { guestId, guestSession } = requireUsers();
    const { getRoom } = await import("../services/room.service");

    const client = connectPlayer({
      url: currentApp.url,
      userId: guestId,
      sessionToken: guestSession,
      roomCode,
    });
    clients.push(client);
    await waitForEvent(client, "roomState");

    client.disconnect();
    await new Promise((resolve) => {
      setTimeout(resolve, 50);
    });

    const roomDuringGrace = await getRoom({ code: roomCode });
    expect(
      roomDuringGrace?.players.some((player) => player.id === guestId),
    ).toBe(true);

    const reconnected = connectPlayer({
      url: currentApp.url,
      userId: guestId,
      sessionToken: guestSession,
      roomCode,
    });
    clients.push(reconnected);
    await waitForEvent(reconnected, "roomState");

    await new Promise((resolve) => {
      setTimeout(resolve, 300);
    });

    const roomAfterGrace = await getRoom({ code: roomCode });
    expect(
      roomAfterGrace?.players.some((player) => player.id === guestId),
    ).toBe(true);
  });

  test("removes a player immediately when they leave the room", async () => {
    const currentApp = requireApp();
    const { guestId, guestSession } = requireUsers();
    const { getRoom } = await import("../services/room.service");

    const client = connectPlayer({
      url: currentApp.url,
      userId: guestId,
      sessionToken: guestSession,
      roomCode,
    });
    clients.push(client);
    await waitForEvent(client, "roomState");

    client.emit("leaveRoom", { code: roomCode, userId: guestId });

    await new Promise((resolve) => {
      setTimeout(resolve, 80);
    });

    const roomAfterLeave = await getRoom({ code: roomCode });
    expect(
      roomAfterLeave?.players.some((player) => player.id === guestId),
    ).toBe(false);

    client.disconnect();
    await new Promise((resolve) => {
      setTimeout(resolve, 300);
    });

    const roomAfterDisconnect = await getRoom({ code: roomCode });
    expect(
      roomAfterDisconnect?.players.some((player) => player.id === guestId),
    ).toBe(false);

    await db
      .insert(usersToRooms)
      .values({ userId: guestId, roomCode })
      .onConflictDoNothing();
  });

  test("does not restore membership when a reconnecting player leaves during grace", async () => {
    const currentApp = requireApp();
    const { guestId, guestSession } = requireUsers();
    const { getRoom } = await import("../services/room.service");

    const client = connectPlayer({
      url: currentApp.url,
      userId: guestId,
      sessionToken: guestSession,
      roomCode,
    });
    clients.push(client);
    await waitForEvent(client, "roomState");
    client.disconnect();

    await new Promise((resolve) => {
      setTimeout(resolve, 50);
    });

    const reconnected = connectPlayer({
      url: currentApp.url,
      userId: guestId,
      sessionToken: guestSession,
      roomCode,
    });
    clients.push(reconnected);
    await waitForEvent(reconnected, "roomState");
    reconnected.emit("leaveRoom", { code: roomCode, userId: guestId });

    await new Promise((resolve) => {
      setTimeout(resolve, 400);
    });

    const roomAfterLeave = await getRoom({ code: roomCode });
    expect(
      roomAfterLeave?.players.some((player) => player.id === guestId),
    ).toBe(false);

    await db
      .insert(usersToRooms)
      .values({ userId: guestId, roomCode })
      .onConflictDoNothing();
  });

  test("removes a player after the grace period expires", async () => {
    const currentApp = requireApp();
    const { guestId, guestSession } = requireUsers();
    const { getRoom } = await import("../services/room.service");

    const client = connectPlayer({
      url: currentApp.url,
      userId: guestId,
      sessionToken: guestSession,
      roomCode,
    });
    clients.push(client);
    await waitForEvent(client, "roomState");
    client.disconnect();

    await new Promise((resolve) => {
      setTimeout(resolve, 400);
    });

    const roomInfo = await getRoom({ code: roomCode });
    expect(roomInfo?.players.some((player) => player.id === guestId)).toBe(
      false,
    );

    await db
      .insert(usersToRooms)
      .values({ userId: guestId, roomCode })
      .onConflictDoNothing();
  });

  test("does not force lobby players into a game they never joined", async () => {
    const currentApp = requireApp();
    const lateId = crypto.randomUUID();
    const lateSession = `session-${crypto.randomUUID()}`;

    await db.insert(usersTable).values({
      id: lateId,
      nickname: "Late",
      email: `${lateId}@example.test`,
    });
    await db.insert(sessions).values({
      sessionToken: lateSession,
      userId: lateId,
      expires: new Date(Date.now() + 60_000),
    });
    await db.insert(usersToRooms).values({ userId: lateId, roomCode });

    const client = connectPlayer({
      url: currentApp.url,
      userId: lateId,
      sessionToken: lateSession,
      roomCode,
    });
    clients.push(client);

    await waitForEvent(client, "roomState");

    const unexpectedStart = waitForEvent(client, "startGame", 300).then(
      () => "startGame",
      () => "timeout",
    );
    await expect(unexpectedStart).resolves.toBe("timeout");

    await db.delete(usersToRooms).where(eq(usersToRooms.userId, lateId));
    await db.delete(sessions).where(eq(sessions.userId, lateId));
    await db.delete(usersTable).where(eq(usersTable.id, lateId));
  });

  test("rejects room events whose payload user does not match the handshake", async () => {
    const currentApp = requireApp();
    const { hostId, guestId, hostSession } = requireUsers();
    const client = connectPlayer({
      url: currentApp.url,
      userId: hostId,
      sessionToken: hostSession,
      roomCode: "",
    });
    clients.push(client);

    const errorEvent = waitForEvent<string>(client, "error");
    client.on("connect", () => {
      client.emit("connectToRoom", { code: roomCode, userId: guestId });
    });

    await expect(errorEvent).resolves.toBe("Unauthorized");
  });

  test("uses the Redis adapter for room broadcasts", () => {
    const currentApp = requireApp();
    expect(currentApp.io.of("/").adapter.constructor.name).toMatch(/Redis/i);
  });

  test("keeps a disconnected player until the local grace timer expires", async () => {
    const currentApp = requireApp();
    const { guestId, guestSession } = requireUsers();
    const { getRoom } = await import("../services/room.service");

    const client = connectPlayer({
      url: currentApp.url,
      userId: guestId,
      sessionToken: guestSession,
      roomCode,
    });
    clients.push(client);
    await waitForEvent(client, "roomState");
    client.disconnect();

    await new Promise((resolve) => {
      setTimeout(resolve, 50);
    });

    const roomDuringGrace = await getRoom({ code: roomCode });
    expect(
      roomDuringGrace?.players.some((player) => player.id === guestId),
    ).toBe(true);

    await new Promise((resolve) => {
      setTimeout(resolve, 400);
    });

    const roomAfterGrace = await getRoom({ code: roomCode });
    expect(
      roomAfterGrace?.players.some((player) => player.id === guestId),
    ).toBe(false);

    await db
      .insert(usersToRooms)
      .values({ userId: guestId, roomCode })
      .onConflictDoNothing();
  });

  test("rejects votes whose payload user does not match the handshake", async () => {
    const currentApp = requireApp();
    const { hostId, guestId, hostSession } = requireUsers();
    const client = connectPlayer({
      url: currentApp.url,
      userId: hostId,
      sessionToken: hostSession,
      roomCode,
      gameId: String(gameId),
    });
    clients.push(client);
    await waitForEvent(client, "roomState");

    const errorEvent = waitForEvent<string>(client, "error");
    client.emit("voteSubmitted", {
      gameId,
      questionId: 1,
      generationId: 1,
      userId: guestId,
    });

    await expect(errorEvent).resolves.toBe("Unauthorized");
  });

  test("records a face-off vote and restores it on reconnect", async () => {
    const currentApp = requireApp();
    const playerIds = [
      crypto.randomUUID(),
      crypto.randomUUID(),
      crypto.randomUUID(),
    ];
    const sessionTokens = playerIds.map(
      (playerId) => `session-${playerId}-${crypto.randomUUID()}`,
    );
    const voteRoomCode = crypto.randomBytes(4).toString("hex");

    await db.insert(usersTable).values(
      playerIds.map((id, index) => ({
        id,
        nickname: `Voter ${String(index + 1)}`,
        email: `${id}@example.test`,
      })),
    );
    await db.insert(sessions).values(
      playerIds.map((userId, index) => ({
        sessionToken: sessionTokens[index] ?? "",
        userId,
        expires: new Date(Date.now() + 60_000),
      })),
    );
    await db.insert(rooms).values({
      code: voteRoomCode,
      hostId: playerIds[0],
    });
    await db.insert(usersToRooms).values(
      playerIds.map((userId) => ({
        userId,
        roomCode: voteRoomCode,
      })),
    );
    const createdGames = await db
      .insert(games)
      .values({
        roomCode: voteRoomCode,
        state: JSON.stringify({
          value: "faceOff",
          context: { questionIdx: 0, round: 1, playerCount: 3 },
        }),
        round: 1,
      })
      .returning();
    const voteGame = createdGames[0];
    if (!voteGame) {
      throw new Error("Failed to create vote integration game");
    }
    await db.insert(usersToGames).values(
      playerIds.map((userId) => ({
        userId,
        gameId: voteGame.id,
      })),
    );
    const createdQuestions = await db
      .insert(questions)
      .values({ text: "Vote integration prompt" })
      .returning();
    const question = createdQuestions[0];
    if (!question) {
      throw new Error("Failed to create vote integration question");
    }
    await db.insert(questionsToGames).values({
      questionId: question.id,
      gameId: voteGame.id,
      round: 1,
      player1: playerIds[0] ?? "",
      player2: playerIds[1] ?? "",
    });
    const createdGenerations = await db
      .insert(generations)
      .values([
        {
          userId: playerIds[0] ?? "",
          gameId: voteGame.id,
          questionId: question.id,
          text: "one",
          imageUrl: "https://example.test/1.png",
          selected: true,
        },
        {
          userId: playerIds[1] ?? "",
          gameId: voteGame.id,
          questionId: question.id,
          text: "two",
          imageUrl: "https://example.test/2.png",
          selected: true,
        },
      ])
      .returning();
    const generation = createdGenerations[0];
    if (!generation) {
      throw new Error("Failed to create vote integration generations");
    }

    const voter = connectPlayer({
      url: currentApp.url,
      userId: playerIds[2] ?? "",
      sessionToken: sessionTokens[2] ?? "",
      roomCode: voteRoomCode,
      gameId: String(voteGame.id),
    });
    clients.push(voter);
    await waitForEvent(voter, "gameState");

    const votedPlayers = waitForEvent<{ user: { id: string } }[]>(
      voter,
      "votedPlayers",
    );
    const faceOffAdvance = waitForEvent<{ type: string }>(voter, "serverEvent");
    voter.emit("voteSubmitted", {
      gameId: voteGame.id,
      questionId: question.id,
      generationId: generation.id,
      userId: playerIds[2] ?? "",
    });

    await expect(votedPlayers).resolves.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          user: expect.objectContaining({ id: playerIds[2] }),
        }),
      ]),
    );
    await expect(faceOffAdvance).resolves.toMatchObject({ type: "NEXT" });

    voter.disconnect();
    const reconnected = connectPlayer({
      url: currentApp.url,
      userId: playerIds[2] ?? "",
      sessionToken: sessionTokens[2] ?? "",
      roomCode: voteRoomCode,
      gameId: String(voteGame.id),
    });
    clients.push(reconnected);

    const restored = await waitForEvent<{
      faceOffComplete: boolean;
      votedPlayers: { user: { id: string } }[];
    }>(reconnected, "gameState");
    expect(restored.faceOffComplete).toBe(true);
    expect(
      restored.votedPlayers.some((entry) => entry.user.id === playerIds[2]),
    ).toBe(true);

    const generationIds = createdGenerations.map((row) => row.id);
    await db.delete(votes).where(inArray(votes.generationId, generationIds));
    await db.delete(generations).where(eq(generations.gameId, voteGame.id));
    await db
      .delete(questionsToGames)
      .where(eq(questionsToGames.gameId, voteGame.id));
    await db.delete(questions).where(eq(questions.id, question.id));
    await db.delete(usersToGames).where(eq(usersToGames.gameId, voteGame.id));
    await db.delete(games).where(eq(games.id, voteGame.id));
    await db
      .delete(usersToRooms)
      .where(eq(usersToRooms.roomCode, voteRoomCode));
    await db.delete(rooms).where(eq(rooms.code, voteRoomCode));
    await db.delete(sessions).where(inArray(sessions.userId, playerIds));
    await db.delete(usersTable).where(inArray(usersTable.id, playerIds));
  });

  test("navigates a reconnecting player from an older game to the active game", async () => {
    const currentApp = requireApp();
    const playerIds = [crypto.randomUUID(), crypto.randomUUID()];
    const sessionTokens = playerIds.map(
      (playerId) => `session-${playerId}-${crypto.randomUUID()}`,
    );
    const nextRoomCode = crypto.randomBytes(4).toString("hex");

    await db.insert(usersTable).values(
      playerIds.map((id, index) => ({
        id,
        nickname: `Next ${String(index + 1)}`,
        email: `${id}@example.test`,
      })),
    );
    await db.insert(sessions).values(
      playerIds.map((userId, index) => ({
        sessionToken: sessionTokens[index] ?? "",
        userId,
        expires: new Date(Date.now() + 60_000),
      })),
    );
    await db.insert(rooms).values({
      code: nextRoomCode,
      hostId: playerIds[0],
    });
    await db.insert(usersToRooms).values(
      playerIds.map((userId) => ({
        userId,
        roomCode: nextRoomCode,
      })),
    );

    const createdOldGames = await db
      .insert(games)
      .values({
        roomCode: nextRoomCode,
        state: "START_GAME",
        round: 1,
        completedAt: new Date(),
      })
      .returning();
    const oldGame = createdOldGames[0];
    if (!oldGame) {
      throw new Error("Failed to create previous integration game");
    }
    const createdNewGames = await db
      .insert(games)
      .values({
        roomCode: nextRoomCode,
        state: "START_GAME",
        round: 1,
      })
      .returning();
    const newGame = createdNewGames[0];
    if (!newGame) {
      throw new Error("Failed to create next integration game");
    }
    await db.insert(usersToGames).values(
      playerIds.flatMap((userId) => [
        { userId, gameId: oldGame.id },
        { userId, gameId: newGame.id },
      ]),
    );

    const reconnected = connectPlayer({
      url: currentApp.url,
      userId: playerIds[1] ?? "",
      sessionToken: sessionTokens[1] ?? "",
      roomCode: nextRoomCode,
      gameId: String(oldGame.id),
    });
    clients.push(reconnected);

    const [nextGameId, gameState] = await Promise.all([
      waitForEvent<number>(reconnected, "playAnotherGame"),
      waitForEvent<{ game: { id: number } }>(reconnected, "gameState"),
    ]);
    expect(nextGameId).toBe(newGame.id);
    expect(gameState.game.id).toBe(newGame.id);

    await db
      .delete(usersToGames)
      .where(inArray(usersToGames.gameId, [oldGame.id, newGame.id]));
    await db.delete(games).where(inArray(games.id, [oldGame.id, newGame.id]));
    await db
      .delete(usersToRooms)
      .where(eq(usersToRooms.roomCode, nextRoomCode));
    await db.delete(rooms).where(eq(rooms.code, nextRoomCode));
    await db.delete(sessions).where(inArray(sessions.userId, playerIds));
    await db.delete(usersTable).where(inArray(usersTable.id, playerIds));
  });

  test("resyncs an older game when the player is not in the newer active game", async () => {
    const currentApp = requireApp();
    const playerIds = [crypto.randomUUID(), crypto.randomUUID()];
    const sessionTokens = playerIds.map(
      (playerId) => `session-${playerId}-${crypto.randomUUID()}`,
    );
    const olderRoomCode = crypto.randomBytes(4).toString("hex");

    await db.insert(usersTable).values(
      playerIds.map((id, index) => ({
        id,
        nickname: `Older ${String(index + 1)}`,
        email: `${id}@example.test`,
      })),
    );
    await db.insert(sessions).values(
      playerIds.map((userId, index) => ({
        sessionToken: sessionTokens[index] ?? "",
        userId,
        expires: new Date(Date.now() + 60_000),
      })),
    );
    await db.insert(rooms).values({
      code: olderRoomCode,
      hostId: playerIds[0],
    });
    await db.insert(usersToRooms).values(
      playerIds.map((userId) => ({
        userId,
        roomCode: olderRoomCode,
      })),
    );

    const createdOldGames = await db
      .insert(games)
      .values({
        roomCode: olderRoomCode,
        state: "START_GAME",
        round: 1,
        completedAt: new Date(),
      })
      .returning();
    const oldGame = createdOldGames[0];
    if (!oldGame) {
      throw new Error("Failed to create older integration game");
    }
    const createdNewGames = await db
      .insert(games)
      .values({
        roomCode: olderRoomCode,
        state: "START_GAME",
        round: 1,
      })
      .returning();
    const newGame = createdNewGames[0];
    if (!newGame) {
      throw new Error("Failed to create newer integration game");
    }
    await db.insert(usersToGames).values([
      { userId: playerIds[0] ?? "", gameId: oldGame.id },
      { userId: playerIds[1] ?? "", gameId: oldGame.id },
      { userId: playerIds[0] ?? "", gameId: newGame.id },
    ]);

    const reconnected = connectPlayer({
      url: currentApp.url,
      userId: playerIds[1] ?? "",
      sessionToken: sessionTokens[1] ?? "",
      roomCode: olderRoomCode,
      gameId: String(oldGame.id),
    });
    clients.push(reconnected);

    const unexpectedNavigate = waitForEvent(
      reconnected,
      "playAnotherGame",
      300,
    ).then(
      () => "playAnotherGame",
      () => "timeout",
    );
    const gameState = await waitForEvent<{ game: { id: number } }>(
      reconnected,
      "gameState",
    );
    expect(gameState.game.id).toBe(oldGame.id);
    await expect(unexpectedNavigate).resolves.toBe("timeout");

    await db
      .delete(usersToGames)
      .where(inArray(usersToGames.gameId, [oldGame.id, newGame.id]));
    await db.delete(games).where(inArray(games.id, [oldGame.id, newGame.id]));
    await db
      .delete(usersToRooms)
      .where(eq(usersToRooms.roomCode, olderRoomCode));
    await db.delete(rooms).where(eq(rooms.code, olderRoomCode));
    await db.delete(sessions).where(inArray(sessions.userId, playerIds));
    await db.delete(usersTable).where(inArray(usersTable.id, playerIds));
  });

  test("keeps a later completed game when an earlier game is still unfinished", async () => {
    const currentApp = requireApp();
    const playerIds = [crypto.randomUUID(), crypto.randomUUID()];
    const sessionTokens = playerIds.map(
      (playerId) => `session-${playerId}-${crypto.randomUUID()}`,
    );
    const laterRoomCode = crypto.randomBytes(4).toString("hex");

    await db.insert(usersTable).values(
      playerIds.map((id, index) => ({
        id,
        nickname: `Later ${String(index + 1)}`,
        email: `${id}@example.test`,
      })),
    );
    await db.insert(sessions).values(
      playerIds.map((userId, index) => ({
        sessionToken: sessionTokens[index] ?? "",
        userId,
        expires: new Date(Date.now() + 60_000),
      })),
    );
    await db.insert(rooms).values({
      code: laterRoomCode,
      hostId: playerIds[0],
    });
    await db.insert(usersToRooms).values(
      playerIds.map((userId) => ({
        userId,
        roomCode: laterRoomCode,
      })),
    );

    const createdOldGames = await db
      .insert(games)
      .values({
        roomCode: laterRoomCode,
        state: "START_GAME",
        round: 1,
      })
      .returning();
    const oldGame = createdOldGames[0];
    if (!oldGame) {
      throw new Error("Failed to create unfinished integration game");
    }
    const createdNewGames = await db
      .insert(games)
      .values({
        roomCode: laterRoomCode,
        state: "START_GAME",
        round: 1,
        completedAt: new Date(),
      })
      .returning();
    const newGame = createdNewGames[0];
    if (!newGame) {
      throw new Error("Failed to create later integration game");
    }
    await db.insert(usersToGames).values(
      playerIds.flatMap((userId) => [
        { userId, gameId: oldGame.id },
        { userId, gameId: newGame.id },
      ]),
    );

    const reconnected = connectPlayer({
      url: currentApp.url,
      userId: playerIds[1] ?? "",
      sessionToken: sessionTokens[1] ?? "",
      roomCode: laterRoomCode,
      gameId: String(newGame.id),
    });
    clients.push(reconnected);

    const unexpectedNavigate = waitForEvent(
      reconnected,
      "playAnotherGame",
      300,
    ).then(
      () => "playAnotherGame",
      () => "timeout",
    );
    const gameState = await waitForEvent<{ game: { id: number } }>(
      reconnected,
      "gameState",
    );
    expect(gameState.game.id).toBe(newGame.id);
    await expect(unexpectedNavigate).resolves.toBe("timeout");

    await db
      .delete(usersToGames)
      .where(inArray(usersToGames.gameId, [oldGame.id, newGame.id]));
    await db.delete(games).where(inArray(games.id, [oldGame.id, newGame.id]));
    await db
      .delete(usersToRooms)
      .where(eq(usersToRooms.roomCode, laterRoomCode));
    await db.delete(rooms).where(eq(rooms.code, laterRoomCode));
    await db.delete(sessions).where(inArray(sessions.userId, playerIds));
    await db.delete(usersTable).where(inArray(usersTable.id, playerIds));
  });
});
