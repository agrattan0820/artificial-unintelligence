import { PostHog } from "posthog-node";

import {
  getPostHogEnvironment,
  getPostHogHost,
  getPostHogKey,
  isPostHogEnabled,
} from "@ai/utils/posthog-environment";

let posthogServer: PostHog | null = null;
let currentDistinctId: string | undefined;

export function getPostHogServer(): PostHog | null {
  if (!isPostHogEnabled()) {
    return null;
  }

  const key = getPostHogKey();
  if (!key) {
    return null;
  }

  posthogServer ??= new PostHog(key, {
    host: getPostHogHost(),
    flushAt: 1,
    flushInterval: 0,
    enableExceptionAutocapture: process.env.NEXT_RUNTIME === "nodejs",
  });

  return posthogServer;
}

export function identifyPostHogServerUser(userId: string) {
  currentDistinctId = userId;
  getPostHogServer()?.identify({ distinctId: userId });
}

export function resetPostHogServerUser() {
  currentDistinctId = undefined;
}

export function capturePostHogServerException(
  error: unknown,
  properties?: Record<string, unknown>,
) {
  const client = getPostHogServer();
  if (!client) {
    return;
  }

  client.captureException(error, {
    ...(currentDistinctId ? { distinctId: currentDistinctId } : {}),
    properties: {
      environment: getPostHogEnvironment(),
      ...properties,
    },
  });
}

export async function capturePostHogServerExceptionImmediate(
  error: unknown,
  properties?: Record<string, unknown>,
) {
  const client = getPostHogServer();
  if (!client) {
    return;
  }

  await client.captureExceptionImmediate(error, {
    ...(currentDistinctId ? { distinctId: currentDistinctId } : {}),
    properties: {
      environment: getPostHogEnvironment(),
      ...properties,
    },
  });
}
