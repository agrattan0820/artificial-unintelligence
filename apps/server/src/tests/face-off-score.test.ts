import { afterAll, afterEach, describe, expect, test } from "@jest/globals";

import {
  claimScorePending,
  getScoreState,
  markScoreDone,
  releaseScorePending,
  voteScoredKey,
  waitForScoreProgress,
} from "../helpers/face-off-score";
import redis, { closeRedis } from "../redis";

const canRun = Boolean(process.env.REDIS_URL);
const describeStore = canRun ? describe : describe.skip;

describeStore("face-off score recovery", () => {
  const scoredKey = voteScoredKey(91, 17);

  afterEach(async () => {
    await redis.del(scoredKey);
  });

  afterAll(async () => {
    await closeRedis();
  });

  test("lets a later caller reclaim scoring after a pending claim expires", async () => {
    await expect(claimScorePending(scoredKey)).resolves.toEqual(
      expect.any(String),
    );
    await expect(claimScorePending(scoredKey)).resolves.toBeNull();
    await expect(getScoreState(scoredKey)).resolves.toBe("pending");

    await redis.pexpire(scoredKey, 200);

    await expect(waitForScoreProgress(scoredKey)).resolves.toBeNull();
    await expect(claimScorePending(scoredKey)).resolves.toEqual(
      expect.any(String),
    );
  });

  test("keeps a completed score from being claimed again", async () => {
    const token = await claimScorePending(scoredKey);
    if (token === null) {
      throw new Error("Expected to claim scoring");
    }
    await expect(markScoreDone(scoredKey, token)).resolves.toBe(true);

    await expect(getScoreState(scoredKey)).resolves.toBe("done");
    await expect(claimScorePending(scoredKey)).resolves.toBeNull();
  });

  test("releases a pending claim so scoring can retry immediately", async () => {
    const token = await claimScorePending(scoredKey);
    if (token === null) {
      throw new Error("Expected to claim scoring");
    }
    await releaseScorePending(scoredKey, token);

    await expect(getScoreState(scoredKey)).resolves.toBeNull();
    await expect(claimScorePending(scoredKey)).resolves.toEqual(
      expect.any(String),
    );
  });

  test("lets the original scorer finish after its claim expires if nobody else claimed", async () => {
    const token = await claimScorePending(scoredKey);
    if (token === null) {
      throw new Error("Expected to claim scoring");
    }

    await redis.del(scoredKey);
    await expect(getScoreState(scoredKey)).resolves.toBeNull();
    await expect(markScoreDone(scoredKey, token)).resolves.toBe(true);
    await expect(getScoreState(scoredKey)).resolves.toBe("done");
  });

  test("does not let an expired scorer release or finish a newer claim", async () => {
    const staleToken = await claimScorePending(scoredKey);
    if (staleToken === null) {
      throw new Error("Expected to claim scoring");
    }

    await redis.del(scoredKey);
    const currentToken = await claimScorePending(scoredKey);
    if (currentToken === null) {
      throw new Error("Expected to reclaim scoring");
    }

    await releaseScorePending(scoredKey, staleToken);
    await expect(getScoreState(scoredKey)).resolves.toBe("pending");
    await expect(markScoreDone(scoredKey, staleToken)).resolves.toBe(false);
    await expect(getScoreState(scoredKey)).resolves.toBe("pending");
    await expect(markScoreDone(scoredKey, currentToken)).resolves.toBe(true);
  });
});
