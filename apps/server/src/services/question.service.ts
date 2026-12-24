import { and, eq, inArray, or, sql } from "drizzle-orm";
import {
  db,
  NewQuestionToGame,
  User,
  questions,
  questionsToGames,
} from "database";
import { prepareQuestionsForGame } from "../helpers/questions";

export { prepareQuestionsForGame };

async function createQuestionsToGames(data: NewQuestionToGame[]) {
  const newQuestions = await db
    .insert(questionsToGames)
    .values(data)
    .returning();

  return newQuestions;
}

async function getLeastAppearingQuestions({ players }: { players: User[] }) {
  const userIds = players.map((player) => player.id);

  const leastAppearingQuestions = await db
    .select({
      count: sql<number>`count(${questionsToGames.gameId})::int`,
      questionId: questions.id,
    })
    .from(questions)
    .leftJoin(
      questionsToGames,
      and(
        eq(questionsToGames.questionId, questions.id),
        or(
          inArray(questionsToGames.player1, userIds),
          inArray(questionsToGames.player2, userIds),
        ),
      ),
    )
    .groupBy(({ questionId }) => questionId)
    .orderBy(({ count, questionId }) => [count, questionId]);

  return leastAppearingQuestions;
}

export async function assignQuestionsToPlayers({
  gameId,
  players,
}: {
  gameId: number;
  players: User[];
}) {
  const leastAppearingQuestions = await getLeastAppearingQuestions({ players });

  const questionsToGameData = prepareQuestionsForGame({
    gameId,
    questions: leastAppearingQuestions,
    players,
  });

  const createdQuestions = await createQuestionsToGames(questionsToGameData);

  return createdQuestions;
}
