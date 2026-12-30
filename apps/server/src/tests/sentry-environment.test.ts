import { describe, expect, test } from "@jest/globals";

import {
  getSentryEnvironment,
  getSentryInitOptions,
  isSentryEnabled,
} from "../sentry-environment";

const railwayProduction = {
  SENTRY_DSN: "https://example.ingest.sentry.io/1",
  NODE_ENV: "production",
  RAILWAY_PROJECT_ID: "synthetic-project",
  RAILWAY_ENVIRONMENT_NAME: "production",
};

describe("server Sentry environment gating", () => {
  test("disables Sentry for local, test, and E2E runs even when a DSN is present", () => {
    expect(
      isSentryEnabled({
        NODE_ENV: "production",
        SENTRY_DSN: "https://example.ingest.sentry.io/1",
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
        SENTRY_DSN: "https://example.ingest.sentry.io/1",
        RAILWAY_PROJECT_ID: "synthetic-project",
      }),
    ).toBe(false);

    expect(
      getSentryInitOptions({
        NODE_ENV: "production",
        E2E_TESTING: "true",
        SENTRY_DSN: "https://example.ingest.sentry.io/1",
        RAILWAY_ENVIRONMENT_NAME: "production",
        RAILWAY_PROJECT_ID: "synthetic-project",
      }),
    ).toEqual({
      dsn: "https://example.ingest.sentry.io/1",
      enabled: false,
      environment: "test",
    });
  });

  test("does not enable Sentry from SENTRY_ENABLED=true outside Railway", () => {
    expect(
      isSentryEnabled({
        SENTRY_ENABLED: "true",
        SENTRY_DSN: "https://example.ingest.sentry.io/1",
        NODE_ENV: "production",
      }),
    ).toBe(false);
  });

  test("stays disabled on Railway when the deployment DSN is missing", () => {
    expect(
      isSentryEnabled({
        NODE_ENV: "production",
        RAILWAY_PROJECT_ID: "synthetic-project",
        RAILWAY_ENVIRONMENT_NAME: "production",
      }),
    ).toBe(false);
  });

  test("enables Sentry on Railway and tags environments unambiguously", () => {
    expect(getSentryInitOptions(railwayProduction)).toEqual({
      dsn: "https://example.ingest.sentry.io/1",
      enabled: true,
      environment: "railway-production",
    });

    expect(
      getSentryInitOptions({
        SENTRY_DSN: "https://example.ingest.sentry.io/1",
        NODE_ENV: "production",
        RAILWAY_PROJECT_ID: "synthetic-project",
        RAILWAY_ENVIRONMENT_NAME: "dev",
      }),
    ).toEqual({
      dsn: "https://example.ingest.sentry.io/1",
      enabled: true,
      environment: "railway-dev",
    });
  });

  test("honors the Sentry kill switch and explicit environment tags", () => {
    expect(
      getSentryInitOptions({
        ...railwayProduction,
        SENTRY_ENVIRONMENT: "staging",
      }),
    ).toEqual({
      dsn: "https://example.ingest.sentry.io/1",
      enabled: true,
      environment: "staging",
    });

    expect(
      isSentryEnabled({
        ...railwayProduction,
        SENTRY_ENABLED: "false",
      }),
    ).toBe(false);
  });
});
