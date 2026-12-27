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
  schedulePendingDisconnect,
} from "../helpers/disconnect-grace";
import { releaseRoomMembership } from "../helpers/room-membership";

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
}: {
  io: GameServer;
  userId: string;
  roomCode: string;
  gameId?: string;
}) {
  if (await userStillConnectedToRoom({ io, userId, roomCode })) {
    return;
  }

  const roomInfo = await releaseRoomMembership({
    userId,
    roomCode,
    ...(gameId === undefined ? {} : { gameId }),
  });

  if (!roomInfo) {
    return;
  }

  io.to(roomCode).emit("roomState", roomInfo);
}

async function emitGameSnapshot({
  socket,
  roomCode,
  gameId,
}: {
  socket: GameSocket;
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

  const gamePageInfo = await getGamePageInfo({
    game: gameInfo.game,
    players: gameInfo.players,
  });

  socket.emit("startGame", gameInfo.game.id);
  socket.emit("gameState", gamePageInfo);
}

export async function checkIfExistingUser(io: GameServer, socket: GameSocket) {
  const { roomCode, userId, gameId } = getSocketHandshakeAuth(socket);

  if (roomCode) {
    await socket.join(roomCode);

    if (userId) {
      cancelPendingDisconnect(userId, roomCode);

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

    schedulePendingDisconnect({
      userId,
      roomCode,
      onExpire: async () => {
        try {
          const roomInfo = await getRoom({ code: roomCode });
          if (!roomInfo) {
            return;
          }

          await finalizeDisconnect({
            io,
            userId,
            roomCode,
            ...(gameId === undefined ? {} : { gameId }),
          });
        } catch (error) {
          if (error instanceof Error) {
            handleSocketError(error, socket, roomCode);
          }
        }
      },
    });
  });
}
