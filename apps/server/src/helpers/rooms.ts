import type { User } from "database";

export function findNextHost({
  prevHostId,
  players,
}: {
  prevHostId: string | null;
  players: User[];
}) {
  const nextHost = players.find((player) => player.id !== prevHostId);

  return nextHost;
}
