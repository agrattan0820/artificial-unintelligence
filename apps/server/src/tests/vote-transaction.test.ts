import crypto from "node:crypto";
import { afterAll, describe, expect, test } from "@jest/globals";
import {
  db,
  games,
  generations,
  questions,
  questionsToGames,
  rooms,
  users,
  usersToGames,
  votes,
} from "database";
import { eq, inArray } from "drizzle-orm";

import { getGameInfo, getGamePageInfo } from "../services/game.service";
import { submitVoteForFaceOff } from "../services/vote.service";

function isLocalDatabaseUrl(url: string | undefined): boolean {
  if (!url) {
    return false;
  }

  try {
    const parsed = new URL(url);
    return parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  } catch {
    return false;
  }
}

const databaseUrl = process.env.POSTGRES_URL ?? process.env.DATABASE_URL;
const canRun = isLocalDatabaseUrl(databaseUrl);
const describeVotes = canRun ? describe : describe.skip;

describeVotes("vote transaction scoring", () => {
  const createdUserIds: string[] = [];
  const createdRoomCodes: string[] = [];
  const createdGameIds: number[] = [];
  const createdQuestionIds: number[] = [];

  afterAll(async () => {
    if (createdGameIds.length > 0) {
      const gameGenerations = await db
        .select({ id: generations.id })
        .from(generations)
        .where(inArray(generations.gameId, createdGameIds));
      const generationIds = gameGenerations.map((generation) => generation.id);
      if (generationIds.length > 0) {
        await db
          .delete(votes)
          .where(inArray(votes.generationId, generationIds));
      }
      await db
        .delete(generations)
        .where(inArray(generations.gameId, createdGameIds));
      await db
        .delete(questionsToGames)
        .where(inArray(questionsToGames.gameId, createdGameIds));
      await db
        .delete(usersToGames)
        .where(inArray(usersToGames.gameId, createdGameIds));
      await db.delete(games).where(inArray(games.id, createdGameIds));
    }
    if (createdQuestionIds.length > 0) {
      await db
        .delete(questions)
        .where(inArray(questions.id, createdQuestionIds));
    }
    if (createdRoomCodes.length > 0) {
      await db.delete(rooms).where(inArray(rooms.code, createdRoomCodes));
    }
    if (createdUserIds.length > 0) {
      await db.delete(users).where(inArray(users.id, createdUserIds));
    }
    await db.$client.end();
  });

  async function seedFaceOff() {
    const playerIds = [
      crypto.randomUUID(),
      crypto.randomUUID(),
      crypto.randomUUID(),
    ];
    const roomCode = crypto.randomBytes(4).toString("hex");
    createdUserIds.push(...playerIds);
    createdRoomCodes.push(roomCode);

    await db.insert(users).values(
      playerIds.map((id, index) => ({
        id,
        nickname: `Player ${String(index + 1)}`,
        email: `${id}@example.test`,
      })),
    );
    await db.insert(rooms).values({
      code: roomCode,
      hostId: playerIds[0],
    });
    const createdGames = await db
      .insert(games)
      .values({
        roomCode,
        state: JSON.stringify({
          value: "faceOff",
          context: { questionIdx: 0, round: 1 },
        }),
        round: 1,
      })
      .returning();
    const game = createdGames[0];
    if (!game) {
      throw new Error("Failed to create vote test game");
    }
    createdGameIds.push(game.id);

    await db.insert(usersToGames).values(
      playerIds.map((userId) => ({
        userId,
        gameId: game.id,
      })),
    );

    const createdQuestions = await db
      .insert(questions)
      .values({ text: "Vote transaction prompt" })
      .returning();
    const question = createdQuestions[0];
    if (!question) {
      throw new Error("Failed to create vote test question");
    }
    createdQuestionIds.push(question.id);

    await db.insert(questionsToGames).values({
      questionId: question.id,
      gameId: game.id,
      round: 1,
      player1: playerIds[0] ?? "",
      player2: playerIds[1] ?? "",
    });

    const createdGenerations = await db
      .insert(generations)
      .values([
        {
          userId: playerIds[0] ?? "",
          gameId: game.id,
          questionId: question.id,
          text: "one",
          imageUrl: "https://example.test/1.png",
          selected: true,
        },
        {
          userId: playerIds[1] ?? "",
          gameId: game.id,
          questionId: question.id,
          text: "two",
          imageUrl: "https://example.test/2.png",
          selected: true,
        },
      ])
      .returning();
    const firstGeneration = createdGenerations[0];
    if (!firstGeneration) {
      throw new Error("Failed to create vote test generations");
    }

    return {
      gameId: game.id,
      questionId: question.id,
      voterId: playerIds[2] ?? "",
      generationId: firstGeneration.id,
      playerIds,
    };
  }

  test("scores a completed face-off in the same locked transaction", async () => {
    const faceOff = await seedFaceOff();
    const initialGameInfo = await getGameInfo({ gameId: faceOff.gameId });
    if (!initialGameInfo) {
      throw new Error("Expected vote test game info");
    }
    await expect(
      getGamePageInfo({
        game: initialGameInfo.game,
        players: initialGameInfo.players,
      }),
    ).resolves.toMatchObject({ faceOffComplete: false });

    const result = await submitVoteForFaceOff({
      gameId: faceOff.gameId,
      questionId: faceOff.questionId,
      userId: faceOff.voterId,
      generationId: faceOff.generationId,
    });

    expect(result.justCompleted).toBe(true);
    expect(result.questionVotes).toHaveLength(1);

    const points = await db
      .select({
        userId: usersToGames.userId,
        points: usersToGames.points,
      })
      .from(usersToGames)
      .where(eq(usersToGames.gameId, faceOff.gameId));

    expect(
      points.find((row) => row.userId === faceOff.playerIds[0])?.points,
    ).toBe(1000);
    expect(
      points.find((row) => row.userId === faceOff.playerIds[1])?.points,
    ).toBe(0);

    const gameInfo = await getGameInfo({ gameId: faceOff.gameId });
    if (!gameInfo) {
      throw new Error("Expected vote test game info");
    }
    const snapshot = await getGamePageInfo({
      game: gameInfo.game,
      players: gameInfo.players,
    });
    expect(snapshot.faceOffComplete).toBe(true);
  });

  test("does not complete or rescore a duplicate vote after the face-off finishes", async () => {
    const faceOff = await seedFaceOff();

    await submitVoteForFaceOff({
      gameId: faceOff.gameId,
      questionId: faceOff.questionId,
      userId: faceOff.voterId,
      generationId: faceOff.generationId,
    });

    const duplicate = await submitVoteForFaceOff({
      gameId: faceOff.gameId,
      questionId: faceOff.questionId,
      userId: faceOff.voterId,
      generationId: faceOff.generationId,
    });

    expect(duplicate.justCompleted).toBe(false);
    expect(duplicate.questionVotes).toHaveLength(1);

    const storedVotes = await db
      .select()
      .from(votes)
      .where(eq(votes.userId, faceOff.voterId));
    expect(storedVotes).toHaveLength(1);
  });
});
