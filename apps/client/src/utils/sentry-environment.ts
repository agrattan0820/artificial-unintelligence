export type SentryEnv = {
  SENTRY_ENABLED?: string;
  NEXT_PUBLIC_SENTRY_ENABLED?: string;
  SENTRY_ENVIRONMENT?: string;
  NEXT_PUBLIC_SENTRY_ENVIRONMENT?: string;
  E2E_TESTING?: string;
  NODE_ENV?: string;
  VERCEL_ENV?: string;
  NEXT_PUBLIC_VERCEL_ENV?: string;
};

function readRuntimeEnv(): SentryEnv {
  return {
    SENTRY_ENABLED: process.env.SENTRY_ENABLED,
    NEXT_PUBLIC_SENTRY_ENABLED: process.env.NEXT_PUBLIC_SENTRY_ENABLED,
    SENTRY_ENVIRONMENT: process.env.SENTRY_ENVIRONMENT,
    NEXT_PUBLIC_SENTRY_ENVIRONMENT: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT,
    E2E_TESTING: process.env.E2E_TESTING,
    NODE_ENV: process.env.NODE_ENV,
    VERCEL_ENV: process.env.VERCEL_ENV,
    NEXT_PUBLIC_VERCEL_ENV: process.env.NEXT_PUBLIC_VERCEL_ENV,
  };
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

  if (env.E2E_TESTING === "true" || env.NODE_ENV === "test") {
    return "test";
  }

  const vercelEnv = env.VERCEL_ENV ?? env.NEXT_PUBLIC_VERCEL_ENV;
  if (vercelEnv) {
    return vercelEnv === "production"
      ? "vercel-production"
      : `vercel-${vercelEnv}`;
  }

  return "development";
}

export function isSentryEnabled(env: SentryEnv = readRuntimeEnv()): boolean {
  const explicit = explicitEnableFlag(env);
  if (explicit !== undefined) {
    return explicit;
  }

  if (env.E2E_TESTING === "true" || env.NODE_ENV === "test") {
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
