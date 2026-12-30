import { describe, expect, test } from "@jest/globals";

import {
  getSentryDsn,
  getSentryEnvironment,
  getSentryInitOptions,
  isLocalSentryHost,
  isSentryEnabled,
  shouldDropSentryEvent,
} from "../sentry-environment";

const railwayProduction = {
  SENTRY_DSN: "https://example.ingest.sentry.io/1",
  NODE_ENV: "production",
  RAILWAY_PROJECT_ID: "synthetic-project",
  RAILWAY_ENVIRONMENT_NAME: "production",
};

describe("server Sentry environment gating", () => {
  test("disables Sentry for local, test, CI, and sandbox runs even when NODE_ENV is production and a DSN is present", () => {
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
      beforeSend: expect.any(Function),
      beforeSendTransaction: expect.any(Function),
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

  test("requires a deployment DSN and does not treat a missing DSN as enabled", () => {
    expect(getSentryDsn({})).toBeUndefined();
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
      beforeSend: expect.any(Function),
      beforeSendTransaction: expect.any(Function),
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
      beforeSend: expect.any(Function),
      beforeSendTransaction: expect.any(Function),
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
      beforeSend: expect.any(Function),
      beforeSendTransaction: expect.any(Function),
    });

    expect(
      isSentryEnabled({
        ...railwayProduction,
        SENTRY_ENABLED: "false",
      }),
    ).toBe(false);
  });
});

describe("server Sentry event filtering", () => {
  test("recognizes localhost and loopback hosts", () => {
    expect(isLocalSentryHost("http://127.0.0.1:44893/account")).toBe(true);
    expect(isLocalSentryHost("localhost:3000")).toBe(true);
    expect(isLocalSentryHost("http://[::1]:8080/ping")).toBe(true);
    expect(isLocalSentryHost("https://www.artificialunintelligence.gg/")).toBe(
      false,
    );
  });

  test("drops localhost, sandbox, and non-Railway events", () => {
    expect(
      shouldDropSentryEvent(
        { request: { url: "http://127.0.0.1:3999/generations" } },
        railwayProduction,
      ),
    ).toBe(true);
    expect(
      shouldDropSentryEvent(
        { server_name: "pod-e8af7bcc-e810-401e-a1c9-1c7c881dd52e" },
        railwayProduction,
      ),
    ).toBe(true);
    expect(
      shouldDropSentryEvent(
        { request: { url: "https://api.artificialunintelligence.gg/" } },
        {
          NODE_ENV: "production",
          SENTRY_DSN: "https://example.ingest.sentry.io/1",
        },
      ),
    ).toBe(true);
  });

  test("keeps Railway events from deployed hosts", () => {
    expect(
      shouldDropSentryEvent(
        {
          server_name: "a38732749dd8",
          request: { url: "https://api.artificialunintelligence.gg/generate" },
        },
        railwayProduction,
      ),
    ).toBe(false);
  });
});
