"use client";

import {
  Dispatch,
  SetStateAction,
  useCallback,
  useSyncExternalStore,
} from "react";

const listeners = new Set<() => void>();

function emitStickyStateChange() {
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(onStoreChange: () => void) {
  listeners.add(onStoreChange);
  window.addEventListener("storage", onStoreChange);
  return () => {
    listeners.delete(onStoreChange);
    window.removeEventListener("storage", onStoreChange);
  };
}

function parseStickyValue<T>(rawValue: string | null, defaultValue: T): T {
  if (rawValue === null) {
    return defaultValue;
  }

  const parsed: unknown = JSON.parse(rawValue);
  return parsed as T;
}

export function useStickyState<T>(
  defaultValue: T,
  key: string,
): [T, Dispatch<SetStateAction<T>>] {
  const getSnapshot = useCallback(
    () => window.localStorage.getItem(key),
    [key],
  );
  const getServerSnapshot = useCallback(() => null, []);
  const storedValue = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );
  const value = parseStickyValue(storedValue, defaultValue);

  const setValue: Dispatch<SetStateAction<T>> = useCallback(
    (action) => {
      const currentValue = parseStickyValue(
        window.localStorage.getItem(key),
        defaultValue,
      );
      const nextValue =
        typeof action === "function"
          ? (action as (previousValue: T) => T)(currentValue)
          : action;

      window.localStorage.setItem(key, JSON.stringify(nextValue));
      emitStickyStateChange();
    },
    [defaultValue, key],
  );

  return [value, setValue];
}
