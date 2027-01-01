import { AsyncLocalStorage } from "node:async_hooks";
import { PostHog } from "posthog-node";

import {
  getPostHogEnvironment,
  getPostHogInitOptions,
} from "./posthog-environment";

const options = getPostHogInitOptions();
const distinctIdStore = new AsyncLocalStorage<string>();

export const posthog =
  options.enabled && options.key
    ? new PostHog(options.key, {
        host: options.host,
        enableExceptionAutocapture: true,
      })
    : null;

export function runWithPostHogUser<T>(userId: string, fn: () => T): T {
  posthog?.identify({ distinctId: userId });
  return distinctIdStore.run(userId, fn);
}

export function getPostHogDistinctId() {
  return distinctIdStore.getStore();
}

export function capturePostHogException(error: unknown, distinctId?: string) {
  const resolvedDistinctId = distinctId ?? getPostHogDistinctId();

  posthog?.captureException(error, {
    ...(resolvedDistinctId ? { distinctId: resolvedDistinctId } : {}),
    properties: {
      environment: getPostHogEnvironment(),
    },
  });
}
