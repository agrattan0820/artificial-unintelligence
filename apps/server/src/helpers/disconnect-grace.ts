export const DEFAULT_DISCONNECT_GRACE_MS = 12_000;

type PendingDisconnect = {
  timer: ReturnType<typeof setTimeout>;
  userId: string;
  roomCode: string;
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

export function cancelPendingDisconnect(
  userId: string,
  roomCode: string,
): boolean {
  const key = pendingKey(userId, roomCode);
  const pending = pendingDisconnects.get(key);
  if (!pending) {
    return false;
  }

  clearTimeout(pending.timer);
  pendingDisconnects.delete(key);
  return true;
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
  onExpire: () => void | Promise<void>;
}): void {
  cancelPendingDisconnect(userId, roomCode);

  const key = pendingKey(userId, roomCode);
  const timer = setTimeout(() => {
    pendingDisconnects.delete(key);
    void Promise.resolve(onExpire()).catch((error: unknown) => {
      console.error("Failed to finalize disconnected player", error);
    });
  }, graceMs);

  pendingDisconnects.set(key, { timer, userId, roomCode });
}

export function clearAllPendingDisconnects(): void {
  for (const pending of pendingDisconnects.values()) {
    clearTimeout(pending.timer);
  }
  pendingDisconnects.clear();
}
