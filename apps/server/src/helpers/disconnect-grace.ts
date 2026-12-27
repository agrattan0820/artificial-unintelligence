export const DEFAULT_DISCONNECT_GRACE_MS = 12_000;

export type DisconnectFinalizeStatus = {
  isCancelled: () => boolean;
  hasLeft: () => boolean;
};

type PresencePhase = "member" | "grace" | "finalizing" | "left";

type RoomPresence = {
  phase: PresencePhase;
  timer: ReturnType<typeof setTimeout> | null;
  cancelled: boolean;
  left: boolean;
  onExpire:
    ((status: DisconnectFinalizeStatus) => void | Promise<void>) | undefined;
};

const presenceByKey = new Map<string, RoomPresence>();
const queues = new Map<string, Promise<void>>();

function pendingKey(userId: string, roomCode: string): string {
  return `${userId}:${roomCode}`;
}

function createPresence(): RoomPresence {
  return {
    phase: "member",
    timer: null,
    cancelled: false,
    left: false,
    onExpire: undefined,
  };
}

function getPresence(
  userId: string,
  roomCode: string,
): RoomPresence | undefined {
  return presenceByKey.get(pendingKey(userId, roomCode));
}

function ensurePresence(userId: string, roomCode: string): RoomPresence {
  const key = pendingKey(userId, roomCode);
  const existing = presenceByKey.get(key);
  if (existing) {
    return existing;
  }

  const created = createPresence();
  presenceByKey.set(key, created);
  return created;
}

function clearTimer(presence: RoomPresence): void {
  if (presence.timer) {
    clearTimeout(presence.timer);
    presence.timer = null;
  }
}

export function getDisconnectGraceMs(): number {
  const rawValue = process.env.DISCONNECT_GRACE_MS;
  if (rawValue === undefined || rawValue.trim() === "") {
    return DEFAULT_DISCONNECT_GRACE_MS;
  }

  const parsed = Number(rawValue);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return DEFAULT_DISCONNECT_GRACE_MS;
  }

  return parsed;
}

export function hasLeftRoom(userId: string, roomCode: string): boolean {
  return getPresence(userId, roomCode)?.left === true;
}

export function markRoomMember(userId: string, roomCode: string): void {
  const presence = ensurePresence(userId, roomCode);
  presence.left = false;
  presence.cancelled = true;
  clearTimer(presence);
  if (presence.phase !== "finalizing") {
    presence.phase = "member";
  }
}

export function markRoomLeft(userId: string, roomCode: string): void {
  const presence = ensurePresence(userId, roomCode);
  presence.left = true;
  presence.cancelled = true;
  clearTimer(presence);
  if (presence.phase !== "finalizing") {
    presence.phase = "left";
  }
}

export function schedulePendingDisconnect({
  userId,
  roomCode,
  graceMs = getDisconnectGraceMs(),
  onExpire,
}: {
  userId: string;
  roomCode: string;
  graceMs?: number;
  onExpire: (status: DisconnectFinalizeStatus) => void | Promise<void>;
}): void {
  if (hasLeftRoom(userId, roomCode)) {
    return;
  }

  const key = pendingKey(userId, roomCode);
  const presence = ensurePresence(userId, roomCode);
  clearTimer(presence);
  presence.phase = "grace";
  presence.cancelled = false;
  presence.left = false;
  presence.onExpire = onExpire;

  presence.timer = setTimeout(() => {
    presence.timer = null;
    presence.phase = "finalizing";
    const status: DisconnectFinalizeStatus = {
      isCancelled: () => presence.cancelled && !presence.left,
      hasLeft: () => presence.left,
    };

    void Promise.resolve(presence.onExpire?.(status))
      .catch((error: unknown) => {
        console.error("Failed to finalize disconnected player", error);
      })
      .finally(() => {
        if (presenceByKey.get(key) !== presence) {
          return;
        }
        if (presence.left) {
          presence.phase = "left";
          presence.onExpire = undefined;
          return;
        }
        presenceByKey.delete(key);
      });
  }, graceMs);
}

export async function withRoomPresence<T>(
  userId: string,
  roomCode: string,
  work: () => Promise<T>,
): Promise<T> {
  const key = pendingKey(userId, roomCode);
  const previous = queues.get(key) ?? Promise.resolve();
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const queued = previous.then(
    () => gate,
    () => gate,
  );
  queues.set(key, queued);

  await previous.catch(() => undefined);
  try {
    return await work();
  } finally {
    release();
    if (queues.get(key) === queued) {
      queues.delete(key);
    }
  }
}

export function clearAllPendingDisconnects(): void {
  for (const presence of presenceByKey.values()) {
    presence.cancelled = true;
    presence.left = false;
    clearTimer(presence);
  }
  presenceByKey.clear();
  queues.clear();
}
