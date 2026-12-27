import type { Server, Socket } from "socket.io";

import { checkRoomForUserAndAdd, getRoom } from "../services/room.service";
import { getActiveGameForRoom } from "../services/game.service";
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

  const resolvedGameId =
    gameId ??
    (await getActiveGameForRoom({ roomCode }))?.id.toString() ??
    undefined;

  const roomInfo = await releaseRoomMembership({
    userId,
    roomCode,
    ...(resolvedGameId === undefined ? {} : { gameId: resolvedGameId }),
  });

  if (
    isCancelled() ||
    (await userStillConnectedToRoom({ io, userId, roomCode }))
  ) {
    const restoredRoom = await checkRoomForUserAndAdd({ userId, roomCode });
    if (restoredRoom) {
      io.to(roomCode).emit("roomState", restoredRoom);
    }
    return;
  }

  if (!roomInfo) {
    return;
  }

  io.to(roomCode).emit("roomState", roomInfo);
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
  const { roomCode, userId } = getSocketHandshakeAuth(socket);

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
