import { afterAll, afterEach, describe, expect, test } from "@jest/globals";

import {
  claimScorePending,
  getScoreState,
  markScoreDone,
  parseBasePoints,
  readStoredScoreBasePoints,
  releaseScorePending,
  storeScoreBasePoints,
  votePointsBaseKey,
  voteScoredKey,
  waitForScoreProgress,
} from "../helpers/face-off-score";
import redis, { closeRedis } from "../redis";

const canRun = Boolean(process.env.REDIS_URL);
const describeStore = canRun ? describe : describe.skip;

describe("parseBasePoints", () => {
  test("parses a stored base-points snapshot", () => {
    expect(parseBasePoints(JSON.stringify({ alice: 1000, bob: 250 }))).toEqual({
      alice: 1000,
      bob: 250,
    });
    expect(parseBasePoints("not-json")).toBeNull();
    expect(parseBasePoints(JSON.stringify({ alice: "1000" }))).toBeNull();
  });
});

describeStore("face-off score recovery", () => {
  const scoredKey = voteScoredKey(91, 17);
  const baseKey = votePointsBaseKey(91, 17);

  afterEach(async () => {
    await redis.del(scoredKey, baseKey);
  });

  afterAll(async () => {
    await closeRedis();
  });

  test("lets a later caller reclaim scoring after a pending claim expires", async () => {
    await expect(claimScorePending(scoredKey)).resolves.toBe(true);
    await expect(claimScorePending(scoredKey)).resolves.toBe(false);
    await expect(getScoreState(scoredKey)).resolves.toBe("pending");

    await redis.pexpire(scoredKey, 200);

    await expect(waitForScoreProgress(scoredKey)).resolves.toBeNull();
    await expect(claimScorePending(scoredKey)).resolves.toBe(true);
  });

  test("keeps a completed score from being claimed again", async () => {
    await expect(claimScorePending(scoredKey)).resolves.toBe(true);
    await markScoreDone(scoredKey);

    await expect(getScoreState(scoredKey)).resolves.toBe("done");
    await expect(claimScorePending(scoredKey)).resolves.toBe(false);
  });

  test("releases a pending claim so scoring can retry immediately", async () => {
    await expect(claimScorePending(scoredKey)).resolves.toBe(true);
    await releaseScorePending(scoredKey);

    await expect(getScoreState(scoredKey)).resolves.toBeNull();
    await expect(claimScorePending(scoredKey)).resolves.toBe(true);
  });

  test("reuses the first stored base-points snapshot on retry", async () => {
    await expect(
      storeScoreBasePoints(baseKey, { alice: 1000, bob: 0 }),
    ).resolves.toEqual({ alice: 1000, bob: 0 });

    await expect(
      storeScoreBasePoints(baseKey, { alice: 1750, bob: 250 }),
    ).resolves.toEqual({ alice: 1000, bob: 0 });
    await expect(readStoredScoreBasePoints(baseKey)).resolves.toEqual({
      alice: 1000,
      bob: 0,
    });
  });
});
