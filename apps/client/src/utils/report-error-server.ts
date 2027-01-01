import "server-only";

import * as Sentry from "@sentry/nextjs";

import {
  capturePostHogServerException,
  getPostHogServer,
} from "@ai/utils/posthog-server";
import {
  getPostHogServerDistinctId,
  identifyPostHogServerUser,
  resetPostHogServerUser,
} from "@ai/utils/posthog-server-identity";

function sentryTags(properties?: Record<string, unknown>) {
  if (!properties) {
    return undefined;
  }

  const tags: Record<string, string> = {};
  for (const [key, value] of Object.entries(properties)) {
    if (typeof value === "string") {
      tags[key] = value;
    }
  }

  return Object.keys(tags).length > 0 ? { tags } : undefined;
}

export function captureException(
  error: unknown,
  additionalProperties?: Record<string, unknown>,
) {
  Sentry.captureException(error, sentryTags(additionalProperties));
  capturePostHogServerException(
    error,
    additionalProperties,
    getPostHogServerDistinctId(),
  );
}

export function captureMessage(message: string) {
  Sentry.captureMessage(message);
  capturePostHogServerException(
    new Error(message),
    undefined,
    getPostHogServerDistinctId(),
  );
}

export function setUser(
  user: {
    id: string;
    email?: string;
    username?: string;
  } | null,
) {
  Sentry.setUser(user);
  if (user) {
    identifyPostHogServerUser(user.id);
    getPostHogServer()?.identify({ distinctId: user.id });
    return;
  }

  resetPostHogServerUser();
}
