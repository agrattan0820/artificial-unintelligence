import { describe, expect, test } from "@jest/globals";

import {
  ImageGenerationRateLimitError,
  getImageGenerationRateLimitMessage,
  isImageGenerationRateLimitError,
  parseRetryAfterHeader,
  parseRetryAfterSeconds,
  shouldTreatRoomInfoAsMissing,
} from "./generation-errors";

describe("image generation rate-limit helpers", () => {
  test("identifies rate-limit errors", () => {
    expect(
      isImageGenerationRateLimitError(new ImageGenerationRateLimitError(7)),
    ).toBe(true);
    expect(isImageGenerationRateLimitError(new Error("nope"))).toBe(false);
  });

  test("parses retry hints from headers and JSON bodies", () => {
    expect(parseRetryAfterHeader("7")).toBe(7);
    expect(parseRetryAfterHeader(null)).toBeUndefined();
    expect(parseRetryAfterSeconds({ retryAfter: 5 })).toBe(5);
    expect(parseRetryAfterSeconds({ retryAfter: "5" })).toBeUndefined();
  });

  test("builds a retry message for players", () => {
    expect(getImageGenerationRateLimitMessage(7)).toContain("7 seconds");
    expect(getImageGenerationRateLimitMessage()).toContain("few seconds");
  });
});

describe("invite room lookup helpers", () => {
  test("treats 404 as a missing room", () => {
    expect(shouldTreatRoomInfoAsMissing(404)).toBe(true);
    expect(shouldTreatRoomInfoAsMissing(500)).toBe(false);
  });
});
