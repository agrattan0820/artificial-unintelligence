import crypto from "node:crypto";

import redis from "../redis";

const PENDING_DISCONNECT_PREFIX = "PENDING_DISCONNECT:";
const PENDING_DISCONNECT_GEN_PREFIX = "PENDING_DISCONNECT_GEN:";
const PENDING_DISCONNECT_TTL_MS = 24 * 60 * 60 * 1000;

const PERSIST_IF_CURRENT_SCRIPT = `
local current = redis.call('GET', KEYS[1])
if current then
  local ok, parsed = pcall(cjson.decode, current)
  if ok and type(parsed) == 'table' then
    local existingToken = parsed['token']
    local existingGeneration = tonumber(parsed['generation']) or tonumber(parsed['issuedAt']) or 0
    local incomingToken = ARGV[1]
    local incomingGeneration = tonumber(ARGV[2]) or 0
    if existingToken ~= incomingToken and existingGeneration >= incomingGeneration then
      return 0
    end
  end
end
redis.call('SET', KEYS[1], ARGV[3], 'PX', ARGV[4])
return 1
`;

const CLEAR_IF_TOKEN_SCRIPT = `
local current = redis.call('GET', KEYS[1])
if not current then
  return 0
end
local ok, parsed = pcall(cjson.decode, current)
if not ok or type(parsed) ~= 'table' or parsed['token'] ~= ARGV[1] then
  return 0
end
return redis.call('DEL', KEYS[1])
`;

export type PersistedPendingDisconnect = {
  userId: string;
  roomCode: string;
  gameId?: string;
  expiresAt: number;
  generation: number;
  token: string;
};

function pendingDisconnectKey(userId: string, roomCode: string): string {
  return `${PENDING_DISCONNECT_PREFIX}${userId}:${roomCode}`;
}

function pendingDisconnectGenerationKey(
  userId: string,
  roomCode: string,
): string {
  return `${PENDING_DISCONNECT_GEN_PREFIX}${userId}:${roomCode}`;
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
      generation:
        typeof parsed.generation === "number"
          ? parsed.generation
          : typeof parsed.issuedAt === "number"
            ? parsed.issuedAt
            : 0,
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
  generation,
}: {
  userId: string;
  roomCode: string;
  gameId?: string;
  graceMs: number;
  token?: string;
  generation?: number;
}): Promise<boolean> {
  if (!process.env.REDIS_URL) {
    return false;
  }

  const resolvedGeneration =
    generation ?? (await allocatePendingDisconnectGeneration(userId, roomCode));
  const expiresAt = Date.now() + graceMs;
  const payload = JSON.stringify({
    userId,
    roomCode,
    expiresAt,
    generation: resolvedGeneration,
    token,
    ...(gameId === undefined ? {} : { gameId }),
  });

  const stored = await redis.eval(
    PERSIST_IF_CURRENT_SCRIPT,
    1,
    pendingDisconnectKey(userId, roomCode),
    token,
    String(resolvedGeneration),
    payload,
    String(PENDING_DISCONNECT_TTL_MS),
  );

  return Number(stored) === 1;
}

export async function allocatePendingDisconnectGeneration(
  userId: string,
  roomCode: string,
): Promise<number> {
  if (!process.env.REDIS_URL) {
    return 0;
  }

  const key = pendingDisconnectGenerationKey(userId, roomCode);
  const generation = await redis.incr(key);
  await redis.pexpire(key, PENDING_DISCONNECT_TTL_MS);
  return generation;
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
  token?: string,
): Promise<void> {
  if (!process.env.REDIS_URL) {
    return;
  }

  const key = pendingDisconnectKey(userId, roomCode);
  if (token === undefined) {
    await redis.del(key);
    return;
  }

  await redis.eval(CLEAR_IF_TOKEN_SCRIPT, 1, key, token);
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
