import { describe, expect, test } from "vitest";

import { getVerifiedSocketUserId } from "../utils";

describe("verified socket user id", () => {
  test("uses the session user stored after auth and ignores a missing value", () => {
    expect(
      getVerifiedSocketUserId({
        data: { userId: "session-user" },
      }),
    ).toBe("session-user");

    expect(getVerifiedSocketUserId({ data: {} })).toBeUndefined();
  });
});
