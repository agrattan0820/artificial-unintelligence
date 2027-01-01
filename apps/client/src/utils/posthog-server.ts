import { after } from "next/server";
import { PostHog } from "posthog-node";

import {
  getPostHogEnvironment,
  getPostHogHost,
  getPostHogKey,
  isPostHogEnabled,
} from "@ai/utils/posthog-environment";

let posthogServer: PostHog | null = null;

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

function keepAlive(promise: Promise<unknown>) {
  try {
    after(() => promise);
  } catch {
    void promise;
  }
}

export function capturePostHogServerException(
  error: unknown,
  properties?: Record<string, unknown>,
  distinctId?: string,
) {
  const client = getPostHogServer();
  if (!client) {
    return;
  }

  keepAlive(
    client.captureExceptionImmediate(error, {
      ...(distinctId ? { distinctId } : {}),
      properties: {
        environment: getPostHogEnvironment(),
        ...properties,
      },
    }),
  );
}

export async function capturePostHogServerExceptionImmediate(
  error: unknown,
  properties?: Record<string, unknown>,
  distinctId?: string,
) {
  const client = getPostHogServer();
  if (!client) {
    return;
  }

  await client.captureExceptionImmediate(error, {
    ...(distinctId ? { distinctId } : {}),
    properties: {
      environment: getPostHogEnvironment(),
      ...properties,
    },
  });
}
