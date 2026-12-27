import type { Server, Socket } from "socket.io";

import type { ClientToServerEvents, ServerToClientEvents } from "../types";
import {
  getPersistedFaceOffProgress,
  getSocketHandshakeAuth,
  handleSocketError,
} from "../utils";
import { getGameInfo } from "../services/game.service";
import { getFaceOffGenerations } from "../services/generation.service";
import {
  createVote,
  getVotesByQuestionId,
  recomputeGameVotePoints,
} from "../services/vote.service";
import { parseVoteSubmitted } from "../parse";
import redis from "../redis";
import {
  FACE_OFF_CLAIM_TTL_SECONDS,
  claimScorePending,
  getScoreState,
  markScoreDone,
  releaseScorePending,
  voteAdvancedKey,
  voteScoredKey,
  waitForScoreProgress,
} from "../helpers/face-off-score";

const VOTE_LOCK_TTL_MS = 5_000;
const inFlightVotes = new Set<string>();
const advancedFaceOffs = new Set<string>();

function voteLockKey(questionId: number, userId: string): string {
  return `VOTE_LOCK:${String(questionId)}:${userId}`;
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

  try {
    const acquired = await redis.set(
      localKey,
      "1",
      "PX",
      VOTE_LOCK_TTL_MS,
      "NX",
    );
    if (acquired !== "OK") {
      inFlightVotes.delete(localKey);
      return false;
    }

    return true;
  } catch (error) {
    inFlightVotes.delete(localKey);
    throw error;
  }
}

async function releaseVoteLock(questionId: number, userId: string) {
  const localKey = voteLockKey(questionId, userId);
  inFlightVotes.delete(localKey);
  if (!process.env.REDIS_URL) {
    return;
  }
  await redis.del(localKey);
}

async function claimAdvance(key: string): Promise<boolean> {
  if (advancedFaceOffs.has(key)) {
    return false;
  }

  if (!process.env.REDIS_URL) {
    advancedFaceOffs.add(key);
    return true;
  }

  const stored = await redis.set(
    key,
    "1",
    "EX",
    FACE_OFF_CLAIM_TTL_SECONDS,
    "NX",
  );
  if (stored !== "OK") {
    return false;
  }

  advancedFaceOffs.add(key);
  return true;
}

async function scoreFaceOffIfNeeded({
  gameId,
  questionId,
  playerCount,
}: {
  gameId: number;
  questionId: number;
  playerCount: number;
}): Promise<boolean> {
  const scoredKey = voteScoredKey(gameId, questionId);

  const tryClaimAndScore = async (): Promise<boolean> => {
    const claimToken = await claimScorePending(scoredKey);
    if (claimToken === null) {
      return false;
    }

    try {
      await recomputeGameVotePoints({
        gameId,
        playerCount,
      });
      return await markScoreDone(scoredKey, claimToken);
    } catch (error) {
      await releaseScorePending(scoredKey, claimToken);
      throw error;
    }
  };

  for (let attempt = 0; attempt < 3; attempt += 1) {
    if ((await getScoreState(scoredKey)) === "done") {
      return true;
    }

    if (await tryClaimAndScore()) {
      return true;
    }

    if ((await waitForScoreProgress(scoredKey)) === "done") {
      return true;
    }
  }

  if ((await getScoreState(scoredKey)) === "done") {
    return true;
  }

  if (await tryClaimAndScore()) {
    return true;
  }

  if ((await waitForScoreProgress(scoredKey)) === "done") {
    return true;
  }

  return (
    (await tryClaimAndScore()) || (await getScoreState(scoredKey)) === "done"
  );
}

async function completeFaceOffIfReady({
  io,
  gameId,
  questionId,
  roomCode,
  playerCount,
  questionVotes,
  emitNextIfAlreadyClaimed = false,
}: {
  io: Server<ClientToServerEvents, ServerToClientEvents>;
  gameId: number;
  questionId: number;
  roomCode: string;
  playerCount: number;
  questionVotes: Awaited<ReturnType<typeof getVotesByQuestionId>>;
  emitNextIfAlreadyClaimed?: boolean;
}) {
  const totalNeeded = playerCount - 2; // assuming 3+ players
  if (questionVotes.length < totalNeeded) {
    return;
  }

  const scored = await scoreFaceOffIfNeeded({
    gameId,
    questionId,
    playerCount,
  });
  if (!scored) {
    return;
  }

  const advancedKey = voteAdvancedKey(gameId, questionId);
  const claimedAdvance = await claimAdvance(advancedKey);
  if (!claimedAdvance && !emitNextIfAlreadyClaimed) {
    return;
  }

  io.to(roomCode).emit("serverEvent", {
    type: "NEXT",
  });
}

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

  const faceOffGenerations = await getFaceOffGenerations({
    gameId,
    round,
  });
  const questionIds = [
    ...new Set(
      faceOffGenerations.map((generation) => generation.generation.questionId),
    ),
  ];
  const questionId = questionIds[progress.questionIdx];
  if (questionId === undefined) {
    return;
  }

  const questionVotes = await getVotesByQuestionId({
    questionId,
    gameId,
  });
  await completeFaceOffIfReady({
    io,
    gameId,
    questionId,
    roomCode,
    playerCount,
    questionVotes,
    emitNextIfAlreadyClaimed: true,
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
