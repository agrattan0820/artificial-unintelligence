import type { Server, Socket } from "socket.io";

import type { ClientToServerEvents, ServerToClientEvents } from "../types";
import { getSocketHandshakeAuth, handleSocketError } from "../utils";
import { getGameInfo } from "../services/game.service";
import {
  getFaceOffGenerations,
  filterFaceOffGenerationsByQuestionId,
} from "../services/generation.service";
import {
  createVote,
  getVotesByQuestionId,
  createVoteMap,
  saveVotePoints,
} from "../services/vote.service";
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

      const existingVotes = await getVotesByQuestionId({
        questionId: data.questionId,
        gameId: data.gameId,
      });
      if (existingVotes.some((entry) => entry.user.id === userId)) {
        io.to(gameInfo.game.roomCode).emit("votedPlayers", existingVotes);
        return;
      }

      await createVote({
        userId,
        generationId: data.generationId,
      });

      const questionVotes = await getVotesByQuestionId({
        questionId: data.questionId,
        gameId: data.gameId,
      });

      io.to(gameInfo.game.roomCode).emit("votedPlayers", questionVotes);

      const totalNeeded = gameInfo.players.length - 2; // assuming 3+ players
      const currentAmount = questionVotes.length;

      if (currentAmount >= totalNeeded) {
        const faceOffGenerations = await getFaceOffGenerations({
          gameId: data.gameId,
          round: gameInfo.game.round,
        });

        const filteredGenerations = filterFaceOffGenerationsByQuestionId({
          questionId: data.questionId,
          faceOffGenerations,
        });

        const voteMap = createVoteMap({
          generations: filteredGenerations,
          userVotes: questionVotes,
        });

        await saveVotePoints({
          voteMap,
          totalVotes: questionVotes.length,
          gameId: data.gameId,
        });

        io.to(gameInfo.game.roomCode).emit("serverEvent", {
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
