import {
  capturePostHogServerException,
  getPostHogServer,
} from "@ai/utils/posthog-server";
import {
  getPostHogServerDistinctId,
  identifyPostHogServerUser,
  resetPostHogServerUser,
} from "@ai/utils/posthog-server-identity";

export function captureException(
  error: unknown,
  additionalProperties?: Record<string, unknown>,
) {
  capturePostHogServerException(
    error,
    additionalProperties,
    getPostHogServerDistinctId(),
  );
}

export function captureMessage(message: string) {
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
  if (user) {
    identifyPostHogServerUser(user.id);
    getPostHogServer()?.identify({ distinctId: user.id });
    return;
  }

  resetPostHogServerUser();
}
