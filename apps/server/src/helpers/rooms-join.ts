export function pickJoinedRoomMembership<T>(
  inserted: readonly T[],
  existing: readonly T[],
): T {
  const membership = inserted[0] ?? existing[0];
  if (membership === undefined) {
    throw new Error("Failed to join room");
  }

  return membership;
}
