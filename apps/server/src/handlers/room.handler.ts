import type { Server, Socket } from "socket.io";

import type { ClientToServerEvents, ServerToClientEvents } from "../types";
import { getRoom, joinRoom } from "../services/room.service";
import { getSocketHandshakeAuth, handleSocketError } from "../utils";
import { parseConnectToRoom, parseLeaveRoom } from "../parse";
import { cancelRoomDisconnect } from "./connection.handler";
import {
  markRoomLeft,
  markRoomMember,
  withRoomPresence,
} from "../helpers/disconnect-grace";
import {
  releaseRoomMembership,
  resolveActiveGameId,
} from "../helpers/room-membership";

function requireHandshakeUser(
  socket: Socket<ClientToServerEvents, ServerToClientEvents>,
  payloadUserId: string,
): string {
  const { userId } = getSocketHandshakeAuth(socket);
  if (!userId || userId !== payloadUserId) {
    throw new Error("Unauthorized");
  }
  return userId;
}

export function roomSocketHandlers(
  io: Server<ClientToServerEvents, ServerToClientEvents>,
  socket: Socket<ClientToServerEvents, ServerToClientEvents>,
) {
  socket.on("connectToRoom", async (payload) => {
    let code: string | undefined;
    try {
      const data = parseConnectToRoom(payload);
      code = data.code;
      const userId = requireHandshakeUser(socket, data.userId);
      let roomInfo = await getRoom({ code });

      if (!roomInfo) {
        socket.emit("message", `Unable to connect to room`);
        return;
      }

      const playerInRoom = roomInfo.players.some(
        (player) => player.id === userId,
      );

      if (roomInfo.players.length >= 8 && !playerInRoom) {
        socket.emit("message", "Room is full, unable to join");
        return;
      }

      cancelRoomDisconnect(userId, code);
      await socket.join(code);

      if (!playerInRoom) {
        await joinRoom({ userId: userId, code });
        roomInfo = await getRoom({ code });
      }

      if (!roomInfo) {
        throw new Error("Unable to get room info after join");
      }

      io.to(code).emit("roomState", roomInfo);
    } catch (error) {
      if (error instanceof Error) handleSocketError(error, socket, code);
    }
  });

  socket.on("leaveRoom", async (payload) => {
    let code: string | undefined;
    try {
      const { userId: payloadUserId, code: roomCode } = parseLeaveRoom(payload);
      code = roomCode;
      const userId = requireHandshakeUser(socket, payloadUserId);

      markRoomLeft(userId, roomCode);

      await withRoomPresence(userId, roomCode, async () => {
        try {
          const resolvedGameId = await resolveActiveGameId(roomCode);
          const roomInfo = await releaseRoomMembership({
            userId,
            roomCode,
            ...(resolvedGameId === undefined ? {} : { gameId: resolvedGameId }),
          });

          await socket.leave(roomCode);

          if (!roomInfo) {
            return;
          }

          socket.to(roomCode).emit("roomState", roomInfo);
        } catch (error) {
          markRoomMember(userId, roomCode);
          throw error;
        }
      });
    } catch (error) {
      if (error instanceof Error) handleSocketError(error, socket, code);
    }
  });
}
