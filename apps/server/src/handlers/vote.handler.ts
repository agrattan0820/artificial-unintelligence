import type { Server, Socket } from "socket.io";

import type { ClientToServerEvents, ServerToClientEvents } from "../types";
import { handleSocketError, requireHandshakeUserId } from "../utils";
import { getGameInfo } from "../services/game.service";
import { recordFaceOffVote } from "../services/vote.service";
import { parseVoteSubmitted } from "../parse";

export function voteSocketHandlers(
  _io: Server<ClientToServerEvents, ServerToClientEvents>,
  socket: Socket<ClientToServerEvents, ServerToClientEvents>,
) {
  socket.on("voteSubmitted", async (payload) => {
    try {
      const data = parseVoteSubmitted(payload);
      const userId = requireHandshakeUserId(socket, data.userId);
      const gameInfo = await getGameInfo({ gameId: data.gameId });

      if (!gameInfo) {
        socket.emit("error", `Unable to find game with gameId`);
        return;
      }

      const { questionVotes, duplicate, current, advance } =
        await recordFaceOffVote({
          gameId: data.gameId,
          questionId: data.questionId,
          userId,
          generationId: data.generationId,
        });

      if (!duplicate || current) {
        socket.emit("votedPlayers", questionVotes);
      }
      if (!duplicate) {
        socket.to(gameInfo.game.roomCode).emit("votedPlayers", questionVotes);
      }

      if (advance) {
        const nextEvent = {
          type: "NEXT" as const,
          questionId: data.questionId,
        };
        socket.emit("serverEvent", nextEvent);
        if (!duplicate) {
          socket.to(gameInfo.game.roomCode).emit("serverEvent", nextEvent);
        }
      }
    } catch (error) {
      if (error instanceof Error) handleSocketError(error, socket);
    }
  });
}
