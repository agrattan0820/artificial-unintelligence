import { describe, expect, test } from "@jest/globals";

import {
  getSentryEnvironment,
  getSentryInitOptions,
  isSentryEnabled,
} from "./sentry-environment";

describe("client Sentry environment gating", () => {
  test("disables Sentry for local production builds and E2E runs", () => {
    expect(
      isSentryEnabled({
        NODE_ENV: "production",
      }),
    ).toBe(false);
    expect(
      getSentryEnvironment({
        NODE_ENV: "production",
      }),
    ).toBe("development");

    expect(
      isSentryEnabled({
        NODE_ENV: "production",
        E2E_TESTING: "true",
        VERCEL_ENV: "production",
      }),
    ).toBe(false);
    expect(
      getSentryEnvironment({
        E2E_TESTING: "true",
        NODE_ENV: "production",
      }),
    ).toBe("test");
  });

  test("enables Sentry for real Vercel deployments and tags the environment", () => {
    expect(
      getSentryInitOptions({
        NODE_ENV: "production",
        VERCEL_ENV: "production",
      }),
    ).toEqual({
      enabled: true,
      environment: "vercel-production",
    });

    expect(
      getSentryInitOptions({
        NODE_ENV: "production",
        NEXT_PUBLIC_VERCEL_ENV: "preview",
      }),
    ).toEqual({
      enabled: true,
      environment: "vercel-preview",
    });
  });

  test("honors explicit Sentry environment and enable flags", () => {
    expect(
      getSentryInitOptions({
        SENTRY_ENABLED: "true",
        SENTRY_ENVIRONMENT: "staging",
        NODE_ENV: "production",
      }),
    ).toEqual({
      enabled: true,
      environment: "staging",
    });
  });

  test("honors browser-visible NEXT_PUBLIC_ Sentry flags", () => {
    expect(
      getSentryInitOptions({
        NEXT_PUBLIC_SENTRY_ENABLED: "false",
        NEXT_PUBLIC_VERCEL_ENV: "production",
        NODE_ENV: "production",
      }),
    ).toEqual({
      enabled: false,
      environment: "vercel-production",
    });

    expect(
      getSentryInitOptions({
        NEXT_PUBLIC_SENTRY_ENABLED: "true",
        NEXT_PUBLIC_SENTRY_ENVIRONMENT: "staging",
        NODE_ENV: "development",
      }),
    ).toEqual({
      enabled: true,
      environment: "staging",
    });

    expect(
      isSentryEnabled({
        NEXT_PUBLIC_E2E_TESTING: "true",
        NEXT_PUBLIC_VERCEL_ENV: "production",
        NODE_ENV: "production",
      }),
    ).toBe(false);
  });
});
