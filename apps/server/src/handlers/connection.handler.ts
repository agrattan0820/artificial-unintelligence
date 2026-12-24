import type { Server, Socket } from "socket.io";

import {
  checkRoomForUserAndAdd,
  findNextHost,
  getRoom,
  leaveRoom,
  updateRoomHost,
} from "../services/room.service";
import { getSocketHandshakeAuth, handleSocketError } from "../utils";
import redis from "../redis";
import type { ClientToServerEvents, ServerToClientEvents } from "../types";

export async function checkIfExistingUser(
  _io: Server<ClientToServerEvents, ServerToClientEvents>,
  socket: Socket<ClientToServerEvents, ServerToClientEvents>,
) {
  const { roomCode, userId } = getSocketHandshakeAuth(socket);

  if (roomCode) {
    await socket.join(roomCode);

    if (userId) {
      try {
        console.log(`[CHECKING IF ${userId} IS IN ROOM ${roomCode}]`);
        const updatedRoomInfo = await checkRoomForUserAndAdd({
          userId,
          roomCode,
        });
        if (updatedRoomInfo) {
          socket.emit("roomState", updatedRoomInfo);
          socket.to(roomCode).emit("roomState", updatedRoomInfo);
        }
      } catch (error) {
        if (error instanceof Error) handleSocketError(error, socket, roomCode);
      }
    }
  }
}

export function connectionSocketHandlers(
  _io: Server<ClientToServerEvents, ServerToClientEvents>,
  socket: Socket<ClientToServerEvents, ServerToClientEvents>,
) {
  socket.on("disconnecting", async () => {
    const { userId, roomCode, gameId } = getSocketHandshakeAuth(socket);

    try {
      await Promise.all(
        [...socket.rooms].map(async (room) => {
          if (!userId) {
            return;
          }

          await leaveRoom({
            userId,
            code: room,
          });
          const roomInfo = await getRoom({ code: room });

          if (!roomInfo) {
            socket.emit("error", `Unable to fully disconnect from room`);
            return;
          }

          if (roomInfo.hostId === userId) {
            const newHost = findNextHost({
              prevHostId: roomInfo.hostId,
              players: roomInfo.players,
            });
            if (!newHost) {
              console.log(`[NO OTHER PLAYERS REMAIN IN ${room}]`);

              if (gameId) {
                await redis.del(`GAME_${gameId}`);
              }

              return;
            }
            await updateRoomHost({ newHostId: newHost.id, roomCode: room });
          }

          socket.to(room).emit("roomState", roomInfo);
        }),
      );
    } catch (error) {
      if (error instanceof Error) handleSocketError(error, socket, roomCode);
    }
  });
}
