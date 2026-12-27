import redis from "../redis";

export const FACE_OFF_CLAIM_TTL_SECONDS = 3600;
export const DEFAULT_SCORE_PENDING_TTL_SECONDS = 15;

const pendingScores = new Map<string, number>();
const scoredQuestions = new Set<string>();
const scoreBasePoints = new Map<string, Record<string, number>>();

export type ScoreState = "pending" | "done";

function getScorePendingTtlSeconds(): number {
  return DEFAULT_SCORE_PENDING_TTL_SECONDS;
}

export function voteScoredKey(gameId: number, questionId: number): string {
  return `VOTE_SCORED:${String(gameId)}:${String(questionId)}`;
}

export function voteAdvancedKey(gameId: number, questionId: number): string {
  return `VOTE_NEXT:${String(gameId)}:${String(questionId)}`;
}

export function votePointsBaseKey(gameId: number, questionId: number): string {
  return `VOTE_POINTS_BASE:${String(gameId)}:${String(questionId)}`;
}

export function parseBasePoints(value: string): Record<string, number> | null {
  try {
    const parsed: unknown = JSON.parse(value);
    if (typeof parsed !== "object" || parsed === null) {
      return null;
    }

    const points: Record<string, number> = {};
    for (const [userId, pointValue] of Object.entries(parsed)) {
      if (typeof pointValue !== "number") {
        return null;
      }
      points[userId] = pointValue;
    }
    return points;
  } catch {
    return null;
  }
}

export async function getScoreState(key: string): Promise<ScoreState | null> {
  if (process.env.REDIS_URL) {
    const value = await redis.get(key);
    if (value === "done" || value === "pending") {
      return value;
    }

    scoredQuestions.delete(key);
    pendingScores.delete(key);
    return null;
  }

  if (scoredQuestions.has(key)) {
    return "done";
  }

  const pendingUntil = pendingScores.get(key);
  if (pendingUntil !== undefined) {
    if (pendingUntil > Date.now()) {
      return "pending";
    }
    pendingScores.delete(key);
  }

  return null;
}

export async function claimScorePending(key: string): Promise<boolean> {
  const state = await getScoreState(key);
  if (state !== null) {
    return false;
  }

  const ttlSeconds = getScorePendingTtlSeconds();
  if (!process.env.REDIS_URL) {
    pendingScores.set(key, Date.now() + ttlSeconds * 1000);
    return true;
  }

  const stored = await redis.set(key, "pending", "EX", ttlSeconds, "NX");
  if (stored !== "OK") {
    return false;
  }

  pendingScores.set(key, Date.now() + ttlSeconds * 1000);
  return true;
}

export async function markScoreDone(key: string) {
  pendingScores.delete(key);
  scoredQuestions.add(key);
  if (!process.env.REDIS_URL) {
    return;
  }
  await redis.set(key, "done", "EX", FACE_OFF_CLAIM_TTL_SECONDS);
}

export async function releaseScorePending(key: string) {
  pendingScores.delete(key);
  if (!process.env.REDIS_URL) {
    return;
  }

  const value = await redis.get(key);
  if (value === "pending") {
    await redis.del(key);
  }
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

export async function readStoredScoreBasePoints(
  key: string,
): Promise<Record<string, number> | null> {
  if (process.env.REDIS_URL) {
    const stored = await redis.get(key);
    if (!stored) {
      scoreBasePoints.delete(key);
      return null;
    }

    const parsed = parseBasePoints(stored);
    if (!parsed) {
      return null;
    }

    scoreBasePoints.set(key, parsed);
    return parsed;
  }

  return scoreBasePoints.get(key) ?? null;
}

export async function storeScoreBasePoints(
  key: string,
  points: Record<string, number>,
): Promise<Record<string, number>> {
  const existing = await readStoredScoreBasePoints(key);
  if (existing) {
    return existing;
  }

  if (process.env.REDIS_URL) {
    const stored = await redis.set(
      key,
      JSON.stringify(points),
      "EX",
      FACE_OFF_CLAIM_TTL_SECONDS,
      "NX",
    );
    if (stored !== "OK") {
      const raced = await readStoredScoreBasePoints(key);
      if (raced) {
        return raced;
      }
    }
  }

  scoreBasePoints.set(key, points);
  return points;
}
