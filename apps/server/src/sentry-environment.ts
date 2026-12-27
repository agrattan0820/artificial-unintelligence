export type SentryEnv = {
  SENTRY_ENABLED?: string | undefined;
  SENTRY_ENVIRONMENT?: string | undefined;
  E2E_TESTING?: string | undefined;
  NODE_ENV?: string | undefined;
  RAILWAY_ENVIRONMENT_NAME?: string | undefined;
  RAILWAY_ENVIRONMENT?: string | undefined;
  RAILWAY_PROJECT_ID?: string | undefined;
};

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

  assignEnvValue(env, "SENTRY_ENABLED", process.env.SENTRY_ENABLED);
  assignEnvValue(env, "SENTRY_ENVIRONMENT", process.env.SENTRY_ENVIRONMENT);
  assignEnvValue(env, "E2E_TESTING", process.env.E2E_TESTING);
  assignEnvValue(env, "NODE_ENV", process.env.NODE_ENV);
  assignEnvValue(
    env,
    "RAILWAY_ENVIRONMENT_NAME",
    process.env.RAILWAY_ENVIRONMENT_NAME,
  );
  assignEnvValue(env, "RAILWAY_ENVIRONMENT", process.env.RAILWAY_ENVIRONMENT);
  assignEnvValue(env, "RAILWAY_PROJECT_ID", process.env.RAILWAY_PROJECT_ID);

  return env;
}

function explicitEnableFlag(env: SentryEnv): boolean | undefined {
  if (env.SENTRY_ENABLED === "true") {
    return true;
  }
  if (env.SENTRY_ENABLED === "false") {
    return false;
  }
  return undefined;
}

function railwayEnvironmentName(env: SentryEnv): string | undefined {
  return env.RAILWAY_ENVIRONMENT_NAME ?? env.RAILWAY_ENVIRONMENT;
}

export function getSentryEnvironment(
  env: SentryEnv = readRuntimeEnv(),
): string {
  if (env.SENTRY_ENVIRONMENT) {
    return env.SENTRY_ENVIRONMENT;
  }

  if (env.E2E_TESTING === "true" || env.NODE_ENV === "test") {
    return "test";
  }

  const railwayEnv = railwayEnvironmentName(env);
  if (railwayEnv) {
    return `railway-${railwayEnv}`;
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

  return Boolean(env.RAILWAY_PROJECT_ID ?? railwayEnvironmentName(env));
}

export function getSentryInitOptions(env: SentryEnv = readRuntimeEnv()) {
  return {
    enabled: isSentryEnabled(env),
    environment: getSentryEnvironment(env),
  };
}
