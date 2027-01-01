import { describe, expect, test } from "vitest";

import {
  getPostHogEnvironment,
  getPostHogInitOptions,
  isPostHogEnabled,
} from "../posthog-environment";

const railwayProduction = {
  POSTHOG_KEY: "phc_test_server",
  NODE_ENV: "production",
  RAILWAY_PROJECT_ID: "synthetic-project",
  RAILWAY_ENVIRONMENT_NAME: "production",
};

describe("server PostHog environment gating", () => {
  test("disables PostHog for local, test, and E2E runs even when a key is present", () => {
    expect(
      isPostHogEnabled({
        NODE_ENV: "production",
        POSTHOG_KEY: "phc_test_server",
      }),
    ).toBe(false);
    expect(
      getPostHogEnvironment({
        NODE_ENV: "production",
      }),
    ).toBe("development");

    expect(
      isPostHogEnabled({
        NODE_ENV: "test",
        POSTHOG_KEY: "phc_test_server",
        RAILWAY_PROJECT_ID: "synthetic-project",
      }),
    ).toBe(false);

    expect(
      getPostHogInitOptions({
        NODE_ENV: "production",
        E2E_TESTING: "true",
        POSTHOG_KEY: "phc_test_server",
        RAILWAY_ENVIRONMENT_NAME: "production",
        RAILWAY_PROJECT_ID: "synthetic-project",
      }),
    ).toEqual({
      key: "phc_test_server",
      host: "https://us.i.posthog.com",
      enabled: false,
      environment: "test",
    });
  });

  test("does not enable PostHog from POSTHOG_ENABLED=true outside Railway", () => {
    expect(
      isPostHogEnabled({
        POSTHOG_ENABLED: "true",
        POSTHOG_KEY: "phc_test_server",
        NODE_ENV: "production",
      }),
    ).toBe(false);
  });

  test("stays disabled on Railway when the project key is missing", () => {
    expect(
      isPostHogEnabled({
        NODE_ENV: "production",
        RAILWAY_PROJECT_ID: "synthetic-project",
        RAILWAY_ENVIRONMENT_NAME: "production",
      }),
    ).toBe(false);
  });

  test("enables PostHog on Railway and tags environments unambiguously", () => {
    expect(getPostHogInitOptions(railwayProduction)).toEqual({
      key: "phc_test_server",
      host: "https://us.i.posthog.com",
      enabled: true,
      environment: "railway-production",
    });

    expect(
      getPostHogInitOptions({
        POSTHOG_PROJECT_TOKEN: "phc_test_server",
        NODE_ENV: "production",
        RAILWAY_PROJECT_ID: "synthetic-project",
        RAILWAY_ENVIRONMENT_NAME: "dev",
      }),
    ).toEqual({
      key: "phc_test_server",
      host: "https://us.i.posthog.com",
      enabled: true,
      environment: "railway-dev",
    });
  });

  test("honors the PostHog kill switch and explicit environment tags", () => {
    expect(
      getPostHogInitOptions({
        ...railwayProduction,
        POSTHOG_ENVIRONMENT: "staging",
      }),
    ).toEqual({
      key: "phc_test_server",
      host: "https://us.i.posthog.com",
      enabled: true,
      environment: "staging",
    });

    expect(
      isPostHogEnabled({
        ...railwayProduction,
        POSTHOG_ENABLED: "false",
      }),
    ).toBe(false);
  });
});
