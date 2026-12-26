import { describe, expect, test } from "@jest/globals";

import {
  getReplicateRetryAfterSeconds,
  isReplicateRateLimitError,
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

  test("detects a 429 from the error message when response metadata is missing", () => {
    expect(
      isReplicateRateLimitError(
        new Error(
          "Request to https://api.replicate.com/v1/predictions failed with status 429 Too Many Requests",
        ),
      ),
    ).toBe(true);
  });

  test("ignores non-rate-limit failures", () => {
    expect(isReplicateRateLimitError(new Error("boom"))).toBe(false);
  });
});

describe("getReplicateRetryAfterSeconds", () => {
  test("prefers the Retry-After header", () => {
    expect(
      getReplicateRetryAfterSeconds(
        createRateLimitError({ retryAfterHeader: "4", retryAfterBody: 9 }),
      ),
    ).toBe(4);
  });

  test("reads retry_after from the error body when the header is missing", () => {
    expect(
      getReplicateRetryAfterSeconds(
        createRateLimitError({ retryAfterBody: 7 }),
      ),
    ).toBe(7);
  });

  test("falls back when no retry hint is present", () => {
    expect(getReplicateRetryAfterSeconds(createRateLimitError())).toBe(7);
  });
});
