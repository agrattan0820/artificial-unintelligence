import * as Sentry from "@sentry/nextjs";

import {
  capturePostHogException,
  identifyPostHogUser,
  resetPostHogUser,
} from "@ai/utils/posthog-browser";

export function captureException(
  error: unknown,
  additionalProperties?: Record<string, unknown>,
) {
  Sentry.captureException(error);
  capturePostHogException(error, additionalProperties);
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
    identifyPostHogUser(user.id);
    return;
  }

  resetPostHogUser();
}
