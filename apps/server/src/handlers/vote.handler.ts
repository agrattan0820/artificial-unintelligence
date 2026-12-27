import type { Server, Socket } from "socket.io";

import type { ClientToServerEvents, ServerToClientEvents } from "../types";
import { getSocketHandshakeAuth, handleSocketError } from "../utils";
import { getGameInfo } from "../services/game.service";
import { submitVoteForFaceOff } from "../services/vote.service";
import { parseVoteSubmitted } from "../parse";

export function voteSocketHandlers(
  io: Server<ClientToServerEvents, ServerToClientEvents>,
  socket: Socket<ClientToServerEvents, ServerToClientEvents>,
) {
  socket.on("voteSubmitted", async (payload) => {
    try {
      const data = parseVoteSubmitted(payload);
      const { userId } = getSocketHandshakeAuth(socket);
      if (!userId || userId !== data.userId) {
        throw new Error("Unauthorized");
      }

      const gameInfo = await getGameInfo({ gameId: data.gameId });
      if (!gameInfo) {
        socket.emit("error", `Unable to find game with gameId`);
        return;
      }

      const result = await submitVoteForFaceOff({
        gameId: data.gameId,
        questionId: data.questionId,
        userId,
        generationId: data.generationId,
      });

      io.to(result.roomCode).emit("votedPlayers", result.questionVotes);

      if (result.justCompleted) {
        io.to(result.roomCode).emit("serverEvent", {
          type: "NEXT",
        });
      }
    } catch (error) {
      if (error instanceof Error)
        handleSocketError(
          error,
          socket,
          getSocketHandshakeAuth(socket).roomCode,
        );
    }
  });
}
