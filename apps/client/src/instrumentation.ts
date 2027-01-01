import * as Sentry from "@sentry/nextjs";

import {
  capturePostHogServerExceptionImmediate,
  getPostHogServer,
} from "@ai/utils/posthog-server";
import { getPostHogServerDistinctId } from "@ai/utils/posthog-server-identity";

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
  await capturePostHogServerExceptionImmediate(
    error,
    undefined,
    getPostHogServerDistinctId(),
  );
}
