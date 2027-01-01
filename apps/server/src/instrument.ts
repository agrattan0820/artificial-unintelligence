import * as Sentry from "@sentry/node";
import { nodeProfilingIntegration } from "@sentry/profiling-node";
import { getSentryInitOptions } from "./sentry-environment";
import { shutdownPostHog } from "./posthog";

const sentry = getSentryInitOptions();

Sentry.init({
  ...sentry,
  integrations: [nodeProfilingIntegration()],
  tracesSampleRate: process.env.NODE_ENV === "production" ? 0.5 : 1.0,
  profileSessionSampleRate: 1.0,
  profileLifecycle: "trace",
});

async function shutdown() {
  await shutdownPostHog();
}

process.on("SIGTERM", () => {
  void shutdown();
});
process.on("SIGINT", () => {
  void shutdown();
});
