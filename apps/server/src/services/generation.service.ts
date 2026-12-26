import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { NewGeneration } from "database";
import { db, generations, questions, questionsToGames, users } from "database";
import { replicate } from "../replicate";
import type { GameRoundGeneration, QuestionGenerations } from "../types";
import { isReplicateImageOutput } from "../helpers/generations";
import { requireFirst } from "../utils";
import { withReplicateRateLimitRetry } from "../helpers/replicate";

export { filterFaceOffGenerationsByQuestionId } from "../helpers/generations";

export async function getGameRoundGenerations({
  gameId,
  round,
}: {
  gameId: number;
  round: number;
}): Promise<GameRoundGeneration[]> {
  const gameRoundGenerations = await db
    .select({
      generation: generations,
      question: {
        id: questions.id,
        text: questions.text,
        round: questionsToGames.round,
        gameId: questionsToGames.gameId,
        player1: questionsToGames.player1,
        player2: questionsToGames.player2,
        createdAt: questionsToGames.createdAt,
      },
      user: users,
    })
    .from(generations)
    .innerJoin(
      questionsToGames,
      and(
        eq(questionsToGames.gameId, generations.gameId),
        eq(questionsToGames.questionId, generations.questionId),
      ),
    )
    .innerJoin(questions, eq(questions.id, generations.questionId))
    .innerJoin(users, eq(users.id, generations.userId))
    .where(
      and(eq(generations.gameId, gameId), eq(questionsToGames.round, round)),
    )
    .orderBy(desc(generations.createdAt));

  return gameRoundGenerations;
}

export async function getFaceOffGenerations({
  gameId,
  round,
}: {
  gameId: number;
  round: number;
}): Promise<GameRoundGeneration[]> {
  const gameRoundGenerations = await db
    .select({
      generation: generations,
      question: {
        id: questions.id,
        text: questions.text,
        round: questionsToGames.round,
        gameId: questionsToGames.gameId,
        player1: questionsToGames.player1,
        player2: questionsToGames.player2,
        createdAt: questionsToGames.createdAt,
      },
      user: users,
    })
    .from(generations)
    .innerJoin(
      questionsToGames,
      and(
        eq(questionsToGames.gameId, generations.gameId),
        eq(questionsToGames.questionId, generations.questionId),
      ),
    )
    .innerJoin(questions, eq(questions.id, generations.questionId))
    .innerJoin(users, eq(users.id, generations.userId))
    .where(
      and(
        eq(generations.gameId, gameId),
        eq(questionsToGames.round, round),
        eq(generations.selected, true),
      ),
    )
    .orderBy(asc(questionsToGames.createdAt), asc(questionsToGames.questionId));

  return gameRoundGenerations;
}

// Note: test coverage pending for this function
export function mapGenerationsByQuestion({
  faceOffGenerations,
}: {
  faceOffGenerations: GameRoundGeneration[];
}) {
  const questionGenerationMap = faceOffGenerations.reduce<
    Record<number, QuestionGenerations>
  >((acc, curr, i) => {
    if (!acc[curr.question.id]) {
      const pairedGeneration = faceOffGenerations[i + 1];
      if (!pairedGeneration) {
        throw new Error(
          "Expected a paired generation for the face-off question",
        );
      }

      acc[curr.question.id] = {
        question: curr.question,
        player1:
          curr.generation.userId === curr.question.player1
            ? curr.user
            : pairedGeneration.user,
        player1Generation:
          curr.generation.userId === curr.question.player1
            ? curr.generation
            : pairedGeneration.generation, // the generations are ordered by question id so instead of doing a search for the correct generation, we know that it is at the next index
        player2:
          curr.generation.userId === curr.question.player2
            ? curr.user
            : pairedGeneration.user,
        player2Generation:
          curr.generation.userId === curr.question.player2
            ? curr.generation
            : pairedGeneration.generation,
      };
    }

    return acc;
  }, {});

  const questionGenerations = Object.values(questionGenerationMap);

  return questionGenerations;
}

// Note: test coverage pending for this function
export function getSubmittedPlayers({
  faceOffGenerations,
}: {
  faceOffGenerations: GameRoundGeneration[];
}) {
  const userGenerationCountMap = new Map<string, number>();
  const submittedUsers = faceOffGenerations.reduce<string[]>((acc, curr) => {
    const currUserId = curr.generation.userId;

    if (userGenerationCountMap.get(currUserId) === 1) {
      userGenerationCountMap.set(currUserId, 2); // player has created two generations, they are "submitted"
      acc.push(currUserId); // add them to the array of submitted players
    }

    if (!userGenerationCountMap.has(currUserId)) {
      userGenerationCountMap.set(currUserId, 1); // player has created one generation, not yet "submitted"
    }

    return acc;
  }, []);

  return submittedUsers;
}

export async function createGeneration(data: NewGeneration) {
  const newGeneration = await db
    .insert(generations)
    .values({
      imageUrl: data.imageUrl,
      questionId: data.questionId,
      gameId: data.gameId,
      text: data.text,
      userId: data.userId,
    })
    .returning();

  return requireFirst(newGeneration, "Failed to create generation");
}

export async function getGenerationCount({
  gameId,
  userId,
  questionId,
}: {
  gameId: number;
  userId: string;
  questionId: number;
}) {
  const generationCount = await db
    .select({
      count: sql<number>`count(${generations.id})::int`,
    })
    .from(generations)
    .where(
      and(
        eq(generations.gameId, gameId),
        eq(generations.userId, userId),
        eq(generations.questionId, questionId),
      ),
    );

  return generationCount[0]?.count ?? 0;
}

export async function setGenerationAsSubmitted({
  generationId,
}: {
  generationId: number;
}) {
  const updatedGenerations = await db
    .update(generations)
    .set({ selected: true })
    .where(eq(generations.id, generationId))
    .returning();

  return requireFirst(updatedGenerations, "Failed to submit generation");
}

export async function getReplicateAIImages({
  prompt,
}: {
  prompt: string;
}): Promise<[string, string]> {
  const output = await withReplicateRateLimitRetry({
    operation: () =>
      replicate.run(
        "bytedance/sdxl-lightning-4step:6f7a773af6fc3e8de9d5a3c00be77c17308914bf67772726aff83496ba1e3bbe",
        {
          input: {
            prompt,
            negative_prompt: "worst quality, low quality",
            num_outputs: 2,
            width: 768,
            height: 768,
          },
        },
      ),
  });

  console.log("Received images:", output);

  if (!isReplicateImageOutput(output)) {
    throw new Error("Did not receive the correct amount of images");
  }

  const [image1, image2] = output;
  const urls: [string, string] = [image1.url().href, image2.url().href];
  console.log("Extracted URLs:", urls);

  return urls;
}
