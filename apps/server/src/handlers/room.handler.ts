import type { Server, Socket } from "socket.io";

import type { ClientToServerEvents, ServerToClientEvents } from "../types";
import {
  findNextHost,
  getRoom,
  joinRoom,
  leaveRoom,
  updateRoomHost,
} from "../services/room.service";
import {
  getSocketHandshakeAuth,
  handleSocketError,
  requireHandshakeUserId,
} from "../utils";
import { parseConnectToRoom, parseLeaveRoom } from "../parse";
import redis from "../redis";

export function roomSocketHandlers(
  _io: Server<ClientToServerEvents, ServerToClientEvents>,
  socket: Socket<ClientToServerEvents, ServerToClientEvents>,
) {
  socket.on("connectToRoom", async (payload) => {
    let code: string | undefined;
    try {
      const data = parseConnectToRoom(payload);
      code = data.code;
      const userId = requireHandshakeUserId(socket, data.userId);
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

      if (!playerInRoom) {
        await joinRoom({ userId: userId, code });
        roomInfo = await getRoom({ code });
      }

      if (!roomInfo) {
        throw new Error("Unable to get room info after join");
      }

      await socket.join(code);
      socket.to(code).emit("roomState", roomInfo);
    } catch (error) {
      if (error instanceof Error) handleSocketError(error, socket, code);
    }
  });

  socket.on("leaveRoom", async (payload) => {
    let code: string | undefined;
    try {
      const { userId: payloadUserId, code: roomCode } = parseLeaveRoom(payload);
      code = roomCode;
      const userId = requireHandshakeUserId(socket, payloadUserId);
      await leaveRoom({ userId, code });
      const roomInfo = await getRoom({ code });

      if (!roomInfo) {
        socket.emit("message", `Unable to get room info when leaving`);
        return;
      }

      // TODO: Make this find new host and game state map deletion reusuable
      if (roomInfo.hostId === userId) {
        const newHost = findNextHost({
          prevHostId: roomInfo.hostId,
          players: roomInfo.players,
        });
        if (!newHost) {
          console.log(`[NO OTHER PLAYERS REMAIN IN ${code}]`);

          const { gameId } = getSocketHandshakeAuth(socket);
          if (gameId) {
            await redis.del(`GAME_${gameId}`);
          }

          return;
        }
        await updateRoomHost({
          newHostId: newHost.id,
          roomCode: code,
        });
      }

      await socket.leave(code);
      socket.to(code).emit("roomState", roomInfo);
    } catch (error) {
      if (error instanceof Error) handleSocketError(error, socket, code);
    }
  });
}
