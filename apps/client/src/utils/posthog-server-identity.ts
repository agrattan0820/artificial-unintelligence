import { cache } from "react";

type PostHogIdentity = {
  distinctId?: string;
};

const getPostHogIdentity = cache((): PostHogIdentity => ({}));

export function getPostHogServerDistinctId() {
  return getPostHogIdentity().distinctId;
}

export function identifyPostHogServerUser(userId: string) {
  getPostHogIdentity().distinctId = userId;
}

export function resetPostHogServerUser() {
  delete getPostHogIdentity().distinctId;
}
