export const DEFAULT_DISCONNECT_GRACE_MS = 12_000;

type PendingDisconnect = {
  timer: ReturnType<typeof setTimeout> | null;
  userId: string;
  roomCode: string;
  gameId?: string;
  cancelled: boolean;
  onExpire: (isCancelled: () => boolean) => void | Promise<void>;
};

const pendingDisconnects = new Map<string, PendingDisconnect>();

function pendingKey(userId: string, roomCode: string): string {
  return `${userId}:${roomCode}`;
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

export function hasPendingDisconnect(
  userId: string,
  roomCode: string,
): boolean {
  const pending = pendingDisconnects.get(pendingKey(userId, roomCode));
  return pending !== undefined && !pending.cancelled;
}

export function cancelPendingDisconnect(
  userId: string,
  roomCode: string,
): boolean {
  const key = pendingKey(userId, roomCode);
  const pending = pendingDisconnects.get(key);
  if (!pending) {
    return false;
  }

  pending.cancelled = true;
  if (pending.timer) {
    clearTimeout(pending.timer);
    pendingDisconnects.delete(key);
  }
  return true;
}

export function schedulePendingDisconnect({
  userId,
  roomCode,
  gameId,
  graceMs = getDisconnectGraceMs(),
  onExpire,
}: {
  userId: string;
  roomCode: string;
  gameId?: string;
  graceMs?: number;
  onExpire: (isCancelled: () => boolean) => void | Promise<void>;
}): void {
  cancelPendingDisconnect(userId, roomCode);

  const key = pendingKey(userId, roomCode);
  const pending: PendingDisconnect = {
    timer: null,
    userId,
    roomCode,
    cancelled: false,
    onExpire,
    ...(gameId === undefined ? {} : { gameId }),
  };

  pending.timer = setTimeout(() => {
    pending.timer = null;
    void Promise.resolve(pending.onExpire(() => pending.cancelled))
      .catch((error: unknown) => {
        console.error("Failed to finalize disconnected player", error);
      })
      .finally(() => {
        if (pendingDisconnects.get(key) === pending) {
          pendingDisconnects.delete(key);
        }
      });
  }, graceMs);

  pendingDisconnects.set(key, pending);
}

export function clearAllPendingDisconnects(): void {
  for (const pending of pendingDisconnects.values()) {
    pending.cancelled = true;
    if (pending.timer) {
      clearTimeout(pending.timer);
    }
  }
  pendingDisconnects.clear();
}
