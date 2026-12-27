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
import { calculateVotePoints } from "../helpers/votes";
import { requireFirst } from "../utils";

export { createVoteMap } from "../helpers/votes";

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

export async function getGamePoints({
  gameId,
  userIds,
}: {
  gameId: number;
  userIds: string[];
}): Promise<Record<string, number>> {
  if (userIds.length === 0) {
    return {};
  }

  const rows = await db
    .select()
    .from(usersToGames)
    .where(
      and(
        eq(usersToGames.gameId, gameId),
        inArray(usersToGames.userId, userIds),
      ),
    );

  return rows.reduce<Record<string, number>>((points, row) => {
    points[row.userId] = row.points;
    return points;
  }, {});
}

export async function saveVotePoints({
  voteMap,
  totalVotes,
  gameId,
  basePoints,
}: {
  voteMap: Record<string, number>;
  totalVotes: number;
  gameId: number;
  basePoints?: Record<string, number>;
}) {
  const userIdArray = Object.keys(voteMap).map((id) => id);

  await db.transaction(async (tx) => {
    const previousPoints = await tx
      .select()
      .from(usersToGames)
      .where(
        and(
          eq(usersToGames.gameId, gameId),
          inArray(usersToGames.userId, userIdArray),
        ),
      );

    for (const prev of previousPoints) {
      const newValue = calculateVotePoints({
        previousPointsValue: basePoints?.[prev.userId] ?? prev.points,
        userVoteCount: voteMap[prev.userId] ?? 0,
        totalVotes,
      });
      await tx
        .update(usersToGames)
        .set({ points: newValue })
        .where(
          and(
            eq(usersToGames.userId, prev.userId),
            eq(usersToGames.gameId, prev.gameId),
          ),
        );
    }
  });
}
