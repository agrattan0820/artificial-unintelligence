import { describe, expect, test } from "@jest/globals";

import { getCanonicalRedirectUrl } from "./canonical-host";

describe("getCanonicalRedirectUrl", () => {
  test("redirects the apex host to the canonical NextAuth host", () => {
    expect(
      getCanonicalRedirectUrl({
        requestUrl:
          "https://example.test:3000/api/auth/callback/google?code=synthetic",
        requestHost: "example.test:3000",
        nextAuthUrl: "https://www.example.test",
        vercelEnv: "production",
      }),
    ).toBe("https://www.example.test/api/auth/callback/google?code=synthetic");
  });

  test("leaves the canonical host, localhost, and preview deployment URLs unchanged", () => {
    expect(
      getCanonicalRedirectUrl({
        requestUrl: "https://www.example.test/sign-in",
        requestHost: "www.example.test",
        nextAuthUrl: "https://www.example.test",
        vercelEnv: "production",
      }),
    ).toBeNull();

    expect(
      getCanonicalRedirectUrl({
        requestUrl: "http://localhost:3000/api/auth/callback/google",
        requestHost: "localhost:3000",
        nextAuthUrl: "http://localhost:3000",
        vercelEnv: undefined,
      }),
    ).toBeNull();

    expect(
      getCanonicalRedirectUrl({
        requestUrl: "https://preview-123.vercel.app/sign-in",
        requestHost: "preview-123.vercel.app",
        nextAuthUrl: "https://www.example.test",
        vercelEnv: "preview",
      }),
    ).toBeNull();
  });
});
