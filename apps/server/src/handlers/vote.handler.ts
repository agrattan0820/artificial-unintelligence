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
import redis from "../redis";

const VOTE_LOCK_TTL_MS = 5_000;
const inFlightVotes = new Set<string>();

function voteLockKey(questionId: number, userId: string): string {
  return `VOTE_LOCK:${String(questionId)}:${userId}`;
}

function voteScoredKey(gameId: number, questionId: number): string {
  return `VOTE_SCORED:${String(gameId)}:${String(questionId)}`;
}

async function acquireVoteLock(
  questionId: number,
  userId: string,
): Promise<boolean> {
  const localKey = voteLockKey(questionId, userId);
  if (inFlightVotes.has(localKey)) {
    return false;
  }
  inFlightVotes.add(localKey);

  if (!process.env.REDIS_URL) {
    return true;
  }

  const acquired = await redis.set(localKey, "1", "PX", VOTE_LOCK_TTL_MS, "NX");
  if (acquired !== "OK") {
    inFlightVotes.delete(localKey);
    return false;
  }

  return true;
}

async function releaseVoteLock(questionId: number, userId: string) {
  const localKey = voteLockKey(questionId, userId);
  inFlightVotes.delete(localKey);
  if (!process.env.REDIS_URL) {
    return;
  }
  await redis.del(localKey);
}

async function markVoteQuestionScored(
  gameId: number,
  questionId: number,
): Promise<boolean> {
  if (!process.env.REDIS_URL) {
    return true;
  }

  const stored = await redis.set(
    voteScoredKey(gameId, questionId),
    "1",
    "EX",
    3600,
    "NX",
  );
  return stored === "OK";
}

async function completeFaceOffIfReady({
  io,
  gameId,
  questionId,
  roomCode,
  round,
  playerCount,
  questionVotes,
}: {
  io: Server<ClientToServerEvents, ServerToClientEvents>;
  gameId: number;
  questionId: number;
  roomCode: string;
  round: number;
  playerCount: number;
  questionVotes: Awaited<ReturnType<typeof getVotesByQuestionId>>;
}) {
  const totalNeeded = playerCount - 2; // assuming 3+ players
  if (questionVotes.length < totalNeeded) {
    return;
  }

  const shouldScore = await markVoteQuestionScored(gameId, questionId);
  if (shouldScore) {
    const faceOffGenerations = await getFaceOffGenerations({
      gameId,
      round,
    });

    const filteredGenerations = filterFaceOffGenerationsByQuestionId({
      questionId,
      faceOffGenerations,
    });

    const voteMap = createVoteMap({
      generations: filteredGenerations,
      userVotes: questionVotes,
    });

    await saveVotePoints({
      voteMap,
      totalVotes: questionVotes.length,
      gameId,
    });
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
    let lockedQuestionId: number | undefined;
    let lockedUserId: string | undefined;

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

      const acquired = await acquireVoteLock(data.questionId, userId);
      if (!acquired) {
        return;
      }
      lockedQuestionId = data.questionId;
      lockedUserId = userId;

      const existingVotes = await getVotesByQuestionId({
        questionId: data.questionId,
        gameId: data.gameId,
      });
      if (!existingVotes.some((entry) => entry.user.id === userId)) {
        await createVote({
          userId,
          generationId: data.generationId,
        });
      }

      const questionVotes = await getVotesByQuestionId({
        questionId: data.questionId,
        gameId: data.gameId,
      });

      io.to(gameInfo.game.roomCode).emit("votedPlayers", questionVotes);

      await completeFaceOffIfReady({
        io,
        gameId: data.gameId,
        questionId: data.questionId,
        roomCode: gameInfo.game.roomCode,
        round: gameInfo.game.round,
        playerCount: gameInfo.players.length,
        questionVotes,
      });
    } catch (error) {
      if (error instanceof Error)
        handleSocketError(
          error,
          socket,
          getSocketHandshakeAuth(socket).roomCode,
        );
    } finally {
      if (lockedQuestionId !== undefined && lockedUserId !== undefined) {
        await releaseVoteLock(lockedQuestionId, lockedUserId);
      }
    }
  });
}
