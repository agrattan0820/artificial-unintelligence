import crypto from "crypto";
import { afterAll, describe, expect, test } from "vitest";
import {
  db,
  games,
  generations,
  questions,
  questionsToGames,
  rooms,
  users,
  usersToGames,
  type Generation,
} from "database";
import { eq, inArray } from "drizzle-orm";

import { calculateVotePoints, createVoteMap } from "../helpers/votes";
import { recordFaceOffVote } from "../services/vote.service";
import type { UserVote } from "../types";

describe("calculateVotePoints", () => {
  test("expects to add 500 points with 50% of the votes", () => {
    const newPointValue = calculateVotePoints({
      previousPointsValue: 0,
      userVoteCount: 3,
      totalVotes: 6,
    });
    expect(newPointValue).toBe(500);
  });

  test("expects to add 1000 points with 100% of the votes", () => {
    const newPointValue = calculateVotePoints({
      previousPointsValue: 0,
      userVoteCount: 8,
      totalVotes: 8,
    });
    expect(newPointValue).toBe(1000);
  });

  test("expects to add 750 points to previous point total of 1000", () => {
    const newPointValue = calculateVotePoints({
      previousPointsValue: 1000,
      userVoteCount: 3,
      totalVotes: 4,
    });
    expect(newPointValue).toBe(1750);
  });
});

describe("createVoteMap", () => {
  test("expects to create a map between users and the votes they accumlated for a face off", () => {
    const creator1 = crypto.randomUUID();
    const creator2 = crypto.randomUUID();

    const generations: Generation[] = [
      {
        id: 1,
        createdAt: new Date(),
        userId: creator1,
        text: "A dog eating a Pop Tart",
        questionId: 2,
        gameId: 2,
        imageUrl: "LINK TO IMAGE",
        selected: true,
      },
      {
        id: 2,
        createdAt: new Date(),
        userId: creator2,
        text: "A dog eating a burger",
        questionId: 2,
        gameId: 2,
        imageUrl: "LINK TO IMAGE",
        selected: true,
      },
    ];

    const voter1 = crypto.randomUUID();
    const voter2 = crypto.randomUUID();

    const userVotes: UserVote[] = [
      {
        user: {
          id: voter1,
          nickname: "Big Al",
          email: "",
          createdAt: new Date(),
        },
        vote: {
          id: 6,
          createdAt: new Date(),
          generationId: 1,
          userId: voter1,
        },
      },
      {
        user: {
          id: voter2,
          nickname: "Big Al",
          email: "",
          createdAt: new Date(),
        },
        vote: {
          id: 7,
          createdAt: new Date(),
          generationId: 2,
          userId: voter2,
        },
      },
    ];

    const voteMap = createVoteMap({ generations, userVotes });

    expect(voteMap).toEqual({
      [creator1]: 1,
      [creator2]: 1,
    });
  });
});

const databaseUrl = process.env.POSTGRES_URL ?? process.env.DATABASE_URL ?? "";
const describeVoteIntegration = /localhost|127\.0\.0\.1/.test(databaseUrl)
  ? describe
  : describe.skip;

