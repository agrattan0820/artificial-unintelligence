import { createOnRequestError } from "@posthog/next";

import {
  getPostHogEnvironment,
  getPostHogHost,
  getPostHogKey,
  isPostHogEnabled,
} from "@ai/utils/posthog-environment";
import { getPostHogServer } from "@ai/utils/posthog-server";

const posthogKey = getPostHogKey();
const posthogOnRequestError = createOnRequestError({
  ...(posthogKey ? { projectToken: posthogKey } : {}),
  host: getPostHogHost(),
  disabled: !isPostHogEnabled(),
  beforeCapture: () => ({
    environment: getPostHogEnvironment(),
  }),
});

export function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    getPostHogServer();
  }
}

export async function onRequestError(
  ...args: Parameters<typeof posthogOnRequestError>
) {
  await posthogOnRequestError(...args);
}
