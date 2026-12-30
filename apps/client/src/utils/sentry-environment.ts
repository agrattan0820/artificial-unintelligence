/**
 * Browser bundles only receive NEXT_PUBLIC_* values and NODE_ENV.
 * next.config.ts forwards SENTRY_ENABLED, SENTRY_ENVIRONMENT, E2E_TESTING,
 * and SENTRY_DSN onto NEXT_PUBLIC_* so client, server, and edge Sentry stay
 * in agreement.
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

export type SentryEventLike = {
  request?:
    | {
        url?: string | undefined;
        headers?: Record<string, string | undefined> | undefined;
      }
    | undefined;
  tags?: Record<string, unknown> | undefined;
  server_name?: string | undefined;
};

const LOCAL_HOSTNAMES = new Set([
  "localhost",
  "127.0.0.1",
  "::1",
  "[::1]",
  "0.0.0.0",
]);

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
    "SENTRY_DSN",
    firstDefined(process.env.SENTRY_DSN, process.env.NEXT_PUBLIC_SENTRY_DSN),
  );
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

function vercelEnvironmentName(env: SentryEnv): string | undefined {
  return env.VERCEL_ENV ?? env.NEXT_PUBLIC_VERCEL_ENV;
}

function isTestOrE2E(env: SentryEnv): boolean {
  return (
    env.E2E_TESTING === "true" ||
    env.NEXT_PUBLIC_E2E_TESTING === "true" ||
    env.NODE_ENV === "test"
  );
}

function isDeployedVercelEnvironment(env: SentryEnv): boolean {
  const vercelEnv = vercelEnvironmentName(env);
  return vercelEnv === "production" || vercelEnv === "preview";
}

export function getSentryDsn(
  env: SentryEnv = readRuntimeEnv(),
): string | undefined {
  return firstDefined(env.NEXT_PUBLIC_SENTRY_DSN, env.SENTRY_DSN);
}

export function getSentryEnvironment(
  env: SentryEnv = readRuntimeEnv(),
): string {
  const explicit = env.SENTRY_ENVIRONMENT ?? env.NEXT_PUBLIC_SENTRY_ENVIRONMENT;
  if (explicit) {
    return explicit;
  }

  if (isTestOrE2E(env)) {
    return "test";
  }

  const vercelEnv = vercelEnvironmentName(env);
  if (vercelEnv) {
    return `vercel-${vercelEnv}`;
  }

  return "development";
}

export function isSentryEnabled(env: SentryEnv = readRuntimeEnv()): boolean {
  if (explicitEnableFlag(env) === false) {
    return false;
  }

  if (isTestOrE2E(env)) {
    return false;
  }

  if (!getSentryDsn(env)) {
    return false;
  }

  // Vercel sets CI during builds, so CI is not a disable signal by itself.
  // Non-Vercel CI, local, and sandbox runs fail the deployed-environment check.
  return isDeployedVercelEnvironment(env);
}

function hostnameFromUrlOrHost(value: string): string | undefined {
  const trimmed = value.trim();
  if (trimmed === "") {
    return undefined;
  }

  try {
    if (trimmed.includes("://")) {
      return new URL(trimmed).hostname.toLowerCase();
    }
  } catch {
    return undefined;
  }

  if (trimmed.startsWith("[")) {
    const end = trimmed.indexOf("]");
    return end === -1
      ? trimmed.toLowerCase()
      : trimmed.slice(0, end + 1).toLowerCase();
  }

  return trimmed.split(":")[0]?.toLowerCase();
}

export function isLocalSentryHost(value: string | undefined): boolean {
  if (!value) {
    return false;
  }

  const hostname = hostnameFromUrlOrHost(value);
  if (!hostname) {
    return false;
  }

  return LOCAL_HOSTNAMES.has(hostname) || hostname.endsWith(".localhost");
}

function headerValue(
  headers: Record<string, string | undefined> | undefined,
  name: string,
): string | undefined {
  if (!headers) {
    return undefined;
  }

  const match = Object.entries(headers).find(
    ([key]) => key.toLowerCase() === name,
  );
  return match?.[1];
}

function isSandboxServerName(serverName: string | undefined): boolean {
  if (!serverName) {
    return false;
  }

  const normalized = serverName.toLowerCase();
  return normalized === "cursor" || normalized.startsWith("pod-");
}

export function shouldDropSentryEvent(
  event: SentryEventLike,
  env: SentryEnv = readRuntimeEnv(),
): boolean {
  if (!isSentryEnabled(env)) {
    return true;
  }

  if (isSandboxServerName(event.server_name)) {
    return true;
  }

  const requestUrl = event.request?.url;
  const requestHost = headerValue(event.request?.headers, "host");
  const taggedUrl =
    typeof event.tags?.url === "string" ? event.tags.url : undefined;

  return (
    isLocalSentryHost(requestUrl) ||
    isLocalSentryHost(requestHost) ||
    isLocalSentryHost(taggedUrl)
  );
}

export function dropNonDeployedSentryEvent<T extends SentryEventLike>(
  event: T,
): T | null {
  return shouldDropSentryEvent(event) ? null : event;
}

export function getSentryInitOptions(env: SentryEnv = readRuntimeEnv()) {
  const dsn = getSentryDsn(env);

  return {
    ...(dsn ? { dsn } : {}),
    enabled: isSentryEnabled(env),
    environment: getSentryEnvironment(env),
    beforeSend: dropNonDeployedSentryEvent,
    beforeSendTransaction: dropNonDeployedSentryEvent,
  };
}
