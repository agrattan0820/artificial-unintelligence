import type { Server, Socket } from "socket.io";

import type { ClientToServerEvents, ServerToClientEvents } from "../types";
import { getRoom, joinRoom } from "../services/room.service";
import { getSocketHandshakeAuth, handleSocketError } from "../utils";
import { parseConnectToRoom, parseLeaveRoom } from "../parse";
import { cancelRoomDisconnect } from "./connection.handler";
import { releaseRoomMembership } from "../helpers/room-membership";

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

      await cancelRoomDisconnect(userId, code);

      if (!playerInRoom) {
        await joinRoom({ userId: userId, code });
        roomInfo = await getRoom({ code });
      }

      if (!roomInfo) {
        throw new Error("Unable to get room info after join");
      }

      await socket.join(code);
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
      await cancelRoomDisconnect(userId, roomCode);

      const { gameId } = getSocketHandshakeAuth(socket);
      const roomInfo = await releaseRoomMembership({
        userId,
        roomCode: code,
        ...(gameId === undefined ? {} : { gameId }),
      });

      await socket.leave(code);

      if (!roomInfo) {
        return;
      }

      socket.to(code).emit("roomState", roomInfo);
    } catch (error) {
      if (error instanceof Error) handleSocketError(error, socket, code);
    }
  });
}
