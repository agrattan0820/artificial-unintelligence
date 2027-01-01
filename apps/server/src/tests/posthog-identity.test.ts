import { describe, expect, test } from "vitest";

import { getPostHogDistinctId, runWithPostHogUser } from "../posthog";

describe("server PostHog identity scope", () => {
  test("keeps distinct ids inside the current request and clears them afterward", async () => {
    expect(getPostHogDistinctId()).toBeUndefined();

    await runWithPostHogUser("user-a", async () => {
      await Promise.resolve();
      expect(getPostHogDistinctId()).toBe("user-a");
    });

    expect(getPostHogDistinctId()).toBeUndefined();

    await Promise.all([
      runWithPostHogUser("user-b", async () => {
        await Promise.resolve();
        expect(getPostHogDistinctId()).toBe("user-b");
      }),
      runWithPostHogUser("user-c", async () => {
        await Promise.resolve();
        expect(getPostHogDistinctId()).toBe("user-c");
      }),
    ]);

    expect(getPostHogDistinctId()).toBeUndefined();
  });
});
