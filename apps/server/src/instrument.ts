import * as Sentry from "@sentry/node";
import { nodeProfilingIntegration } from "@sentry/profiling-node";
import { getSentryInitOptions } from "./sentry-environment";

const sentry = getSentryInitOptions();

if (!Sentry.getClient()) {
  Sentry.init({
    ...sentry,
    integrations: [nodeProfilingIntegration()],
    tracesSampleRate: process.env.NODE_ENV === "production" ? 0.5 : 1.0,
    profileSessionSampleRate: 1.0,
    profileLifecycle: "trace",
  });
}
