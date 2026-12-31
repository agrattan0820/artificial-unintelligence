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
} from "database";
import { eq, inArray } from "drizzle-orm";
import { buildRoomSnapshot } from "../services/room-snapshot";

const databaseUrl = process.env.POSTGRES_URL ?? process.env.DATABASE_URL ?? "";
const describeSnapshot = /localhost|127\.0\.0\.1/.test(databaseUrl)
  ? describe
  : describe.skip;

describeSnapshot("buildRoomSnapshot", () => {
  test("builds lobby, face-off, and finished snapshots from Postgres", async () => {
    const lobby = await fixture("START_GAME", 1);
    const faceOff = await fixture(
      JSON.stringify({ value: "faceOff", context: { questionIdx: 0 } }),
      1,
      true,
    );
    const finished = await fixture(
      JSON.stringify({ value: "leaderboard", context: { questionIdx: 0 } }),
      3,
      false,
      [1000, 500, 0],
    );
    try {
      expect(await buildRoomSnapshot(lobby.gameId)).toMatchObject({
        phase: "connectingToMainframe",
        round: 1,
        questionIdx: 0,
      });
      const mid = await buildRoomSnapshot(faceOff.gameId);
      if (!mid || !("faceOff" in mid)) throw new Error("Expected face-off");
      expect(mid.faceOff.generations).toHaveLength(2);
      expect(mid.faceOff.votes).toHaveLength(1);
      const done = await buildRoomSnapshot(finished.gameId);
      expect(done).toMatchObject({ phase: "leaderboard", round: 3 });
      expect(
        done?.players.map((player) => player.score).sort((a, b) => a - b),
      ).toEqual([0, 500, 1000]);
    } finally {
      await lobby.cleanup();
      await faceOff.cleanup();
      await finished.cleanup();
    }
  });
  afterAll(async () => {
    await db.$client.end();
  });
});

async function fixture(
  state: string,
  round: number,
  faceOff = false,
  scores?: number[],
) {
  const ids = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
  const roomCode = crypto.randomUUID().slice(0, 8);
  await db
    .insert(users)
    .values(
      ids.map((id) => ({ id, nickname: "Snap", email: `${id}@example.test` })),
    );
  await db.insert(rooms).values({ code: roomCode, hostId: ids[0] });
  const [game] = await db
    .insert(games)
    .values({ roomCode, state, round })
    .returning();
  const [question] = await db
    .insert(questions)
    .values({ text: "Snapshot prompt" })
    .returning();
  if (!game || !question || !ids[0] || !ids[1] || !ids[2]) {
    throw new Error("fixture");
  }
  await db.insert(questionsToGames).values({
    questionId: question.id,
    gameId: game.id,
    round,
    player1: ids[0],
    player2: ids[1],
  });
  await db.insert(usersToGames).values(
    ids.map((userId, i) => ({
      userId,
      gameId: game.id,
      points: scores?.[i] ?? 0,
    })),
  );
  if (faceOff) {
    const created = await db
      .insert(generations)
      .values(
        [ids[0], ids[1]].map((userId) => ({
          userId,
          gameId: game.id,
          questionId: question.id,
          text: "image",
          imageUrl: "https://example.test/i.png",
          selected: true,
        })),
      )
      .returning();
    if (!created[0]) throw new Error("generations");
    await db
      .insert(votes)
      .values({ userId: ids[2], generationId: created[0].id });
  }
  return {
    gameId: game.id,
    cleanup: async () => {
      await db.delete(users).where(inArray(users.id, ids));
      await db.delete(games).where(eq(games.id, game.id));
      await db.delete(rooms).where(eq(rooms.code, roomCode));
      await db.delete(questions).where(eq(questions.id, question.id));
    },
  };
}
