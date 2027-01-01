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

export function setPostHogUser(userId: string) {
  distinctIdStore.enterWith(userId);
  posthog?.identify({ distinctId: userId });
}

export function capturePostHogException(error: unknown, distinctId?: string) {
  const resolvedDistinctId =
    distinctId ??
    distinctIdStore.getStore() ??
    posthog?.getContext()?.distinctId;

  posthog?.captureException(error, {
    ...(resolvedDistinctId ? { distinctId: resolvedDistinctId } : {}),
    properties: {
      environment: getPostHogEnvironment(),
    },
  });
}
