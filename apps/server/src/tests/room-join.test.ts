import crypto from "crypto";
import { afterAll, describe, expect, test } from "@jest/globals";
import { db, rooms, users, usersToRooms } from "database";
import { and, eq } from "drizzle-orm";

import { pickJoinedRoomMembership } from "../helpers/rooms-join";
import { joinRoom } from "../services/room.service";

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

describe("pickJoinedRoomMembership", () => {
  test("returns the inserted membership when the insert succeeds", () => {
    expect(pickJoinedRoomMembership([{ id: "inserted" }], [])).toEqual({
      id: "inserted",
    });
  });

  test("returns the existing membership after a conflict", () => {
    expect(pickJoinedRoomMembership([], [{ id: "existing" }])).toEqual({
      id: "existing",
    });
  });

  test("throws when neither insert nor lookup returns a membership", () => {
    expect(() => pickJoinedRoomMembership([], [])).toThrow(
      "Failed to join room",
    );
  });
});

const databaseUrl = process.env.POSTGRES_URL ?? process.env.DATABASE_URL;
const describeJoinIntegration = isLocalDatabaseUrl(databaseUrl)
  ? describe
  : describe.skip;

describeJoinIntegration("joinRoom", () => {
  test("is idempotent when the same user joins a room concurrently", async () => {
    const userId = crypto.randomUUID();
    const roomCode = crypto.randomBytes(4).toString("hex");

    await db.insert(users).values({
      id: userId,
      nickname: "Join Test",
      email: `${userId}@example.test`,
    });
    await db.insert(rooms).values({
      code: roomCode,
      hostId: userId,
    });

    try {
      const results = await Promise.all([
        joinRoom({ userId, code: roomCode }),
        joinRoom({ userId, code: roomCode }),
        joinRoom({ userId, code: roomCode }),
      ]);

      expect(results).toHaveLength(3);
      for (const membership of results) {
        expect(membership.userId).toBe(userId);
        expect(membership.roomCode).toBe(roomCode);
      }

      const memberships = await db
        .select()
        .from(usersToRooms)
        .where(
          and(
            eq(usersToRooms.userId, userId),
            eq(usersToRooms.roomCode, roomCode),
          ),
        );

      expect(memberships).toHaveLength(1);
    } finally {
      await db
        .delete(usersToRooms)
        .where(
          and(
            eq(usersToRooms.userId, userId),
            eq(usersToRooms.roomCode, roomCode),
          ),
        );
      await db.delete(rooms).where(eq(rooms.code, roomCode));
      await db.delete(users).where(eq(users.id, userId));
    }
  });

  afterAll(async () => {
    await db.$client.end();
  });
});
