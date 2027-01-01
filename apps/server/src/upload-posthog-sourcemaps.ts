import { spawnSync } from "node:child_process";

function isRailwayDeploy() {
  return Boolean(
    process.env.RAILWAY_PROJECT_ID ??
    process.env.RAILWAY_ENVIRONMENT_NAME ??
    process.env.RAILWAY_ENVIRONMENT,
  );
}

function hogEnv() {
  const apiKey =
    process.env.HOG_PERSONAL_API_KEY ?? process.env.POSTHOG_API_KEY ?? "";
  const projectId =
    process.env.HOG_PROJECT_ID ?? process.env.POSTHOG_PROJECT_ID ?? "";
  const host =
    process.env.HOG_HOST ??
    process.env.POSTHOG_HOST ??
    "https://us.posthog.com";

  return { apiKey, projectId, host };
}

if (process.env.POSTHOG_ENABLED === "false" || !isRailwayDeploy()) {
  process.exit(0);
}

const { apiKey, projectId, host } = hogEnv();
if (!apiKey || !projectId) {
  console.warn(
    "Skipping PostHog source map upload: set POSTHOG_API_KEY and POSTHOG_PROJECT_ID on Railway.",
  );
  process.exit(0);
}

const result = spawnSync(
  "hog",
  [
    "error-tracking",
    "process",
    "./dist",
    "--kind",
    "js",
    "--release-name",
    "artificial-unintelligence-server",
  ],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      HOG_PERSONAL_API_KEY: apiKey,
      HOG_PROJECT_ID: projectId,
      HOG_HOST: host
        .replace("://us.i.posthog.com", "://us.posthog.com")
        .replace("://eu.i.posthog.com", "://eu.posthog.com"),
    },
  },
);

process.exit(result.status ?? 1);
