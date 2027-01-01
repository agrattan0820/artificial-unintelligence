import {
  capturePostHogException,
  identifyPostHogUser,
  resetPostHogUser,
} from "@ai/utils/posthog-browser";

export function captureException(
  error: unknown,
  additionalProperties?: Record<string, unknown>,
) {
  capturePostHogException(error, additionalProperties);
}

export function setUser(
  user: {
    id: string;
    email?: string;
    username?: string;
  } | null,
) {
  if (user) {
    identifyPostHogUser(user.id);
    return;
  }

  resetPostHogUser();
}
