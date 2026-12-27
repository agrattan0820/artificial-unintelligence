import type { Server, Socket } from "socket.io";

import type { ClientToServerEvents, ServerToClientEvents } from "../types";
import {
  getPersistedFaceOffProgress,
  getSocketHandshakeAuth,
  handleSocketError,
} from "../utils";
import { getGameInfo } from "../services/game.service";
import {
  scoreCompletedFaceOff,
  submitVoteForFaceOff,
} from "../services/vote.service";
import { parseVoteSubmitted } from "../parse";

export async function resumeFaceOffsForGame({
  io,
  gameId,
  roomCode,
  round,
  playerCount,
  gameState,
}: {
  io: Server<ClientToServerEvents, ServerToClientEvents>;
  gameId: number;
  roomCode: string;
  round: number;
  playerCount: number;
  gameState: string;
}) {
  const progress = getPersistedFaceOffProgress(gameState);
  if (!progress.inFaceOff) {
    return;
  }

  const scored = await scoreCompletedFaceOff({
    gameId,
    round,
    questionIdx: progress.questionIdx,
    playerCount,
    gameState,
  });
  if (!scored) {
    return;
  }

  io.to(roomCode).emit("serverEvent", {
    type: "NEXT",
  });
}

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
