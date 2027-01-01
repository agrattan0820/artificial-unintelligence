import { PostHog } from "posthog-node";

import {
  getPostHogEnvironment,
  getPostHogInitOptions,
} from "./posthog-environment";

const options = getPostHogInitOptions();

export const posthog =
  options.enabled && options.key
    ? new PostHog(options.key, {
        host: options.host,
        enableExceptionAutocapture: true,
      })
    : null;

let currentDistinctId: string | undefined;

export function identifyPostHogUser(userId: string) {
  currentDistinctId = userId;
  posthog?.identify({ distinctId: userId });
}

export function capturePostHogException(error: unknown) {
  posthog?.captureException(error, {
    ...(currentDistinctId ? { distinctId: currentDistinctId } : {}),
    properties: {
      environment: getPostHogEnvironment(),
    },
  });
}

export async function shutdownPostHog() {
  if (!posthog) {
    return;
  }

  await posthog.shutdown();
}
