import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";

const distinctIdStore = new AsyncLocalStorage<string | undefined>();

export function getPostHogServerDistinctId() {
  return distinctIdStore.getStore();
}

export function identifyPostHogServerUser(userId: string) {
  distinctIdStore.enterWith(userId);
}

export function resetPostHogServerUser() {
  distinctIdStore.enterWith(undefined);
}
