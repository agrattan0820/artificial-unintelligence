import redis from "../redis";

const PENDING_DISCONNECT_PREFIX = "PENDING_DISCONNECT:";

export type PersistedPendingDisconnect = {
  userId: string;
  roomCode: string;
  gameId?: string;
  expiresAt: number;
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
      typeof parsed.expiresAt !== "number"
    ) {
      return null;
    }

    return {
      userId: parsed.userId,
      roomCode: parsed.roomCode,
      expiresAt: parsed.expiresAt,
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
}: {
  userId: string;
  roomCode: string;
  gameId?: string;
  graceMs: number;
}): Promise<void> {
  if (!process.env.REDIS_URL) {
    return;
  }

  const expiresAt = Date.now() + graceMs;
  await redis.set(
    pendingDisconnectKey(userId, roomCode),
    JSON.stringify({
      userId,
      roomCode,
      expiresAt,
      ...(gameId === undefined ? {} : { gameId }),
    }),
    "PX",
    graceMs + 60_000,
  );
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
