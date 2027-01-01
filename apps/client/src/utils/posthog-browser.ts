import posthog from "posthog-js";

import {
  getPostHogInitOptions,
  isPostHogEnabled,
} from "@ai/utils/posthog-environment";

export function initPostHogBrowser() {
  const options = getPostHogInitOptions();
  if (!options.enabled || !options.key) {
    return;
  }

  posthog.init(options.key, {
    api_host: options.host,
    defaults: "2026-08-30",
    capture_exceptions: true,
    autocapture: false,
    capture_pageview: false,
    capture_pageleave: false,
    disable_session_recording: true,
    person_profiles: "identified_only",
    loaded(client) {
      client.register({ environment: options.environment });
    },
  });
}

export function capturePostHogException(
  error: unknown,
  additionalProperties?: Record<string, unknown>,
) {
  if (!isPostHogEnabled()) {
    return;
  }

  posthog.captureException(error, additionalProperties);
}

export function identifyPostHogUser(userId: string) {
  if (!isPostHogEnabled()) {
    return;
  }

  posthog.identify(userId);
}

export function resetPostHogUser() {
  if (!isPostHogEnabled()) {
    return;
  }

  posthog.reset();
  posthog.register({ environment: getPostHogInitOptions().environment });
}
