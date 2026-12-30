import { describe, expect, test } from "@jest/globals";

import {
  getSentryEnvironment,
  getSentryInitOptions,
  isSentryEnabled,
} from "./sentry-environment";

const vercelProduction = {
  NEXT_PUBLIC_SENTRY_DSN: "https://example.ingest.sentry.io/2",
  NODE_ENV: "production",
  VERCEL_ENV: "production",
};

describe("client Sentry environment gating", () => {
  test("disables Sentry for local, test, and sandbox runs even when a DSN is present", () => {
    expect(
      isSentryEnabled({
        NODE_ENV: "production",
        NEXT_PUBLIC_SENTRY_DSN: "https://example.ingest.sentry.io/2",
      }),
    ).toBe(false);
    expect(getSentryEnvironment({ NODE_ENV: "production" })).toBe(
      "development",
    );

    expect(
      isSentryEnabled({
        NODE_ENV: "development",
        NEXT_PUBLIC_SENTRY_DSN: "https://example.ingest.sentry.io/2",
        VERCEL_ENV: "development",
      }),
    ).toBe(false);

    expect(
      getSentryInitOptions({
        NODE_ENV: "production",
        E2E_TESTING: "true",
        NEXT_PUBLIC_SENTRY_DSN: "https://example.ingest.sentry.io/2",
        VERCEL_ENV: "production",
      }),
    ).toEqual({
      dsn: "https://example.ingest.sentry.io/2",
      enabled: false,
      environment: "test",
    });
  });

  test("does not enable Sentry from SENTRY_ENABLED=true outside Vercel production or preview", () => {
    expect(
      isSentryEnabled({
        SENTRY_ENABLED: "true",
        NEXT_PUBLIC_SENTRY_DSN: "https://example.ingest.sentry.io/2",
        NODE_ENV: "production",
      }),
    ).toBe(false);
  });

  test("stays disabled on Vercel when the deployment DSN is missing", () => {
    expect(
      isSentryEnabled({
        NODE_ENV: "production",
        VERCEL_ENV: "production",
      }),
    ).toBe(false);
  });

  test("enables Sentry on Vercel production and preview and tags environments unambiguously", () => {
    expect(getSentryInitOptions(vercelProduction)).toEqual({
      dsn: "https://example.ingest.sentry.io/2",
      enabled: true,
      environment: "vercel-production",
    });

    expect(
      getSentryInitOptions({
        SENTRY_DSN: "https://example.ingest.sentry.io/2",
        NODE_ENV: "production",
        NEXT_PUBLIC_VERCEL_ENV: "preview",
      }),
    ).toEqual({
      dsn: "https://example.ingest.sentry.io/2",
      enabled: true,
      environment: "vercel-preview",
    });
  });

  test("honors the Sentry kill switch and explicit environment tags", () => {
    expect(
      getSentryInitOptions({
        ...vercelProduction,
        SENTRY_ENVIRONMENT: "staging",
      }),
    ).toEqual({
      dsn: "https://example.ingest.sentry.io/2",
      enabled: true,
      environment: "staging",
    });

    expect(
      isSentryEnabled({
        ...vercelProduction,
        SENTRY_ENABLED: "false",
      }),
    ).toBe(false);
  });
});
