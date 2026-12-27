import crypto from "node:crypto";
import type { Server, Socket } from "socket.io";

import {
  checkRoomForUserAndAdd,
  getRoom,
  updateRoomHost,
} from "../services/room.service";
import {
  getActiveGameForRoom,
  getGameInfo,
  getGamePageInfo,
} from "../services/game.service";
import { getSocketHandshakeAuth, handleSocketError } from "../utils";
import type { ClientToServerEvents, ServerToClientEvents } from "../types";
import {
  cancelPendingDisconnect,
  getDisconnectGraceMs,
  hasPendingDisconnect,
  schedulePendingDisconnect,
} from "../helpers/disconnect-grace";
import { releaseRoomMembership } from "../helpers/room-membership";
import {
  clearPersistedPendingDisconnect,
  getPersistedPendingDisconnect,
  listPersistedPendingDisconnects,
  allocatePendingDisconnectGeneration,
  persistPendingDisconnect,
} from "../helpers/pending-disconnect-store";
import redis from "../redis";
import { resumeFaceOffsForGame } from "./vote.handler";

type GameServer = Server<ClientToServerEvents, ServerToClientEvents>;
type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

async function userStillConnectedToRoom({
  io,
  userId,
  roomCode,
}: {
  io: GameServer;
  userId: string;
  roomCode: string;
}): Promise<boolean> {
  const sockets = await io.in(roomCode).fetchSockets();
  return sockets.some(
    (connectedSocket) =>
      getSocketHandshakeAuth(connectedSocket).userId === userId,
  );
}

async function restoreReleasedMembership({
  io,
  userId,
  roomCode,
  previousHostId,
  gameId,
  cachedGameState,
}: {
  io: GameServer;
  userId: string;
  roomCode: string;
  previousHostId: string | null | undefined;
  gameId?: string;
  cachedGameState: string | null;
}) {
  await checkRoomForUserAndAdd({ userId, roomCode });

  if (previousHostId === userId) {
    await updateRoomHost({
      newHostId: userId,
      roomCode,
    });
  }

  if (gameId && cachedGameState) {
    const currentCache = await redis.get(`GAME_${gameId}`);
    if (!currentCache) {
      await redis.set(`GAME_${gameId}`, cachedGameState);
      await redis.expire(`GAME_${gameId}`, 3600);
    }
  }

  const restoredRoom = await getRoom({ code: roomCode });
  if (restoredRoom) {
    io.to(roomCode).emit("roomState", restoredRoom);
  }
}

async function finalizeDisconnect({
  io,
  userId,
  roomCode,
  gameId,
  token,
  isCancelled,
}: {
  io: GameServer;
  userId: string;
  roomCode: string;
  gameId?: string;
  token?: string;
  isCancelled: () => boolean;
}) {
  if (
    isCancelled() ||
    (await userStillConnectedToRoom({ io, userId, roomCode }))
  ) {
    await clearPersistedPendingDisconnect(userId, roomCode, token);
    return;
  }

  const roomBeforeRelease = await getRoom({ code: roomCode });
  const resolvedGameId =
    gameId ??
    (await getActiveGameForRoom({ roomCode }))?.id.toString() ??
    undefined;
  const cachedGameState = resolvedGameId
    ? await redis.get(`GAME_${resolvedGameId}`)
    : null;

  const roomInfo = await releaseRoomMembership({
    userId,
    roomCode,
    ...(resolvedGameId === undefined ? {} : { gameId: resolvedGameId }),
  });

  if (
    isCancelled() ||
    (await userStillConnectedToRoom({ io, userId, roomCode }))
  ) {
    await restoreReleasedMembership({
      io,
      userId,
      roomCode,
      previousHostId: roomBeforeRelease?.hostId,
      cachedGameState,
      ...(resolvedGameId === undefined ? {} : { gameId: resolvedGameId }),
    });
    await clearPersistedPendingDisconnect(userId, roomCode, token);
    return;
  }

  await clearPersistedPendingDisconnect(userId, roomCode, token);

  if (!roomInfo) {
    return;
  }

  io.to(roomCode).emit("roomState", roomInfo);
}

async function emitGameSnapshot({
  io,
  socket,
  userId,
  roomCode,
  gameId,
}: {
  io: GameServer;
  socket: GameSocket;
  userId: string;
  roomCode: string;
  gameId?: string;
}) {
  const activeGame =
    gameId !== undefined && gameId !== ""
      ? await getGameInfo({ gameId: Number(gameId) })
      : null;
  const roomGame =
    activeGame?.game ?? (await getActiveGameForRoom({ roomCode })) ?? null;

  if (!roomGame) {
    return;
  }

  const gameInfo = await getGameInfo({ gameId: roomGame.id });
  if (!gameInfo) {
    return;
  }

  const playerInGame = gameInfo.players.some((player) => player.id === userId);
  if (!playerInGame || gameInfo.game.roomCode !== roomCode) {
    return;
  }

  const gamePageInfo = await getGamePageInfo({
    game: gameInfo.game,
    players: gameInfo.players,
  });

  if (!gameId) {
    socket.emit("startGame", gameInfo.game.id);
  }
  socket.emit("gameState", gamePageInfo);

  try {
    await resumeFaceOffsForGame({
      io,
      gameId: gameInfo.game.id,
      roomCode: gameInfo.game.roomCode,
      round: gameInfo.game.round,
      playerCount: gameInfo.players.length,
      gameState: gameInfo.game.state,
    });
  } catch (error) {
    if (error instanceof Error) {
      console.error(
        `Failed to resume face-off scoring for game ${String(gameInfo.game.id)}`,
        error,
      );
    }
  }
}

