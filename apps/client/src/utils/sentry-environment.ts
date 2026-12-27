/**
 * Browser bundles only receive NEXT_PUBLIC_* values and NODE_ENV.
 * next.config.ts forwards SENTRY_ENABLED, SENTRY_ENVIRONMENT, and E2E_TESTING
 * onto NEXT_PUBLIC_* so client, server, and edge Sentry stay in agreement.
 */
export type SentryEnv = {
  SENTRY_ENABLED?: string | undefined;
  NEXT_PUBLIC_SENTRY_ENABLED?: string | undefined;
  SENTRY_ENVIRONMENT?: string | undefined;
  NEXT_PUBLIC_SENTRY_ENVIRONMENT?: string | undefined;
  E2E_TESTING?: string | undefined;
  NEXT_PUBLIC_E2E_TESTING?: string | undefined;
  NODE_ENV?: string | undefined;
  VERCEL_ENV?: string | undefined;
  NEXT_PUBLIC_VERCEL_ENV?: string | undefined;
};

function firstDefined(
  ...values: Array<string | undefined>
): string | undefined {
  return values.find((value) => value !== undefined && value !== "");
}

function assignEnvValue(
  env: SentryEnv,
  key: keyof SentryEnv,
  value: string | undefined,
) {
  if (value !== undefined) {
    env[key] = value;
  }
}

function readRuntimeEnv(): SentryEnv {
  const env: SentryEnv = {};

  assignEnvValue(
    env,
    "SENTRY_ENABLED",
    firstDefined(
      process.env.NEXT_PUBLIC_SENTRY_ENABLED,
      process.env.SENTRY_ENABLED,
    ),
  );
  assignEnvValue(
    env,
    "NEXT_PUBLIC_SENTRY_ENABLED",
    process.env.NEXT_PUBLIC_SENTRY_ENABLED,
  );
  assignEnvValue(
    env,
    "SENTRY_ENVIRONMENT",
    firstDefined(
      process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT,
      process.env.SENTRY_ENVIRONMENT,
    ),
  );
  assignEnvValue(
    env,
    "NEXT_PUBLIC_SENTRY_ENVIRONMENT",
    process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT,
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

function explicitEnableFlag(env: SentryEnv): boolean | undefined {
  const value = env.SENTRY_ENABLED ?? env.NEXT_PUBLIC_SENTRY_ENABLED;
  if (value === "true") {
    return true;
  }
  if (value === "false") {
    return false;
  }
  return undefined;
}

export function getSentryEnvironment(
  env: SentryEnv = readRuntimeEnv(),
): string {
  const explicit = env.SENTRY_ENVIRONMENT ?? env.NEXT_PUBLIC_SENTRY_ENVIRONMENT;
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

export function isSentryEnabled(env: SentryEnv = readRuntimeEnv()): boolean {
  const explicit = explicitEnableFlag(env);
  if (explicit !== undefined) {
    return explicit;
  }

  if (
    env.E2E_TESTING === "true" ||
    env.NEXT_PUBLIC_E2E_TESTING === "true" ||
    env.NODE_ENV === "test"
  ) {
    return false;
  }

  const vercelEnv = env.VERCEL_ENV ?? env.NEXT_PUBLIC_VERCEL_ENV;
  return vercelEnv === "production" || vercelEnv === "preview";
}

export function getSentryInitOptions(env: SentryEnv = readRuntimeEnv()) {
  return {
    enabled: isSentryEnabled(env),
    environment: getSentryEnvironment(env),
  };
}
