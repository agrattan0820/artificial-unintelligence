import type { Server, Socket } from "socket.io";

import { checkRoomForUserAndAdd, getRoom } from "../services/room.service";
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
  listPersistedPendingDisconnects,
  persistPendingDisconnect,
} from "../helpers/pending-disconnect-store";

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

async function finalizeDisconnect({
  io,
  userId,
  roomCode,
  gameId,
  isCancelled,
}: {
  io: GameServer;
  userId: string;
  roomCode: string;
  gameId?: string;
  isCancelled: () => boolean;
}) {
  if (
    isCancelled() ||
    (await userStillConnectedToRoom({ io, userId, roomCode }))
  ) {
    await clearPersistedPendingDisconnect(userId, roomCode);
    return;
  }

  const roomInfo = await releaseRoomMembership({
    userId,
    roomCode,
    ...(gameId === undefined ? {} : { gameId }),
  });

  if (
    isCancelled() ||
    (await userStillConnectedToRoom({ io, userId, roomCode }))
  ) {
    await checkRoomForUserAndAdd({ userId, roomCode });
    const restoredRoom = await getRoom({ code: roomCode });
    if (restoredRoom) {
      io.to(roomCode).emit("roomState", restoredRoom);
    }
    await clearPersistedPendingDisconnect(userId, roomCode);
    return;
  }

  await clearPersistedPendingDisconnect(userId, roomCode);

  if (!roomInfo) {
    return;
  }

  io.to(roomCode).emit("roomState", roomInfo);
}

async function emitGameSnapshot({
  socket,
  userId,
  roomCode,
  gameId,
}: {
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
  if (!playerInGame) {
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
}

async function scheduleRoomDisconnect({
  io,
  userId,
  roomCode,
  gameId,
  graceMs = getDisconnectGraceMs(),
}: {
  io: GameServer;
  userId: string;
  roomCode: string;
  gameId?: string;
  graceMs?: number;
}) {
  schedulePendingDisconnect({
    userId,
    roomCode,
    graceMs,
    ...(gameId === undefined ? {} : { gameId }),
    onExpire: async (isCancelled) => {
      try {
        const roomInfo = await getRoom({ code: roomCode });
        if (!roomInfo) {
          await clearPersistedPendingDisconnect(userId, roomCode);
          return;
        }

        await finalizeDisconnect({
          io,
          userId,
          roomCode,
          isCancelled,
          ...(gameId === undefined ? {} : { gameId }),
        });
      } catch (error) {
        if (error instanceof Error) {
          console.error("Socket Error: ", error);
        }
      }
    },
  });

  await persistPendingDisconnect({
    userId,
    roomCode,
    graceMs,
    ...(gameId === undefined ? {} : { gameId }),
  });

  if (!hasPendingDisconnect(userId, roomCode)) {
    await clearPersistedPendingDisconnect(userId, roomCode);
  }
}

export async function restorePendingDisconnects(io: GameServer) {
  const persisted = await listPersistedPendingDisconnects();
  const now = Date.now();

  for (const pending of persisted) {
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
        ...(pending.gameId === undefined ? {} : { gameId: pending.gameId }),
      });
      continue;
    }

    await scheduleRoomDisconnect({
      io,
      userId: pending.userId,
      roomCode: pending.roomCode,
      graceMs: remainingMs,
      ...(pending.gameId === undefined ? {} : { gameId: pending.gameId }),
    });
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
