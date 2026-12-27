import crypto from "node:crypto";
import { afterAll, afterEach, describe, expect, test } from "@jest/globals";

import {
  clearPersistedPendingDisconnect,
  getPersistedPendingDisconnect,
  persistPendingDisconnect,
} from "../helpers/pending-disconnect-store";
import { closeRedis } from "../redis";

const canRun = Boolean(process.env.REDIS_URL);
const describeStore = canRun ? describe : describe.skip;

describeStore("pending disconnect store", () => {
  const userId = `user-${crypto.randomUUID()}`;
  const roomCode = `room-${crypto.randomUUID()}`;

  afterEach(async () => {
    await clearPersistedPendingDisconnect(userId, roomCode);
  });

  afterAll(async () => {
    await closeRedis();
  });

  test("does not let an older persist overwrite a newer disconnect token", async () => {
    const newerToken = crypto.randomUUID();
    const olderToken = crypto.randomUUID();

    await expect(
      persistPendingDisconnect({
        userId,
        roomCode,
        graceMs: 12_000,
        token: newerToken,
        generation: 2,
      }),
    ).resolves.toBe(true);

    await expect(
      persistPendingDisconnect({
        userId,
        roomCode,
        graceMs: 12_000,
        token: olderToken,
        generation: 1,
      }),
    ).resolves.toBe(false);

    await expect(
      getPersistedPendingDisconnect(userId, roomCode),
    ).resolves.toMatchObject({
      token: newerToken,
      generation: 2,
    });
  });

  test("clears a pending disconnect only when the token matches", async () => {
    const token = crypto.randomUUID();
    await persistPendingDisconnect({
      userId,
      roomCode,
      graceMs: 12_000,
      token,
      generation: 1,
    });

    await clearPersistedPendingDisconnect(
      userId,
      roomCode,
      crypto.randomUUID(),
    );
    await expect(
      getPersistedPendingDisconnect(userId, roomCode),
    ).resolves.toMatchObject({ token });

    await clearPersistedPendingDisconnect(userId, roomCode, token);
    await expect(
      getPersistedPendingDisconnect(userId, roomCode),
    ).resolves.toBeNull();
  });

  test("lets a newer disconnect replace an older token", async () => {
    const olderToken = crypto.randomUUID();
    const newerToken = crypto.randomUUID();

    await persistPendingDisconnect({
      userId,
      roomCode,
      graceMs: 12_000,
      token: olderToken,
      generation: 1,
    });
    await persistPendingDisconnect({
      userId,
      roomCode,
      graceMs: 12_000,
      token: newerToken,
      generation: 2,
    });

    await expect(
      getPersistedPendingDisconnect(userId, roomCode),
    ).resolves.toMatchObject({
      token: newerToken,
    });
  });

  test("does not overwrite a newer token when generations are equal", async () => {
    const firstToken = crypto.randomUUID();
    const secondToken = crypto.randomUUID();

    await persistPendingDisconnect({
      userId,
      roomCode,
      graceMs: 12_000,
      token: firstToken,
      generation: 4,
    });

    await expect(
      persistPendingDisconnect({
        userId,
        roomCode,
        graceMs: 12_000,
        token: secondToken,
        generation: 4,
      }),
    ).resolves.toBe(false);

    await expect(
      getPersistedPendingDisconnect(userId, roomCode),
    ).resolves.toMatchObject({
      token: firstToken,
      generation: 4,
    });
  });
});
