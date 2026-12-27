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
  getGamePoints,
  saveVotePoints,
} from "../services/vote.service";
import { parseVoteSubmitted } from "../parse";
import redis from "../redis";
import {
  FACE_OFF_CLAIM_TTL_SECONDS,
  claimScorePending,
  getScoreState,
  markScoreDone,
  readStoredScoreBasePoints,
  releaseScorePending,
  storeScoreBasePoints,
  voteAdvancedKey,
  votePointsBaseKey,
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

async function getOrCreateScoreBasePoints({
  gameId,
  questionId,
  userIds,
}: {
  gameId: number;
  questionId: number;
  userIds: string[];
}): Promise<Record<string, number>> {
  const key = votePointsBaseKey(gameId, questionId);
  const stored = await readStoredScoreBasePoints(key);
  if (stored) {
    return stored;
  }

  const currentPoints = await getGamePoints({ gameId, userIds });
  return storeScoreBasePoints(key, currentPoints);
}

async function hasAdvanced(key: string): Promise<boolean> {
  if (advancedFaceOffs.has(key)) {
    return true;
  }

  if (!process.env.REDIS_URL) {
    return false;
  }

  return (await redis.get(key)) === "1";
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

  const scoredKey = voteScoredKey(gameId, questionId);
  let claimedScore = await claimScorePending(scoredKey);
  if (!claimedScore) {
    const scoreState = await waitForScoreProgress(scoredKey);
    if (scoreState === "done") {
      claimedScore = false;
    } else {
      claimedScore = await claimScorePending(scoredKey);
      if (!claimedScore && (await getScoreState(scoredKey)) !== "done") {
        return;
      }
    }
  }

  if (claimedScore) {
    try {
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
      const basePoints = await getOrCreateScoreBasePoints({
        gameId,
        questionId,
        userIds: Object.keys(voteMap),
      });

      await saveVotePoints({
        voteMap,
        totalVotes: questionVotes.length,
        gameId,
        basePoints,
      });
      await markScoreDone(scoredKey);
    } catch (error) {
      await releaseScorePending(scoredKey);
      throw error;
    }
  }

  const advancedKey = voteAdvancedKey(gameId, questionId);
  if (!(await claimAdvance(advancedKey))) {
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
}: {
  io: Server<ClientToServerEvents, ServerToClientEvents>;
  gameId: number;
  roomCode: string;
  round: number;
  playerCount: number;
}) {
  const faceOffGenerations = await getFaceOffGenerations({
    gameId,
    round,
  });
  const questionIds = [
    ...new Set(
      faceOffGenerations.map((generation) => generation.generation.questionId),
    ),
  ];
  const totalNeeded = playerCount - 2;

  for (const questionId of questionIds) {
    if (await hasAdvanced(voteAdvancedKey(gameId, questionId))) {
      continue;
    }

    const questionVotes = await getVotesByQuestionId({
      questionId,
      gameId,
    });
    if (questionVotes.length < totalNeeded) {
      return;
    }

    await completeFaceOffIfReady({
      io,
      gameId,
      questionId,
      roomCode,
      round,
      playerCount,
      questionVotes,
    });
    return;
  }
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
