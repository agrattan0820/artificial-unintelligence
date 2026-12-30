/**
 * Browser bundles only receive NEXT_PUBLIC_* values and NODE_ENV.
 * next.config.ts forwards SENTRY_ENABLED, SENTRY_ENVIRONMENT, and E2E_TESTING
 * onto NEXT_PUBLIC_* so client, server, and edge Sentry stay in agreement.
 */
export type SentryEnv = {
  SENTRY_DSN?: string | undefined;
  NEXT_PUBLIC_SENTRY_DSN?: string | undefined;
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

  assignEnvValue(env, "SENTRY_DSN", process.env.SENTRY_DSN);
  assignEnvValue(
    env,
    "NEXT_PUBLIC_SENTRY_DSN",
    process.env.NEXT_PUBLIC_SENTRY_DSN,
  );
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

function sentryDsn(env: SentryEnv): string | undefined {
  return firstDefined(env.NEXT_PUBLIC_SENTRY_DSN, env.SENTRY_DSN);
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
  if ((env.SENTRY_ENABLED ?? env.NEXT_PUBLIC_SENTRY_ENABLED) === "false") {
    return false;
  }

  if (
    env.E2E_TESTING === "true" ||
    env.NEXT_PUBLIC_E2E_TESTING === "true" ||
    env.NODE_ENV === "test"
  ) {
    return false;
  }

  if (!sentryDsn(env)) {
    return false;
  }

  const vercelEnv = env.VERCEL_ENV ?? env.NEXT_PUBLIC_VERCEL_ENV;
  return vercelEnv === "production" || vercelEnv === "preview";
}

export function getSentryInitOptions(env: SentryEnv = readRuntimeEnv()) {
  const dsn = sentryDsn(env);

  return {
    ...(dsn ? { dsn } : {}),
    enabled: isSentryEnabled(env),
    environment: getSentryEnvironment(env),
  };
}
