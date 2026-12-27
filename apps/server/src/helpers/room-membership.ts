import {
  findNextHost,
  getRoom,
  leaveRoom,
  updateRoomHost,
} from "../services/room.service";
import { getActiveGameForRoom } from "../services/game.service";
import redis from "../redis";

export async function releaseRoomMembership({
  userId,
  roomCode,
  gameId,
}: {
  userId: string;
  roomCode: string;
  gameId?: string;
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

    const resolvedGameId =
      gameId ??
      (await getActiveGameForRoom({ roomCode }))?.id.toString() ??
      undefined;

    if (resolvedGameId) {
      await redis.del(`GAME_${resolvedGameId}`);
    }

    return null;
  }

  await updateRoomHost({
    newHostId: newHost.id,
    roomCode,
  });

  return getRoom({ code: roomCode });
}
