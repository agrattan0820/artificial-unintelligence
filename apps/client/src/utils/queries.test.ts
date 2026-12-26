import { afterEach, describe, expect, jest, test } from "@jest/globals";
import * as Sentry from "@sentry/nextjs";

import { ImageGenerationRateLimitError } from "./generation-errors";
import { generateSDXLImages, getRoomInfo } from "./queries";

jest.mock("@sentry/nextjs", () => ({
  captureException: jest.fn(),
}));

const captureException = jest.mocked(Sentry.captureException);

describe("getRoomInfo", () => {
  afterEach(() => {
    jest.restoreAllMocks();
    captureException.mockReset();
  });

  test("returns null for a missing room without throwing", async () => {
    jest.spyOn(global, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ error: "Room was not found" }), {
        status: 404,
      }),
    );

    await expect(getRoomInfo("missing-room")).resolves.toBeNull();
    expect(captureException).not.toHaveBeenCalled();
  });

  test("throws for unexpected room lookup failures", async () => {
    jest.spyOn(global, "fetch").mockResolvedValue(
      new Response("nope", {
        status: 500,
      }),
    );

    await expect(getRoomInfo("broken-room")).rejects.toThrow(
      "Failed to obtain room info",
    );
  });
});

describe("generateSDXLImages", () => {
  afterEach(() => {
    jest.restoreAllMocks();
    captureException.mockReset();
  });

  test("throws a rate-limit error for 429 responses without reporting to Sentry", async () => {
    jest.spyOn(global, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ retryAfter: 7 }), {
        status: 429,
        headers: { "Retry-After": "7" },
      }),
    );

    await expect(generateSDXLImages("a funny dog")).rejects.toBeInstanceOf(
      ImageGenerationRateLimitError,
    );
    expect(captureException).not.toHaveBeenCalled();
  });

  test("reports unexpected generation failures and rethrows", async () => {
    jest.spyOn(global, "fetch").mockResolvedValue(
      new Response("nope", {
        status: 500,
      }),
    );

    await expect(generateSDXLImages("a funny dog")).rejects.toThrow(
      "Request failed with status 500",
    );
    expect(captureException).toHaveBeenCalledTimes(1);
  });

  test("returns generated image URLs on success", async () => {
    jest.spyOn(global, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          result: [
            "https://example.test/one.png",
            "https://example.test/two.png",
          ],
        }),
        { status: 200 },
      ),
    );

    await expect(generateSDXLImages("a funny dog")).resolves.toEqual([
      "https://example.test/one.png",
      "https://example.test/two.png",
    ]);
  });
});
