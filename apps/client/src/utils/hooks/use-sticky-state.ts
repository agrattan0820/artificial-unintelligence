"use client";

import {
  useCallback,
  useSyncExternalStore,
  type Dispatch,
  type SetStateAction,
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

function parseStickyValue<T>(
  rawValue: string | null,
  defaultValue: T,
  parse: (value: unknown) => T | undefined,
): T {
  if (rawValue === null) {
    return defaultValue;
  }

  try {
    const parsed: unknown = JSON.parse(rawValue);
    return parse(parsed) ?? defaultValue;
  } catch {
    return defaultValue;
  }
}

function isStateUpdater<T>(
  action: SetStateAction<T>,
): action is (previousValue: T) => T {
  return typeof action === "function";
}

export function useStickyState<T>(
  defaultValue: T,
  key: string,
  parse: (value: unknown) => T | undefined,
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
  const value = parseStickyValue(storedValue, defaultValue, parse);

  const setValue: Dispatch<SetStateAction<T>> = useCallback(
    (action) => {
      const currentValue = parseStickyValue(
        window.localStorage.getItem(key),
        defaultValue,
        parse,
      );
      const nextValue = isStateUpdater(action) ? action(currentValue) : action;

      window.localStorage.setItem(key, JSON.stringify(nextValue));
      emitStickyStateChange();
    },
    [defaultValue, key, parse],
  );

  return [value, setValue];
}
