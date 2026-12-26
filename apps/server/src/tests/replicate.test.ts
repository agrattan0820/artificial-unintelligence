import { describe, expect, jest, test } from "@jest/globals";

import {
  ReplicateRateLimitError,
  getReplicateRetryAfterMs,
  isReplicateRateLimitError,
  withReplicateRateLimitRetry,
} from "../helpers/replicate";

function createRateLimitError({
  retryAfterHeader,
  retryAfterBody,
}: {
  retryAfterHeader?: string;
  retryAfterBody?: number;
} = {}) {
  const headers = new Headers();
  if (retryAfterHeader) {
    headers.set("Retry-After", retryAfterHeader);
  }

  const body =
    retryAfterBody === undefined
      ? "throttled"
      : JSON.stringify({ status: 429, retry_after: retryAfterBody });

  const error = new Error(
    `Request to https://api.replicate.com/v1/predictions failed with status 429 Too Many Requests: ${body}.`,
  );
  Object.assign(error, {
    name: "ApiError",
    response: {
      status: 429,
      headers,
    },
  });
  return error;
}

describe("isReplicateRateLimitError", () => {
  test("detects a 429 API error", () => {
    expect(isReplicateRateLimitError(createRateLimitError())).toBe(true);
  });

  test("detects a wrapped rate-limit error", () => {
    expect(isReplicateRateLimitError(new ReplicateRateLimitError(7))).toBe(
      true,
    );
  });

  test("ignores non-rate-limit failures", () => {
    expect(isReplicateRateLimitError(new Error("boom"))).toBe(false);
  });
});

describe("getReplicateRetryAfterMs", () => {
  test("prefers the Retry-After header", () => {
    expect(
      getReplicateRetryAfterMs(
        createRateLimitError({ retryAfterHeader: "4", retryAfterBody: 9 }),
      ),
    ).toBe(4000);
  });

  test("reads retry_after from the error body when the header is missing", () => {
    expect(
      getReplicateRetryAfterMs(createRateLimitError({ retryAfterBody: 7 })),
    ).toBe(7000);
  });

  test("falls back when no retry hint is present", () => {
    expect(getReplicateRetryAfterMs(createRateLimitError())).toBe(7000);
  });
});

describe("withReplicateRateLimitRetry", () => {
  test("returns the result when the first attempt succeeds", async () => {
    const operation = jest.fn(() => Promise.resolve("ok"));

    await expect(
      withReplicateRateLimitRetry({
        operation,
        sleep: () => Promise.resolve(),
      }),
    ).resolves.toBe("ok");
    expect(operation).toHaveBeenCalledTimes(1);
  });

  test("retries a 429 using retry_after and then succeeds", async () => {
    const operation = jest
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(createRateLimitError({ retryAfterBody: 7 }))
      .mockResolvedValueOnce("ok");
    const sleep = jest.fn((ms: number) => {
      expect(ms).toBe(7000);
      return Promise.resolve();
    });

    await expect(
      withReplicateRateLimitRetry({
        operation,
        sleep,
      }),
    ).resolves.toBe("ok");

    expect(operation).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(7000);
  });

  test("throws a rate-limit error after exhausting retries", async () => {
    const operation = jest.fn(() =>
      Promise.reject(createRateLimitError({ retryAfterBody: 5 })),
    );
    const sleep = jest.fn((ms: number) => {
      expect(ms).toBe(5000);
      return Promise.resolve();
    });

    await expect(
      withReplicateRateLimitRetry({
        operation,
        maxAttempts: 3,
        sleep,
      }),
    ).rejects.toBeInstanceOf(ReplicateRateLimitError);

    expect(operation).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  test("stops instead of retrying when retry_after is longer than the wait budget", async () => {
    const operation = jest.fn(() =>
      Promise.reject(createRateLimitError({ retryAfterBody: 30 })),
    );
    const sleep = jest.fn((ms: number) => {
      expect(ms).toBeGreaterThanOrEqual(0);
      return Promise.resolve();
    });

    await expect(
      withReplicateRateLimitRetry({
        operation,
        maxDelayMs: 15_000,
        sleep,
      }),
    ).rejects.toMatchObject({
      name: "ReplicateRateLimitError",
      retryAfterSeconds: 30,
    });

    expect(operation).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  test("does not retry non-rate-limit errors", async () => {
    const operation = jest.fn(() => Promise.reject(new Error("upstream down")));
    const sleep = jest.fn((ms: number) => {
      expect(ms).toBeGreaterThanOrEqual(0);
      return Promise.resolve();
    });

    await expect(
      withReplicateRateLimitRetry({
        operation,
        sleep,
      }),
    ).rejects.toThrow("upstream down");

    expect(operation).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });
});
