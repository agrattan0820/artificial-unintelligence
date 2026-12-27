import crypto from "node:crypto";

import redis from "../redis";

export const FACE_OFF_CLAIM_TTL_SECONDS = 3600;
export const DEFAULT_SCORE_PENDING_TTL_SECONDS = 15;

const pendingScores = new Map<string, { token: string; until: number }>();
const scoredQuestions = new Set<string>();

const MARK_DONE_IF_OWNER_OR_UNCLAIMED_SCRIPT = `
local current = redis.call('GET', KEYS[1])
if current == ARGV[1] or current == false or current == 'done' then
  if current ~= 'done' then
    redis.call('SET', KEYS[1], 'done', 'EX', ARGV[2])
  end
  return 1
end
return 0
`;

const RELEASE_IF_OWNER_SCRIPT = `
local current = redis.call('GET', KEYS[1])
if current == ARGV[1] then
  redis.call('DEL', KEYS[1])
  return 1
end
return 0
`;

export type ScoreState = "pending" | "done";

function getScorePendingTtlSeconds(): number {
  return DEFAULT_SCORE_PENDING_TTL_SECONDS;
}

function pendingValue(token: string): string {
  return `pending:${token}`;
}

function isPendingValue(value: string): boolean {
  return value.startsWith("pending:");
}

export function voteScoredKey(gameId: number, questionId: number): string {
  return `VOTE_SCORED:${String(gameId)}:${String(questionId)}`;
}

export function voteAdvancedKey(gameId: number, questionId: number): string {
  return `VOTE_NEXT:${String(gameId)}:${String(questionId)}`;
}

export async function getScoreState(key: string): Promise<ScoreState | null> {
  if (process.env.REDIS_URL) {
    const value = await redis.get(key);
    if (value === "done") {
      return "done";
    }
    if (value && isPendingValue(value)) {
      return "pending";
    }

    scoredQuestions.delete(key);
    pendingScores.delete(key);
    return null;
  }

  if (scoredQuestions.has(key)) {
    return "done";
  }

  const pending = pendingScores.get(key);
  if (pending !== undefined) {
    if (pending.until > Date.now()) {
      return "pending";
    }
    pendingScores.delete(key);
  }

  return null;
}

export async function claimScorePending(key: string): Promise<string | null> {
  const state = await getScoreState(key);
  if (state !== null) {
    return null;
  }

  const token = crypto.randomUUID();
  const ttlSeconds = getScorePendingTtlSeconds();
  if (!process.env.REDIS_URL) {
    pendingScores.set(key, {
      token,
      until: Date.now() + ttlSeconds * 1000,
    });
    return token;
  }

  const stored = await redis.set(
    key,
    pendingValue(token),
    "EX",
    ttlSeconds,
    "NX",
  );
  if (stored !== "OK") {
    return null;
  }

  pendingScores.set(key, {
    token,
    until: Date.now() + ttlSeconds * 1000,
  });
  return token;
}

export async function markScoreDone(
  key: string,
  token: string,
): Promise<boolean> {
  if (!process.env.REDIS_URL) {
    if (scoredQuestions.has(key)) {
      return true;
    }
    const pending = pendingScores.get(key);
    if (pending && pending.token !== token && pending.until > Date.now()) {
      return false;
    }
    pendingScores.delete(key);
    scoredQuestions.add(key);
    return true;
  }

  const marked = await redis.eval(
    MARK_DONE_IF_OWNER_OR_UNCLAIMED_SCRIPT,
    1,
    key,
    pendingValue(token),
    String(FACE_OFF_CLAIM_TTL_SECONDS),
  );
  if (marked !== 1) {
    return false;
  }

  pendingScores.delete(key);
  scoredQuestions.add(key);
  return true;
}

export async function releaseScorePending(key: string, token: string) {
  const pending = pendingScores.get(key);
  if (!pending || pending.token === token) {
    pendingScores.delete(key);
  }

  if (!process.env.REDIS_URL) {
    return;
  }

  await redis.eval(RELEASE_IF_OWNER_SCRIPT, 1, key, pendingValue(token));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export async function waitForScoreProgress(
  key: string,
): Promise<ScoreState | null> {
  const deadline = Date.now() + getScorePendingTtlSeconds() * 1000 + 1_000;
  let state = await getScoreState(key);

  while (state === "pending" && Date.now() < deadline) {
    await sleep(100);
    state = await getScoreState(key);
  }

  return state;
}
