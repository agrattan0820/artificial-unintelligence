import * as Sentry from "@sentry/nextjs";
import { createOnRequestError } from "@posthog/next";

import {
  getPostHogEnvironment,
  getPostHogHost,
  getPostHogKey,
  isPostHogEnabled,
} from "@ai/utils/posthog-environment";
import { getPostHogServer } from "@ai/utils/posthog-server";

const posthogKey = getPostHogKey();
const posthogOnRequestError = createOnRequestError({
  ...(posthogKey ? { projectToken: posthogKey } : {}),
  host: getPostHogHost(),
  disabled: !isPostHogEnabled(),
  beforeCapture: () => ({
    environment: getPostHogEnvironment(),
  }),
});

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("../sentry.server.config");
    getPostHogServer();
  }

  if (process.env.NEXT_RUNTIME === "edge") {
    await import("../sentry.edge.config");
  }
}

export async function onRequestError(
  error: unknown,
  request: Parameters<typeof Sentry.captureRequestError>[1],
  context: Parameters<typeof Sentry.captureRequestError>[2],
) {
  Sentry.captureRequestError(error, request, context);
  await posthogOnRequestError(error, request, context);
}
