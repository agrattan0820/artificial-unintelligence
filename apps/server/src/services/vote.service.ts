import { eq, and, inArray } from "drizzle-orm";
import {
  db,
  games,
  generations,
  usersToGames,
  users,
  votes,
  questionsToGames,
} from "database";
import { filterFaceOffGenerationsByQuestionId } from "../helpers/generations";
import { accumulateFaceOffPoints, createVoteMap } from "../helpers/votes";
import { getFaceOffGenerations } from "./generation.service";
import { getPersistedFaceOffProgress, requireFirst } from "../utils";

type DatabaseExecutor = Pick<typeof db, "select" | "insert" | "update">;

export async function getVotesByQuestionId({
  questionId,
  gameId,
  executor = db,
}: {
  questionId: number;
  gameId: number;
  executor?: Pick<typeof db, "select">;
}) {
  const getAssociatedGenerations = await executor
    .select()
    .from(generations)
    .where(
      and(
        eq(generations.questionId, questionId),
        eq(generations.gameId, gameId),
      ),
    );

  if (getAssociatedGenerations.length === 0) {
    return [];
  }

  const questionVotes = await executor
    .select({
      vote: votes,
      user: users,
    })
    .from(votes)
    .innerJoin(users, eq(votes.userId, users.id))
    .where(
      inArray(
        votes.generationId,
        getAssociatedGenerations.map((generation) => generation.id),
      ),
    );

  return questionVotes;
}

export async function getVotesByGameRound({
  gameId,
  round,
}: {
  gameId: number;
  round: number;
}) {
  const votesByGameRound = await db
    .select({
      vote: votes,
      user: users,
    })
    .from(votes)
    .innerJoin(users, eq(votes.userId, users.id))
    .innerJoin(generations, eq(votes.generationId, generations.id))
    .innerJoin(
      questionsToGames,
      eq(generations.questionId, questionsToGames.questionId),
    )
    .innerJoin(games, eq(questionsToGames.gameId, games.id))
    .where(and(eq(games.id, gameId), eq(games.round, round)));

  return votesByGameRound;
}

async function recomputeGameVotePoints({
  gameId,
  playerCount,
  executor,
}: {
  gameId: number;
  playerCount: number;
  executor: DatabaseExecutor;
}) {
  const players = await executor
    .select({ userId: usersToGames.userId })
    .from(usersToGames)
    .where(eq(usersToGames.gameId, gameId));
  const assignments = await executor
    .select({
      questionId: questionsToGames.questionId,
      round: questionsToGames.round,
    })
    .from(questionsToGames)
    .where(eq(questionsToGames.gameId, gameId));
  const rounds = [
    ...new Set(assignments.map((assignment) => assignment.round)),
  ];
  const faceOffGenerationsByRound = new Map<
    number,
    Awaited<ReturnType<typeof getFaceOffGenerations>>
  >();

  for (const round of rounds) {
    faceOffGenerationsByRound.set(
      round,
      await getFaceOffGenerations({ gameId, round, executor }),
    );
  }

  const completedFaceOffs: {
    voteMap: Record<string, number>;
    totalVotes: number;
  }[] = [];
  const totalNeeded = playerCount - 2;

  for (const assignment of assignments) {
    const questionVotes = await getVotesByQuestionId({
      questionId: assignment.questionId,
      gameId,
      executor,
    });
    if (questionVotes.length < totalNeeded || questionVotes.length === 0) {
      continue;
    }

    completedFaceOffs.push({
      voteMap: createVoteMap({
        generations: filterFaceOffGenerationsByQuestionId({
          questionId: assignment.questionId,
          faceOffGenerations:
            faceOffGenerationsByRound.get(assignment.round) ?? [],
        }),
        userVotes: questionVotes,
      }),
      totalVotes: questionVotes.length,
    });
  }

  const points = accumulateFaceOffPoints({
    playerIds: players.map((player) => player.userId),
    faceOffs: completedFaceOffs,
  });

  for (const player of players) {
    await executor
      .update(usersToGames)
      .set({ points: points[player.userId] ?? 0 })
      .where(
        and(
          eq(usersToGames.userId, player.userId),
          eq(usersToGames.gameId, gameId),
        ),
      );
  }
}

function isFaceOffComplete(voteCount: number, playerCount: number): boolean {
  const totalNeeded = playerCount - 2;
  return voteCount >= totalNeeded && voteCount > 0;
}

export async function submitVoteForFaceOff({
  gameId,
  questionId,
  userId,
  generationId,
}: {
  gameId: number;
  questionId: number;
  userId: string;
  generationId: number;
}) {
  return db.transaction(async (tx) => {
    const lockedGames = await tx
      .select()
      .from(games)
      .where(eq(games.id, gameId))
      .for("update");
    const game = requireFirst(
      lockedGames,
      `Unable to find game with gameId ${String(gameId)}`,
    );

    const players = await tx
      .select({ userId: usersToGames.userId })
      .from(usersToGames)
      .where(eq(usersToGames.gameId, gameId));
    const playerCount = players.length;

    const votesBefore = await getVotesByQuestionId({
      questionId,
      gameId,
      executor: tx,
    });
    const alreadyVoted = votesBefore.some((entry) => entry.user.id === userId);
    const wasComplete = isFaceOffComplete(votesBefore.length, playerCount);

    if (!alreadyVoted) {
      await tx.insert(votes).values({ userId, generationId });
    }

    const questionVotes = alreadyVoted
      ? votesBefore
      : await getVotesByQuestionId({
          questionId,
          gameId,
          executor: tx,
        });
    const justCompleted =
      !wasComplete && isFaceOffComplete(questionVotes.length, playerCount);

    if (justCompleted) {
      await recomputeGameVotePoints({
        gameId,
        playerCount,
        executor: tx,
      });
    }

    return {
      roomCode: game.roomCode,
      questionVotes,
      justCompleted,
    };
  });
}

export async function scoreCompletedFaceOff({
  gameId,
  round,
  questionIdx,
  playerCount,
  gameState,
}: {
  gameId: number;
  round: number;
  questionIdx: number;
  playerCount: number;
  gameState: string;
}) {
  const progress = getPersistedFaceOffProgress(gameState);
  if (!progress.inFaceOff) {
    return false;
  }

  return db.transaction(async (tx) => {
    const lockedGames = await tx
      .select()
      .from(games)
      .where(eq(games.id, gameId))
      .for("update");
    if (lockedGames.length === 0) {
      return false;
    }

    const faceOffGenerations = await getFaceOffGenerations({
      gameId,
      round,
      executor: tx,
    });
    const questionIds = [
      ...new Set(
        faceOffGenerations.map(
          (generation) => generation.generation.questionId,
        ),
      ),
    ];
    const questionId = questionIds[questionIdx];
    if (questionId === undefined) {
      return false;
    }

    const questionVotes = await getVotesByQuestionId({
      questionId,
      gameId,
      executor: tx,
    });
    if (!isFaceOffComplete(questionVotes.length, playerCount)) {
      return false;
    }

    await recomputeGameVotePoints({
      gameId,
      playerCount,
      executor: tx,
    });
    return true;
  });
}
