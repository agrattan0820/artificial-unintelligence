import "server-only";

import * as Sentry from "@sentry/nextjs";

import {
  capturePostHogServerException,
  identifyPostHogServerUser,
  resetPostHogServerUser,
} from "@ai/utils/posthog-server";

export function captureException(
  error: unknown,
  additionalProperties?: Record<string, unknown>,
) {
  Sentry.captureException(error);
  capturePostHogServerException(error, additionalProperties);
}

export function captureMessage(message: string) {
  Sentry.captureMessage(message);
  capturePostHogServerException(new Error(message));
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
    return;
  }

  resetPostHogServerUser();
}
