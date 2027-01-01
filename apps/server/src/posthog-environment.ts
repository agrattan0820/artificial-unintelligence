export type PostHogEnv = {
  POSTHOG_KEY?: string | undefined;
  POSTHOG_PROJECT_TOKEN?: string | undefined;
  POSTHOG_HOST?: string | undefined;
  POSTHOG_ENABLED?: string | undefined;
  POSTHOG_ENVIRONMENT?: string | undefined;
  E2E_TESTING?: string | undefined;
  NODE_ENV?: string | undefined;
  RAILWAY_ENVIRONMENT_NAME?: string | undefined;
  RAILWAY_ENVIRONMENT?: string | undefined;
  RAILWAY_PROJECT_ID?: string | undefined;
};

export const DEFAULT_POSTHOG_INGEST_HOST = "https://us.i.posthog.com";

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
  assignEnvValue(env, "POSTHOG_HOST", process.env.POSTHOG_HOST);
  assignEnvValue(env, "POSTHOG_ENABLED", process.env.POSTHOG_ENABLED);
  assignEnvValue(env, "POSTHOG_ENVIRONMENT", process.env.POSTHOG_ENVIRONMENT);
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

function railwayEnvironmentName(env: PostHogEnv): string | undefined {
  return env.RAILWAY_ENVIRONMENT_NAME ?? env.RAILWAY_ENVIRONMENT;
}

export function getPostHogKey(
  env: PostHogEnv = readRuntimeEnv(),
): string | undefined {
  return firstDefined(env.POSTHOG_KEY, env.POSTHOG_PROJECT_TOKEN);
}

export function getPostHogHost(env: PostHogEnv = readRuntimeEnv()): string {
  return env.POSTHOG_HOST ?? DEFAULT_POSTHOG_INGEST_HOST;
}

export function getPostHogEnvironment(
  env: PostHogEnv = readRuntimeEnv(),
): string {
  if (env.POSTHOG_ENVIRONMENT) {
    return env.POSTHOG_ENVIRONMENT;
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

export function isPostHogEnabled(env: PostHogEnv = readRuntimeEnv()): boolean {
  if (env.POSTHOG_ENABLED === "false") {
    return false;
  }

  if (env.E2E_TESTING === "true" || env.NODE_ENV === "test") {
    return false;
  }

  if (!getPostHogKey(env)) {
    return false;
  }

  return Boolean(env.RAILWAY_PROJECT_ID ?? railwayEnvironmentName(env));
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