describeVoteIntegration("recordFaceOffVote", () => {
  test("returns the existing vote when the same player retries", async () => {
    const fixture = await createVoteFixture();
    const voterId = fixture.voters[0];
    if (!voterId) throw new Error("Missing voter");
    try {
      const first = await recordFaceOffVote({
        ...fixture.vote,
        userId: voterId,
      });
      const retry = await recordFaceOffVote({
        ...fixture.vote,
        userId: voterId,
      });
      expect(retry.duplicate).toBe(true);
      expect(retry.completed).toBe(false);
      expect(retry.advance).toBe(false);
      expect(retry.questionVotes).toHaveLength(first.questionVotes.length);
    } finally {
      await fixture.cleanup();
    }
  });

  test("replays completion when the last voter retries", async () => {
    const fixture = await createVoteFixture();
    const lastVoter = fixture.voters[2];
    if (!lastVoter) throw new Error("Missing fixture players");
    try {
      for (const userId of fixture.voters) {
        await recordFaceOffVote({ ...fixture.vote, userId });
      }
      const retry = await recordFaceOffVote({
        ...fixture.vote,
        userId: lastVoter,
      });
      expect(retry.duplicate).toBe(true);
      expect(retry.completed).toBe(true);
      expect(retry.current).toBe(true);
      expect(retry.advance).toBe(true);
      const scores = await db
        .select()
        .from(usersToGames)
        .where(eq(usersToGames.gameId, fixture.vote.gameId));
      expect(
        scores.find((score) => score.userId === fixture.players[0])?.points,
      ).toBe(1000);
    } finally {
      await fixture.cleanup();
    }
  });

  test("replays completion while the room is still on face-off results", async () => {
    const fixture = await createVoteFixture();
    const lastVoter = fixture.voters[2];
    if (!lastVoter) throw new Error("Missing fixture players");
    try {
      for (const userId of fixture.voters) {
        await recordFaceOffVote({ ...fixture.vote, userId });
      }
      await db
        .update(games)
        .set({
          state: persistedGameState({
            value: "faceOffResults",
            questionIdx: 0,
          }),
        })
        .where(eq(games.id, fixture.vote.gameId));
      const retry = await recordFaceOffVote({
        ...fixture.vote,
        userId: lastVoter,
      });
      expect(retry.duplicate).toBe(true);
      expect(retry.current).toBe(true);
      expect(retry.advance).toBe(true);
    } finally {
      await fixture.cleanup();
    }
  });

  test("still reports completion for a delayed duplicate after the face-off moved on", async () => {
    const fixture = await createVoteFixture();
    const lastVoter = fixture.voters[2];
    if (!lastVoter) throw new Error("Missing fixture players");
    try {
      for (const userId of fixture.voters) {
        await recordFaceOffVote({ ...fixture.vote, userId });
      }
      await db
        .update(games)
        .set({
          state: persistedGameState({
            value: "leaderboard",
            questionIdx: 0,
          }),
        })
        .where(eq(games.id, fixture.vote.gameId));
      const retry = await recordFaceOffVote({
        ...fixture.vote,
        userId: lastVoter,
      });
      expect(retry.duplicate).toBe(true);
      expect(retry.completed).toBe(true);
      expect(retry.current).toBe(false);
      expect(retry.advance).toBe(true);
    } finally {
      await fixture.cleanup();
    }
  });

  test("still reports completion for a delayed duplicate of an earlier face-off question", async () => {
    const fixture = await createVoteFixture();
    const lastVoter = fixture.voters[2];
    if (!lastVoter) throw new Error("Missing fixture players");
    try {
      for (const userId of fixture.voters) {
        await recordFaceOffVote({ ...fixture.vote, userId });
      }
      await db
        .update(games)
        .set({
          state: persistedGameState({
            value: "faceOff",
            questionIdx: 1,
          }),
        })
        .where(eq(games.id, fixture.vote.gameId));
      const retry = await recordFaceOffVote({
        ...fixture.vote,
        userId: lastVoter,
      });
      expect(retry.duplicate).toBe(true);
      expect(retry.completed).toBe(true);
      expect(retry.current).toBe(false);
      expect(retry.advance).toBe(true);
    } finally {
      await fixture.cleanup();
    }
  });

  test("scores a face-off once when the last votes arrive concurrently", async () => {
    const fixture = await createVoteFixture();
    const firstVoter = fixture.voters[0];
    if (!firstVoter) throw new Error("Missing fixture players");
    try {
      await recordFaceOffVote({ ...fixture.vote, userId: firstVoter });
      await Promise.all(
        fixture.voters
          .slice(1)
          .map((userId) => recordFaceOffVote({ ...fixture.vote, userId })),
      );
      const scores = await db
        .select()
        .from(usersToGames)
        .where(eq(usersToGames.gameId, fixture.vote.gameId));
      expect(
        scores.find((score) => score.userId === fixture.players[0])?.points,
      ).toBe(1000);
    } finally {
      await fixture.cleanup();
    }
  });

  afterAll(async () => {
    await db.$client.end();
  });
});

async function createVoteFixture() {
  const players = [crypto.randomUUID(), crypto.randomUUID()] as const;
  const voters = [
    crypto.randomUUID(),
    crypto.randomUUID(),
    crypto.randomUUID(),
  ];
  const userIds = [...players, ...voters];
  const roomCode = crypto.randomBytes(4).toString("hex");
  await db.insert(users).values(
    userIds.map((id) => ({
      id,
      nickname: "Vote Test",
      email: `${id}@example.test`,
    })),
  );
  await db.insert(rooms).values({ code: roomCode, hostId: players[0] });
  const [game] = await db
    .insert(games)
    .values({
      roomCode,
      state: persistedGameState({ value: "faceOff", questionIdx: 0 }),
      round: 1,
    })
    .returning();
  const [question] = await db
    .insert(questions)
    .values({ text: "Vote fixture prompt" })
    .returning();
  const [nextQuestion] = await db
    .insert(questions)
    .values({ text: "Vote fixture next prompt" })
    .returning();
  if (!game || !question || !nextQuestion) {
    throw new Error("Failed to create vote fixture");
  }

  await db.insert(questionsToGames).values([
    {
      questionId: question.id,
      gameId: game.id,
      round: 1,
      player1: players[0],
      player2: players[1],
    },
    {
      questionId: nextQuestion.id,
      gameId: game.id,
      round: 1,
      player1: players[0],
      player2: players[1],
    },
  ]);
  await db
    .insert(usersToGames)
    .values(userIds.map((userId) => ({ userId, gameId: game.id })));
  const created = await db
    .insert(generations)
    .values(
      players.map((userId) => ({
        userId,
        gameId: game.id,
        questionId: question.id,
        text: "image",
        imageUrl: "https://example.test/image.png",
        selected: true,
      })),
    )
    .returning();
  const generationId = created[0]?.id;
  if (!generationId) throw new Error("Failed to create vote generations");

  return {
    players,
    voters,
    vote: { gameId: game.id, questionId: question.id, generationId },
    cleanup: async () => {
      await db.delete(users).where(inArray(users.id, userIds));
      await db.delete(games).where(eq(games.id, game.id));
      await db.delete(rooms).where(eq(rooms.code, roomCode));
      await db
        .delete(questions)
        .where(inArray(questions.id, [question.id, nextQuestion.id]));
    },
  };
}

function persistedGameState({
  value,
  questionIdx,
}: {
  value: string;
  questionIdx: number;
}) {
  return JSON.stringify({
    status: "active",
    value,
    context: { round: 1, playerCount: 5, questionIdx },
  });
}
