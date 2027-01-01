import * as Sentry from "@sentry/nextjs";
import { createOnRequestError } from "@posthog/next";

import {
  getPostHogHost,
  getPostHogKey,
  isPostHogEnabled,
} from "@ai/utils/posthog-environment";
import {
  capturePostHogServerExceptionImmediate,
  getPostHogServer,
} from "@ai/utils/posthog-server";

const posthogKey = getPostHogKey();
const posthogOnRequestError = createOnRequestError({
  ...(posthogKey ? { projectToken: posthogKey } : {}),
  host: getPostHogHost(),
  disabled: !isPostHogEnabled(),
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

export const onRequestError: typeof Sentry.captureRequestError = (
  error,
  request,
  context,
) => {
  Sentry.captureRequestError(error, request, context);
  if (process.env.NEXT_RUNTIME === "edge") {
    void capturePostHogServerExceptionImmediate(error);
    return;
  }

  void posthogOnRequestError(error, request, context);
};
