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
  schedulePendingDisconnect,
} from "../helpers/disconnect-grace";
import { releaseRoomMembership } from "../helpers/room-membership";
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
    return;
  }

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

function scheduleRoomDisconnect({
  io,
  userId,
  roomCode,
  gameId,
}: {
  io: GameServer;
  userId: string;
  roomCode: string;
  gameId?: string;
}) {
  schedulePendingDisconnect({
    userId,
    roomCode,
    ...(gameId === undefined ? {} : { gameId }),
    onExpire: async (isCancelled) => {
      try {
        const roomInfo = await getRoom({ code: roomCode });
        if (!roomInfo) {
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
}

export function cancelRoomDisconnect(userId: string, roomCode: string) {
  cancelPendingDisconnect(userId, roomCode);
}

export async function checkIfExistingUser(io: GameServer, socket: GameSocket) {
  const { roomCode, userId, gameId } = getSocketHandshakeAuth(socket);

  if (roomCode) {
    await socket.join(roomCode);

    if (userId) {
      cancelRoomDisconnect(userId, roomCode);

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

    scheduleRoomDisconnect({
      io,
      userId,
      roomCode,
      ...(gameId === undefined ? {} : { gameId }),
    });
  });
}
