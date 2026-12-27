import crypto from "node:crypto";

import redis from "../redis";

const PENDING_DISCONNECT_PREFIX = "PENDING_DISCONNECT:";
const PENDING_DISCONNECT_TTL_MS = 24 * 60 * 60 * 1000;

export type PersistedPendingDisconnect = {
  userId: string;
  roomCode: string;
  gameId?: string;
  expiresAt: number;
  token: string;
};

function pendingDisconnectKey(userId: string, roomCode: string): string {
  return `${PENDING_DISCONNECT_PREFIX}${userId}:${roomCode}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parsePersistedPendingDisconnect(
  value: string,
): PersistedPendingDisconnect | null {
  try {
    const parsed: unknown = JSON.parse(value);
    if (
      !isRecord(parsed) ||
      typeof parsed.userId !== "string" ||
      typeof parsed.roomCode !== "string" ||
      typeof parsed.expiresAt !== "number" ||
      typeof parsed.token !== "string"
    ) {
      return null;
    }

    return {
      userId: parsed.userId,
      roomCode: parsed.roomCode,
      expiresAt: parsed.expiresAt,
      token: parsed.token,
      ...(typeof parsed.gameId === "string" ? { gameId: parsed.gameId } : {}),
    };
  } catch {
    return null;
  }
}

export async function persistPendingDisconnect({
  userId,
  roomCode,
  gameId,
  graceMs,
  token = crypto.randomUUID(),
}: {
  userId: string;
  roomCode: string;
  gameId?: string;
  graceMs: number;
  token?: string;
}): Promise<string | undefined> {
  if (!process.env.REDIS_URL) {
    return undefined;
  }

  const expiresAt = Date.now() + graceMs;
  await redis.set(
    pendingDisconnectKey(userId, roomCode),
    JSON.stringify({
      userId,
      roomCode,
      expiresAt,
      token,
      ...(gameId === undefined ? {} : { gameId }),
    }),
    "PX",
    PENDING_DISCONNECT_TTL_MS,
  );

  return token;
}

export async function getPersistedPendingDisconnect(
  userId: string,
  roomCode: string,
): Promise<PersistedPendingDisconnect | null> {
  if (!process.env.REDIS_URL) {
    return null;
  }

  const value = await redis.get(pendingDisconnectKey(userId, roomCode));
  if (!value) {
    return null;
  }

  return parsePersistedPendingDisconnect(value);
}

export async function clearPersistedPendingDisconnect(
  userId: string,
  roomCode: string,
): Promise<void> {
  if (!process.env.REDIS_URL) {
    return;
  }

  await redis.del(pendingDisconnectKey(userId, roomCode));
}

export async function listPersistedPendingDisconnects(): Promise<
  PersistedPendingDisconnect[]
> {
  if (!process.env.REDIS_URL) {
    return [];
  }

  const pending: PersistedPendingDisconnect[] = [];
  let cursor = "0";

  do {
    const [nextCursor, keys] = await redis.scan(
      cursor,
      "MATCH",
      `${PENDING_DISCONNECT_PREFIX}*`,
      "COUNT",
      100,
    );
    cursor = nextCursor;

    if (keys.length === 0) {
      continue;
    }

    const values = await redis.mget(...keys);
    for (const value of values) {
      if (!value) {
        continue;
      }
      const parsed = parsePersistedPendingDisconnect(value);
      if (parsed) {
        pending.push(parsed);
      }
    }
  } while (cursor !== "0");

  return pending;
}
