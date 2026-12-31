import { eq, and, inArray, asc } from "drizzle-orm";
import {
  db,
  games,
  generations,
  usersToGames,
  users,
  votes,
  questionsToGames,
  type Game,
} from "database";
import { filterFaceOffGenerationsByQuestionId } from "../helpers/generations";
import { calculateVotePoints, createVoteMap } from "../helpers/votes";
import { parsePersistedGamePhase, requireFirst } from "../utils";

type VoteReader = Pick<typeof db, "select">;

async function isActiveFaceOffQuestion({
  executor,
  game,
  questionId,
}: {
  executor: VoteReader;
  game: Game;
  questionId: number;
}) {
  const phase = parsePersistedGamePhase(game.state);
  if (phase?.round !== game.round) {
    return false;
  }
  if (phase.value !== "faceOff" && phase.value !== "faceOffResults") {
    return false;
  }

  const roundQuestions = await executor
    .select({ questionId: questionsToGames.questionId })
    .from(questionsToGames)
    .where(
      and(
        eq(questionsToGames.gameId, game.id),
        eq(questionsToGames.round, game.round),
      ),
    )
    .orderBy(asc(questionsToGames.createdAt), asc(questionsToGames.questionId));

  return roundQuestions[phase.questionIdx]?.questionId === questionId;
}

export async function getVotesByQuestionId({
  questionId,
  gameId,
  executor = db,
}: {
  questionId: number;
  gameId: number;
  executor?: VoteReader;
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

  return executor
    .select({ vote: votes, user: users })
    .from(votes)
    .innerJoin(users, eq(votes.userId, users.id))
    .where(
      inArray(
        votes.generationId,
        getAssociatedGenerations.map((generation) => generation.id),
      ),
    );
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

export async function recordFaceOffVote({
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
    const game = requireFirst(
      await tx.select().from(games).where(eq(games.id, gameId)).for("update"),
      `Unable to find game with gameId ${String(gameId)}`,
    );
    const current = await isActiveFaceOffQuestion({
      executor: tx,
      game,
      questionId,
    });

    const players = await tx
      .select({ userId: usersToGames.userId })
      .from(usersToGames)
      .where(eq(usersToGames.gameId, gameId));
    const votesBefore = await getVotesByQuestionId({
      questionId,
      gameId,
      executor: tx,
    });
    const existingVote = votesBefore.find((entry) => entry.user.id === userId);
    if (existingVote) {
      if (existingVote.vote.generationId !== generationId) {
        throw new Error("Vote already submitted");
      }
      const completed = votesBefore.length >= players.length - 2;
      return {
        questionVotes: votesBefore,
        completed,
        duplicate: true,
        current,
        advance: completed && current,
      };
    }

    await tx.insert(votes).values({ userId, generationId });
    const questionVotes = await getVotesByQuestionId({
      questionId,
      gameId,
      executor: tx,
    });
    const completed = questionVotes.length >= players.length - 2;

    if (completed) {
      const assignments = await tx
        .select({ questionId: questionsToGames.questionId })
        .from(questionsToGames)
        .where(eq(questionsToGames.gameId, gameId));
      const points: Record<string, number> = {};
      for (const player of players) points[player.userId] = 0;
      const selectedGenerations = await tx
        .select()
        .from(generations)
        .where(
          and(eq(generations.gameId, gameId), eq(generations.selected, true)),
        );

      for (const assignment of assignments) {
        const faceOffVotes = await getVotesByQuestionId({
          questionId: assignment.questionId,
          gameId,
          executor: tx,
        });
        if (
          faceOffVotes.length < players.length - 2 ||
          faceOffVotes.length === 0
        ) {
          continue;
        }
        const voteMap = createVoteMap({
          generations: filterFaceOffGenerationsByQuestionId({
            questionId: assignment.questionId,
            faceOffGenerations: selectedGenerations,
          }),
          userVotes: faceOffVotes,
        });
        for (const player of players) {
          points[player.userId] = calculateVotePoints({
            previousPointsValue: points[player.userId] ?? 0,
            userVoteCount: voteMap[player.userId] ?? 0,
            totalVotes: faceOffVotes.length,
          });
        }
      }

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
    }

    return {
      questionVotes,
      completed,
      duplicate: false,
      current,
      advance: completed,
    };
  });
}
