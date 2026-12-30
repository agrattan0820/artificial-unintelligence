import { describe, expect, test } from "@jest/globals";

import {
  getSentryDsn,
  getSentryEnvironment,
  getSentryInitOptions,
  isLocalSentryHost,
  isSentryEnabled,
  shouldDropSentryEvent,
} from "./sentry-environment";

const vercelProduction = {
  NEXT_PUBLIC_SENTRY_DSN: "https://example.ingest.sentry.io/2",
  NODE_ENV: "production",
  VERCEL_ENV: "production",
};

describe("client Sentry environment gating", () => {
  test("disables Sentry for local, test, and sandbox runs even when NODE_ENV is production and a DSN is present", () => {
    expect(
      isSentryEnabled({
        NODE_ENV: "production",
        NEXT_PUBLIC_SENTRY_DSN: "https://example.ingest.sentry.io/2",
      }),
    ).toBe(false);
    expect(
      getSentryEnvironment({
        NODE_ENV: "production",
      }),
    ).toBe("development");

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
      beforeSend: expect.any(Function),
      beforeSendTransaction: expect.any(Function),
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

  test("requires a deployment DSN and does not treat a missing DSN as enabled", () => {
    expect(getSentryDsn({})).toBeUndefined();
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
      beforeSend: expect.any(Function),
      beforeSendTransaction: expect.any(Function),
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
      beforeSend: expect.any(Function),
      beforeSendTransaction: expect.any(Function),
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
      beforeSend: expect.any(Function),
      beforeSendTransaction: expect.any(Function),
    });

    expect(
      isSentryEnabled({
        ...vercelProduction,
        SENTRY_ENABLED: "false",
      }),
    ).toBe(false);
  });
});

describe("client Sentry event filtering", () => {
  test("recognizes localhost and loopback hosts", () => {
    expect(isLocalSentryHost("http://127.0.0.1:44893/account")).toBe(true);
    expect(isLocalSentryHost("localhost:3000")).toBe(true);
    expect(isLocalSentryHost("http://[::1]:3000/account")).toBe(true);
    expect(
      isLocalSentryHost("https://www.artificialunintelligence.gg/account"),
    ).toBe(false);
  });

  test("drops localhost, sandbox, and non-Vercel events", () => {
    expect(
      shouldDropSentryEvent(
        {
          request: { url: "http://127.0.0.1:44893/account" },
          tags: { url: "http://127.0.0.1:44893/account" },
        },
        vercelProduction,
      ),
    ).toBe(true);
    expect(
      shouldDropSentryEvent(
        { server_name: "pod-e8af7bcc-e810-401e-a1c9-1c7c881dd52e" },
        vercelProduction,
      ),
    ).toBe(true);
    expect(
      shouldDropSentryEvent(
        {
          request: {
            url: "https://www.artificialunintelligence.gg/account",
          },
        },
        {
          NODE_ENV: "production",
          NEXT_PUBLIC_SENTRY_DSN: "https://example.ingest.sentry.io/2",
        },
      ),
    ).toBe(true);
  });

  test("keeps Vercel events from deployed hosts", () => {
    expect(
      shouldDropSentryEvent(
        {
          request: {
            url: "https://www.artificialunintelligence.gg/account",
          },
        },
        vercelProduction,
      ),
    ).toBe(false);
    expect(
      shouldDropSentryEvent(
        {
          request: {
            url: "https://artificial-unintelligence-git-preview.vercel.app/",
          },
        },
        {
          NEXT_PUBLIC_SENTRY_DSN: "https://example.ingest.sentry.io/2",
          VERCEL_ENV: "preview",
        },
      ),
    ).toBe(false);
  });
});
