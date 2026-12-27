import { afterEach, describe, expect, jest, test } from "@jest/globals";

import {
  clearAllPendingDisconnects,
  getDisconnectGraceMs,
  hasLeftRoom,
  markRoomLeft,
  markRoomMember,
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

    markRoomMember("user-1", "room-1");
    jest.advanceTimersByTime(100);
    expect(onExpire).not.toHaveBeenCalled();
  });

  test("keeps an in-flight finalize cancellable until it finishes", async () => {
    let releaseFinalize: (() => void) | undefined;
    let sawCancelled = false;
    const onExpire = jest.fn(
      (status: { isCancelled: () => boolean }) =>
        new Promise<void>((resolve) => {
          releaseFinalize = () => {
            sawCancelled = status.isCancelled();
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
    markRoomMember("user-1", "room-1");

    releaseFinalize?.();
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(sawCancelled).toBe(true);
  });

  test("does not treat an intentional leave as a reconnect during finalize", async () => {
    let releaseFinalize: (() => void) | undefined;
    let sawCancelled = true;
    let sawLeft = false;
    const onExpire = jest.fn(
      (status: { isCancelled: () => boolean; hasLeft: () => boolean }) =>
        new Promise<void>((resolve) => {
          releaseFinalize = () => {
            sawCancelled = status.isCancelled();
            sawLeft = status.hasLeft();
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

    markRoomLeft("user-1", "room-1");
    expect(hasLeftRoom("user-1", "room-1")).toBe(true);

    releaseFinalize?.();
    await new Promise((resolve) => {
      setTimeout(resolve, 0);
    });
    expect(sawCancelled).toBe(false);
    expect(sawLeft).toBe(true);
  });

  test("does not schedule grace after an intentional leave", () => {
    jest.useFakeTimers();
    const onExpire = jest.fn(() => undefined);

    markRoomLeft("user-1", "room-1");
    schedulePendingDisconnect({
      userId: "user-1",
      roomCode: "room-1",
      graceMs: 50,
      onExpire,
    });

    jest.advanceTimersByTime(100);
    expect(onExpire).not.toHaveBeenCalled();
  });

  test("lets a later join clear an intentional leave", () => {
    jest.useFakeTimers();
    const onExpire = jest.fn(() => undefined);

    markRoomLeft("user-1", "room-1");
    markRoomMember("user-1", "room-1");
    schedulePendingDisconnect({
      userId: "user-1",
      roomCode: "room-1",
      graceMs: 50,
      onExpire,
    });

    jest.advanceTimersByTime(100);
    expect(onExpire).toHaveBeenCalledTimes(1);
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