async function pendingDisconnectWasSuperseded({
  userId,
  roomCode,
  token,
  persisted,
}: {
  userId: string;
  roomCode: string;
  token: string;
  persisted: boolean;
}): Promise<boolean> {
  if (!process.env.REDIS_URL || !persisted) {
    return false;
  }

  const current = await getPersistedPendingDisconnect(userId, roomCode);
  return current?.token !== token;
}

async function scheduleRoomDisconnect({
  io,
  userId,
  roomCode,
  gameId,
  graceMs = getDisconnectGraceMs(),
  token = crypto.randomUUID(),
  generation,
}: {
  io: GameServer;
  userId: string;
  roomCode: string;
  gameId?: string;
  graceMs?: number;
  token?: string;
  generation?: number;
}) {
  let persisted = false;

  schedulePendingDisconnect({
    userId,
    roomCode,
    graceMs,
    ...(gameId === undefined ? {} : { gameId }),
    onExpire: async (isCancelled) => {
      try {
        if (
          await pendingDisconnectWasSuperseded({
            userId,
            roomCode,
            token,
            persisted,
          })
        ) {
          return;
        }

        const roomInfo = await getRoom({ code: roomCode });
        if (!roomInfo) {
          await clearPersistedPendingDisconnect(userId, roomCode, token);
          return;
        }

        await finalizeDisconnect({
          io,
          userId,
          roomCode,
          isCancelled,
          token,
          ...(gameId === undefined ? {} : { gameId }),
        });
      } catch (error) {
        if (error instanceof Error) {
          console.error("Socket Error: ", error);
        }
      }
    },
  });

  const resolvedGeneration =
    generation ?? (await allocatePendingDisconnectGeneration(userId, roomCode));
  await persistPendingDisconnect({
    userId,
    roomCode,
    graceMs,
    token,
    generation: resolvedGeneration,
    ...(gameId === undefined ? {} : { gameId }),
  });
  persisted = Boolean(process.env.REDIS_URL);

  if (!hasPendingDisconnect(userId, roomCode)) {
    await clearPersistedPendingDisconnect(userId, roomCode, token);
  }
}

export async function restorePendingDisconnects(io: GameServer) {
  const persisted = await listPersistedPendingDisconnects();
  const now = Date.now();

  for (const pending of persisted) {
    try {
      if (
        await userStillConnectedToRoom({
          io,
          userId: pending.userId,
          roomCode: pending.roomCode,
        })
      ) {
        await cancelRoomDisconnect(pending.userId, pending.roomCode);
        continue;
      }

      const remainingMs = pending.expiresAt - now;
      if (remainingMs <= 0) {
        await finalizeDisconnect({
          io,
          userId: pending.userId,
          roomCode: pending.roomCode,
          isCancelled: () => false,
          token: pending.token,
          ...(pending.gameId === undefined ? {} : { gameId: pending.gameId }),
        });
        continue;
      }

      await scheduleRoomDisconnect({
        io,
        userId: pending.userId,
        roomCode: pending.roomCode,
        graceMs: remainingMs,
        token: pending.token,
        generation: pending.generation,
        ...(pending.gameId === undefined ? {} : { gameId: pending.gameId }),
      });
    } catch (error) {
      console.error(
        `Failed to restore pending disconnect for ${pending.userId} in ${pending.roomCode}`,
        error,
      );
    }
  }
}

export async function cancelRoomDisconnect(userId: string, roomCode: string) {
  cancelPendingDisconnect(userId, roomCode);
  await clearPersistedPendingDisconnect(userId, roomCode);
}

export async function checkIfExistingUser(io: GameServer, socket: GameSocket) {
  const { roomCode, userId, gameId } = getSocketHandshakeAuth(socket);

  if (roomCode) {
    await socket.join(roomCode);

    if (userId) {
      await cancelRoomDisconnect(userId, roomCode);

      try {
        console.log(`[CHECKING IF ${userId} IS IN ROOM ${roomCode}]`);
        const updatedRoomInfo = await checkRoomForUserAndAdd({
          userId,
          roomCode,
        });
        if (updatedRoomInfo) {
          io.to(roomCode).emit("roomState", updatedRoomInfo);
        }

        await emitGameSnapshot({
          io,
          socket,
          userId,
          roomCode,
          ...(gameId === undefined ? {} : { gameId }),
        });
      } catch (error) {
        if (error instanceof Error) handleSocketError(error, socket, roomCode);
      }
    }
  }
}

export function connectionSocketHandlers(io: GameServer, socket: GameSocket) {
  socket.on("disconnecting", () => {
    const { userId, roomCode, gameId } = getSocketHandshakeAuth(socket);

    if (!userId || !roomCode) {
      return;
    }

    void scheduleRoomDisconnect({
      io,
      userId,
      roomCode,
      ...(gameId === undefined ? {} : { gameId }),
    }).catch((error: unknown) => {
      console.error("Failed to schedule disconnect grace period", error);
    });
  });
}
