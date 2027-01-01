import { describe, expect, test } from "@jest/globals";

import {
  getPostHogEnvironment,
  getPostHogInitOptions,
  isPostHogEnabled,
} from "./posthog-environment";

const vercelProduction = {
  NEXT_PUBLIC_POSTHOG_KEY: "phc_test_client",
  NODE_ENV: "production",
  VERCEL_ENV: "production",
};

describe("client PostHog environment gating", () => {
  test("disables PostHog for local, test, and sandbox runs even when a key is present", () => {
    expect(
      isPostHogEnabled({
        NODE_ENV: "production",
        NEXT_PUBLIC_POSTHOG_KEY: "phc_test_client",
      }),
    ).toBe(false);
    expect(getPostHogEnvironment({ NODE_ENV: "production" })).toBe(
      "development",
    );

    expect(
      isPostHogEnabled({
        NODE_ENV: "development",
        NEXT_PUBLIC_POSTHOG_KEY: "phc_test_client",
        VERCEL_ENV: "development",
      }),
    ).toBe(false);

    expect(
      getPostHogInitOptions({
        NODE_ENV: "production",
        E2E_TESTING: "true",
        NEXT_PUBLIC_POSTHOG_KEY: "phc_test_client",
        VERCEL_ENV: "production",
      }),
    ).toEqual({
      key: "phc_test_client",
      host: "https://us.i.posthog.com",
      enabled: false,
      environment: "test",
    });
  });

  test("does not enable PostHog from POSTHOG_ENABLED=true outside Vercel production or preview", () => {
    expect(
      isPostHogEnabled({
        POSTHOG_ENABLED: "true",
        NEXT_PUBLIC_POSTHOG_KEY: "phc_test_client",
        NODE_ENV: "production",
      }),
    ).toBe(false);
  });

  test("stays disabled on Vercel when the project key is missing", () => {
    expect(
      isPostHogEnabled({
        NODE_ENV: "production",
        VERCEL_ENV: "production",
      }),
    ).toBe(false);
  });

  test("enables PostHog on Vercel production and preview and tags environments unambiguously", () => {
    expect(getPostHogInitOptions(vercelProduction)).toEqual({
      key: "phc_test_client",
      host: "https://us.i.posthog.com",
      enabled: true,
      environment: "vercel-production",
    });

    expect(
      getPostHogInitOptions({
        NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN: "phc_test_client",
        NODE_ENV: "production",
        NEXT_PUBLIC_VERCEL_ENV: "preview",
      }),
    ).toEqual({
      key: "phc_test_client",
      host: "https://us.i.posthog.com",
      enabled: true,
      environment: "vercel-preview",
    });
  });

  test("honors the PostHog kill switch and explicit environment tags", () => {
    expect(
      getPostHogInitOptions({
        ...vercelProduction,
        POSTHOG_ENVIRONMENT: "staging",
      }),
    ).toEqual({
      key: "phc_test_client",
      host: "https://us.i.posthog.com",
      enabled: true,
      environment: "staging",
    });

    expect(
      isPostHogEnabled({
        ...vercelProduction,
        POSTHOG_ENABLED: "false",
      }),
    ).toBe(false);
  });
});
