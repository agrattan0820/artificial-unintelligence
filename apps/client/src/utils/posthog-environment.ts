/**
 * Browser bundles only receive NEXT_PUBLIC_* values and NODE_ENV.
 * next.config.ts forwards POSTHOG_ENABLED, POSTHOG_ENVIRONMENT, and E2E_TESTING
 * onto NEXT_PUBLIC_* so client, server, and edge PostHog stay in agreement.
 */
export type PostHogEnv = {
  POSTHOG_KEY?: string | undefined;
  POSTHOG_PROJECT_TOKEN?: string | undefined;
  NEXT_PUBLIC_POSTHOG_KEY?: string | undefined;
  NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN?: string | undefined;
  POSTHOG_HOST?: string | undefined;
  NEXT_PUBLIC_POSTHOG_HOST?: string | undefined;
  POSTHOG_ENABLED?: string | undefined;
  NEXT_PUBLIC_POSTHOG_ENABLED?: string | undefined;
  POSTHOG_ENVIRONMENT?: string | undefined;
  NEXT_PUBLIC_POSTHOG_ENVIRONMENT?: string | undefined;
  E2E_TESTING?: string | undefined;
  NEXT_PUBLIC_E2E_TESTING?: string | undefined;
  NODE_ENV?: string | undefined;
  VERCEL_ENV?: string | undefined;
  NEXT_PUBLIC_VERCEL_ENV?: string | undefined;
};

const DEFAULT_POSTHOG_INGEST_HOST = "https://us.i.posthog.com";

function firstDefined(
  ...values: Array<string | undefined>
): string | undefined {
  return values.find((value) => value !== undefined && value !== "");
}

function assignEnvValue(
  env: PostHogEnv,
  key: keyof PostHogEnv,
  value: string | undefined,
) {
  if (value !== undefined) {
    env[key] = value;
  }
}

function readRuntimeEnv(): PostHogEnv {
  const env: PostHogEnv = {};

  assignEnvValue(env, "POSTHOG_KEY", process.env.POSTHOG_KEY);
  assignEnvValue(
    env,
    "POSTHOG_PROJECT_TOKEN",
    process.env.POSTHOG_PROJECT_TOKEN,
  );
  assignEnvValue(
    env,
    "NEXT_PUBLIC_POSTHOG_KEY",
    process.env.NEXT_PUBLIC_POSTHOG_KEY,
  );
  assignEnvValue(
    env,
    "NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN",
    process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN,
  );
  assignEnvValue(env, "POSTHOG_HOST", process.env.POSTHOG_HOST);
  assignEnvValue(
    env,
    "NEXT_PUBLIC_POSTHOG_HOST",
    process.env.NEXT_PUBLIC_POSTHOG_HOST,
  );
  assignEnvValue(
    env,
    "POSTHOG_ENABLED",
    firstDefined(
      process.env.NEXT_PUBLIC_POSTHOG_ENABLED,
      process.env.POSTHOG_ENABLED,
    ),
  );
  assignEnvValue(
    env,
    "NEXT_PUBLIC_POSTHOG_ENABLED",
    process.env.NEXT_PUBLIC_POSTHOG_ENABLED,
  );
  assignEnvValue(
    env,
    "POSTHOG_ENVIRONMENT",
    firstDefined(
      process.env.NEXT_PUBLIC_POSTHOG_ENVIRONMENT,
      process.env.POSTHOG_ENVIRONMENT,
    ),
  );
  assignEnvValue(
    env,
    "NEXT_PUBLIC_POSTHOG_ENVIRONMENT",
    process.env.NEXT_PUBLIC_POSTHOG_ENVIRONMENT,
  );
  assignEnvValue(
    env,
    "E2E_TESTING",
    firstDefined(process.env.NEXT_PUBLIC_E2E_TESTING, process.env.E2E_TESTING),
  );
  assignEnvValue(
    env,
    "NEXT_PUBLIC_E2E_TESTING",
    process.env.NEXT_PUBLIC_E2E_TESTING,
  );
  assignEnvValue(env, "NODE_ENV", process.env.NODE_ENV);
  assignEnvValue(
    env,
    "VERCEL_ENV",
    firstDefined(process.env.NEXT_PUBLIC_VERCEL_ENV, process.env.VERCEL_ENV),
  );
  assignEnvValue(
    env,
    "NEXT_PUBLIC_VERCEL_ENV",
    process.env.NEXT_PUBLIC_VERCEL_ENV,
  );

  return env;
}

export function getPostHogKey(
  env: PostHogEnv = readRuntimeEnv(),
): string | undefined {
  return firstDefined(
    env.NEXT_PUBLIC_POSTHOG_KEY,
    env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN,
    env.POSTHOG_KEY,
    env.POSTHOG_PROJECT_TOKEN,
  );
}

export function getPostHogHost(env: PostHogEnv = readRuntimeEnv()): string {
  return (
    firstDefined(env.NEXT_PUBLIC_POSTHOG_HOST, env.POSTHOG_HOST) ??
    DEFAULT_POSTHOG_INGEST_HOST
  );
}

export function getPostHogEnvironment(
  env: PostHogEnv = readRuntimeEnv(),
): string {
  const explicit =
    env.POSTHOG_ENVIRONMENT ?? env.NEXT_PUBLIC_POSTHOG_ENVIRONMENT;
  if (explicit) {
    return explicit;
  }

  if (
    env.E2E_TESTING === "true" ||
    env.NEXT_PUBLIC_E2E_TESTING === "true" ||
    env.NODE_ENV === "test"
  ) {
    return "test";
  }

  const vercelEnv = env.VERCEL_ENV ?? env.NEXT_PUBLIC_VERCEL_ENV;
  if (vercelEnv) {
    return `vercel-${vercelEnv}`;
  }

  return "development";
}

export function isPostHogEnabled(env: PostHogEnv = readRuntimeEnv()): boolean {
  if ((env.POSTHOG_ENABLED ?? env.NEXT_PUBLIC_POSTHOG_ENABLED) === "false") {
    return false;
  }

  if (
    env.E2E_TESTING === "true" ||
    env.NEXT_PUBLIC_E2E_TESTING === "true" ||
    env.NODE_ENV === "test"
  ) {
    return false;
  }

  if (!getPostHogKey(env)) {
    return false;
  }

  const vercelEnv = env.VERCEL_ENV ?? env.NEXT_PUBLIC_VERCEL_ENV;
  return vercelEnv === "production" || vercelEnv === "preview";
}

export function getPostHogInitOptions(env: PostHogEnv = readRuntimeEnv()) {
  const key = getPostHogKey(env);

  return {
    ...(key ? { key } : {}),
    host: getPostHogHost(env),
    enabled: isPostHogEnabled(env),
    environment: getPostHogEnvironment(env),
  };
}
