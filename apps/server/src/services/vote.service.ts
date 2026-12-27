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
import { requireFirst } from "../utils";

export async function createVote({
  userId,
  generationId,
}: {
  userId: string;
  generationId: number;
}) {
  const newVote = await db
    .insert(votes)
    .values({ userId, generationId })
    .returning();
  return requireFirst(newVote, "Failed to create vote");
}

export async function getVotesByQuestionId({
  questionId,
  gameId,
}: {
  questionId: number;
  gameId: number;
}) {
  const getAssociatedGenerations = await db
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

  const questionVotes = await db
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

export async function recomputeGameVotePoints({
  gameId,
  playerCount,
}: {
  gameId: number;
  playerCount: number;
}) {
  const players = await db
    .select({ userId: usersToGames.userId })
    .from(usersToGames)
    .where(eq(usersToGames.gameId, gameId));
  const assignments = await db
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
      await getFaceOffGenerations({ gameId, round }),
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

  await db.transaction(async (tx) => {
    for (const player of players) {
      await tx
        .update(usersToGames)
        .set({ points: points[player.userId] ?? 0 })
        .where(
          and(
            eq(usersToGames.userId, player.userId),
            eq(usersToGames.gameId, gameId),
          ),
        );
    }
  });
}
