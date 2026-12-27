import { describe, expect, test } from "@jest/globals";

import {
  getSentryEnvironment,
  getSentryInitOptions,
  isSentryEnabled,
} from "../sentry-environment";

describe("server Sentry environment gating", () => {
  test("disables Sentry for local, test, and E2E runs even when NODE_ENV is production", () => {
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
        NODE_ENV: "test",
        RAILWAY_PROJECT_ID: "synthetic-project",
      }),
    ).toBe(false);

    expect(
      getSentryInitOptions({
        NODE_ENV: "production",
        E2E_TESTING: "true",
        RAILWAY_ENVIRONMENT_NAME: "production",
        RAILWAY_PROJECT_ID: "synthetic-project",
      }),
    ).toEqual({
      enabled: false,
      environment: "test",
    });
  });

  test("enables Sentry on Railway and tags environments unambiguously", () => {
    expect(
      getSentryInitOptions({
        NODE_ENV: "production",
        RAILWAY_PROJECT_ID: "synthetic-project",
        RAILWAY_ENVIRONMENT_NAME: "production",
      }),
    ).toEqual({
      enabled: true,
      environment: "railway-production",
    });

    expect(
      getSentryInitOptions({
        NODE_ENV: "production",
        RAILWAY_PROJECT_ID: "synthetic-project",
        RAILWAY_ENVIRONMENT_NAME: "dev",
      }),
    ).toEqual({
      enabled: true,
      environment: "railway-dev",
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

    expect(
      isSentryEnabled({
        SENTRY_ENABLED: "false",
        RAILWAY_ENVIRONMENT_NAME: "production",
        RAILWAY_PROJECT_ID: "synthetic-project",
      }),
    ).toBe(false);
  });
});
