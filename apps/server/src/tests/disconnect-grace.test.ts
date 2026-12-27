import { afterEach, describe, expect, jest, test } from "@jest/globals";

import {
  cancelPendingDisconnect,
  clearAllPendingDisconnects,
  getDisconnectGraceMs,
  schedulePendingDisconnect,
} from "../helpers/disconnect-grace";

describe("disconnect grace period", () => {
  afterEach(() => {
    clearAllPendingDisconnects();
    delete process.env.DISCONNECT_GRACE_MS;
    jest.useRealTimers();
  });

  test("defaults to a short reconnect window", () => {
    expect(getDisconnectGraceMs()).toBe(12_000);
  });

  test("reads a configurable grace period from the environment", () => {
    process.env.DISCONNECT_GRACE_MS = "250";
    expect(getDisconnectGraceMs()).toBe(250);
  });

  test("finalizes a disconnect after the grace period", async () => {
    const onExpire = jest.fn(() => undefined);

    schedulePendingDisconnect({
      userId: "user-1",
      roomCode: "room-1",
      graceMs: 40,
      onExpire,
    });

    await new Promise((resolve) => {
      setTimeout(resolve, 20);
    });
    expect(onExpire).not.toHaveBeenCalled();

    await new Promise((resolve) => {
      setTimeout(resolve, 40);
    });
    expect(onExpire).toHaveBeenCalledTimes(1);
    expect(cancelPendingDisconnect("user-1", "room-1")).toBe(false);
  });

  test("cancels a pending disconnect when the same user reconnects", () => {
    jest.useFakeTimers();
    const onExpire = jest.fn(() => undefined);

    schedulePendingDisconnect({
      userId: "user-1",
      roomCode: "room-1",
      graceMs: 50,
      onExpire,
    });

    expect(cancelPendingDisconnect("user-1", "room-1")).toBe(true);
    jest.advanceTimersByTime(100);
    expect(onExpire).not.toHaveBeenCalled();
    expect(cancelPendingDisconnect("user-1", "room-1")).toBe(false);
  });

  test("keeps an in-flight finalize cancellable until it finishes", async () => {
    let releaseFinalize: (() => void) | undefined;
    let sawCancelled = false;
    const onExpire = jest.fn(
      (isCancelled: () => boolean) =>
        new Promise<void>((resolve) => {
          releaseFinalize = () => {
            sawCancelled = isCancelled();
            resolve();
          };
        }),
    );

    schedulePendingDisconnect({
      userId: "user-1",
      roomCode: "room-1",
      graceMs: 20,
      onExpire,
    });

    await new Promise((resolve) => {
      setTimeout(resolve, 40);
    });
    expect(onExpire).toHaveBeenCalledTimes(1);
    expect(cancelPendingDisconnect("user-1", "room-1")).toBe(true);

    releaseFinalize?.();
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(sawCancelled).toBe(true);
    expect(cancelPendingDisconnect("user-1", "room-1")).toBe(false);
  });

  test("clears outstanding timers so shutdown does not hang", () => {
    jest.useFakeTimers();
    const onExpire = jest.fn(() => undefined);

    schedulePendingDisconnect({
      userId: "user-1",
      roomCode: "room-1",
      graceMs: 1_000,
      onExpire,
    });

    clearAllPendingDisconnects();
    jest.advanceTimersByTime(2_000);
    expect(onExpire).not.toHaveBeenCalled();
  });
});
