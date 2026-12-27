import type { Server, Socket } from "socket.io";

import {
  checkRoomForUserAndAdd,
  getRoom,
  updateRoomHost,
} from "../services/room.service";
import {
  getJoinedRoomCodes,
  getSocketHandshakeAuth,
  handleSocketError,
} from "../utils";
import type { ClientToServerEvents, ServerToClientEvents } from "../types";
import {
  hasLeftRoom,
  markRoomMember,
  schedulePendingDisconnect,
  withRoomPresence,
  type DisconnectFinalizeStatus,
} from "../helpers/disconnect-grace";
import {
  deleteActiveGameCache,
  releaseRoomMembership,
  resolveActiveGameId,
} from "../helpers/room-membership";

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

async function shouldKeepMembership({
  io,
  userId,
  roomCode,
  status,
}: {
  io: GameServer;
  userId: string;
  roomCode: string;
  status: DisconnectFinalizeStatus;
}): Promise<boolean> {
  if (status.hasLeft() || hasLeftRoom(userId, roomCode)) {
    return false;
  }

  return (
    status.isCancelled() ||
    (await userStillConnectedToRoom({ io, userId, roomCode }))
  );
}

async function restoreRoomMembership({
  io,
  userId,
  roomCode,
  wasHost,
}: {
  io: GameServer;
  userId: string;
  roomCode: string;
  wasHost: boolean;
}) {
  const restoredRoom = await checkRoomForUserAndAdd({ userId, roomCode });
  if (!restoredRoom) {
    return;
  }

  if (wasHost && restoredRoom.hostId !== userId) {
    await updateRoomHost({ newHostId: userId, roomCode });
    const roomWithHost = await getRoom({ code: roomCode });
    if (roomWithHost) {
      io.to(roomCode).emit("roomState", roomWithHost);
      return;
    }
  }

  io.to(roomCode).emit("roomState", restoredRoom);
}

async function finalizeDisconnect({
  io,
  userId,
  roomCode,
  status,
}: {
  io: GameServer;
  userId: string;
  roomCode: string;
  status: DisconnectFinalizeStatus;
}) {
  await withRoomPresence(userId, roomCode, async () => {
    if (await shouldKeepMembership({ io, userId, roomCode, status })) {
      return;
    }

    const roomBeforeRelease = await getRoom({ code: roomCode });
    if (!roomBeforeRelease) {
      return;
    }

    const wasHost = roomBeforeRelease.hostId === userId;
    const resolvedGameId = await resolveActiveGameId(roomCode);

    const roomInfo = await releaseRoomMembership({
      userId,
      roomCode,
      deleteGameCache: false,
      ...(resolvedGameId === undefined ? {} : { gameId: resolvedGameId }),
    });

    if (await shouldKeepMembership({ io, userId, roomCode, status })) {
      await restoreRoomMembership({ io, userId, roomCode, wasHost });
      return;
    }

    if (!roomInfo) {
      await deleteActiveGameCache({
        roomCode,
        ...(resolvedGameId === undefined ? {} : { gameId: resolvedGameId }),
      });
      return;
    }

    io.to(roomCode).emit("roomState", roomInfo);
  });
}

function scheduleRoomDisconnect({
  io,
  userId,
  roomCode,
}: {
  io: GameServer;
  userId: string;
  roomCode: string;
}) {
  if (hasLeftRoom(userId, roomCode)) {
    return;
  }

  schedulePendingDisconnect({
    userId,
    roomCode,
    onExpire: async (status) => {
      try {
        await finalizeDisconnect({
          io,
          userId,
          roomCode,
          status,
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
  markRoomMember(userId, roomCode);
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
    const { userId, roomCode } = getSocketHandshakeAuth(socket);

    if (!userId) {
      return;
    }

    const roomCodes = new Set(getJoinedRoomCodes(socket));
    if (roomCode && !hasLeftRoom(userId, roomCode)) {
      roomCodes.add(roomCode);
    }

    for (const joinedRoomCode of roomCodes) {
      scheduleRoomDisconnect({
        io,
        userId,
        roomCode: joinedRoomCode,
      });
    }
  });
}
