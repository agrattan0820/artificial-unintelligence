import {
  findNextHost,
  getRoom,
  leaveRoom,
  updateRoomHost,
} from "../services/room.service";
import { getActiveGameForRoom } from "../services/game.service";
import redis from "../redis";

export async function resolveActiveGameId(
  roomCode: string,
): Promise<string | undefined> {
  return (await getActiveGameForRoom({ roomCode }))?.id.toString();
}

export async function deleteActiveGameCache({
  roomCode,
  gameId,
}: {
  roomCode: string;
  gameId?: string;
}): Promise<void> {
  const resolvedGameId = gameId ?? (await resolveActiveGameId(roomCode));
  if (resolvedGameId) {
    await redis.del(`GAME_${resolvedGameId}`);
  }
}

export async function releaseRoomMembership({
  userId,
  roomCode,
  gameId,
  deleteGameCache = true,
}: {
  userId: string;
  roomCode: string;
  gameId?: string;
  deleteGameCache?: boolean;
}) {
  await leaveRoom({ userId, code: roomCode });
  const roomInfo = await getRoom({ code: roomCode });

  if (!roomInfo) {
    return null;
  }

  if (roomInfo.hostId !== userId) {
    return roomInfo;
  }

  const newHost = findNextHost({
    prevHostId: roomInfo.hostId,
    players: roomInfo.players,
  });

  if (!newHost) {
    console.log(`[NO OTHER PLAYERS REMAIN IN ${roomCode}]`);

    if (deleteGameCache) {
      await deleteActiveGameCache({
        roomCode,
        ...(gameId === undefined ? {} : { gameId }),
      });
    }

    return null;
  }

  await updateRoomHost({
    newHostId: newHost.id,
    roomCode,
  });

  return getRoom({ code: roomCode });
}
