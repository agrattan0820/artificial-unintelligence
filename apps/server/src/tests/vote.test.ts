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
  votes,
  type Generation,
} from "database";
import { eq, inArray } from "drizzle-orm";

import { calculateVotePoints, createVoteMap } from "../helpers/votes";
import { buildRoomSnapshot } from "../services/room-snapshot";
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
  test("rejects a second vote from the same player", async () => {
    const fixture = await createVoteFixture();
    const voterId = fixture.voters[0];
    if (!voterId) throw new Error("Missing voter");
    try {
      await recordFaceOffVote({ ...fixture.vote, userId: voterId });
      await expect(
        recordFaceOffVote({ ...fixture.vote, userId: voterId }),
      ).rejects.toThrow("Vote already submitted");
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

  test("builds lobby, face-off, and finished snapshots from Postgres", async () => {
    const lobby = await createSnapshotGame("START_GAME", 1);
    const finished = await createSnapshotGame(
      '{"value":"leaderboard","context":{"questionIdx":0}}',
      3,
      [1000, 0],
    );
    const faceOff = await createVoteFixture();
    try {
      expect(await buildRoomSnapshot(lobby.gameId)).toMatchObject({
        phase: "connectingToMainframe",
        round: 1,
      });
      await db.insert(votes).values({
        userId: faceOff.voters[0] ?? "",
        generationId: faceOff.vote.generationId,
      });
      const mid = await buildRoomSnapshot(faceOff.vote.gameId);
      if (!mid || !("faceOff" in mid)) throw new Error("Expected face-off");
      expect(mid.faceOff.generations).toHaveLength(2);
      expect(Object.keys(mid.faceOff.generations[0] ?? {}).sort()).toEqual([
        "id",
        "imageUrl",
        "text",
        "userId",
      ]);
      expect(mid.faceOff.votes).toHaveLength(1);
      const done = await buildRoomSnapshot(finished.gameId);
      expect(done).toMatchObject({ phase: "leaderboard", round: 3 });
      expect(
        done?.players.map((player) => player.score).sort((a, b) => a - b),
      ).toEqual([0, 1000]);
    } finally {
      await lobby.cleanup();
      await finished.cleanup();
      await faceOff.cleanup();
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
      state: '{"value":"faceOff","context":{"questionIdx":0}}',
      round: 1,
    })
    .returning();
  const [question] = await db
    .insert(questions)
    .values({ text: "Vote fixture prompt" })
    .returning();
  if (!game || !question) throw new Error("Failed to create vote fixture");

  await db.insert(questionsToGames).values({
    questionId: question.id,
    gameId: game.id,
    round: 1,
    player1: players[0],
    player2: players[1],
  });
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
      await db.delete(questions).where(eq(questions.id, question.id));
    },
  };
}

async function createSnapshotGame(
  state: string,
  round: number,
  scores?: number[],
) {
  const ids = [crypto.randomUUID(), crypto.randomUUID()];
  const roomCode = crypto.randomBytes(4).toString("hex");
  await db.insert(users).values(
    ids.map((id) => ({
      id,
      nickname: "Snap",
      email: `${id}@example.test`,
    })),
  );
  await db.insert(rooms).values({ code: roomCode, hostId: ids[0] });
  const [game] = await db
    .insert(games)
    .values({ roomCode, state, round })
    .returning();
  if (!game || !ids[0] || !ids[1]) throw new Error("Failed to create snapshot");
  await db.insert(usersToGames).values(
    ids.map((userId, i) => ({
      userId,
      gameId: game.id,
      points: scores?.[i] ?? 0,
    })),
  );
  return {
    gameId: game.id,
    cleanup: async () => {
      await db.delete(users).where(inArray(users.id, ids));
      await db.delete(games).where(eq(games.id, game.id));
      await db.delete(rooms).where(eq(rooms.code, roomCode));
    },
  };
}
