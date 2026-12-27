import type { Server, Socket } from "socket.io";

import {
  checkRoomForUserAndAdd,
  getRoom,
  updateRoomHost,
} from "../services/room.service";
import {
  getActiveGameForRoom,
  getGameInfo,
  getGamePageInfo,
} from "../services/game.service";
import {
  getJoinedRoomCodes,
  getPersistedFaceOffProgress,
  getSocketHandshakeAuth,
  handleSocketError,
} from "../utils";
import type { ClientToServerEvents, ServerToClientEvents } from "../types";
import {
  hasLeftRoom,
  markRoomMember,
  schedulePendingDisconnect,
  withRoomPresence,
  type DisconnectFinalizeStatus,
} from "../helpers/disconnect-grace";
import {
  deleteActiveGameCache,
  releaseRoomMembership,
  resolveActiveGameId,
} from "../helpers/room-membership";
import { scoreCompletedFaceOff } from "../services/vote.service";

type GameServer = Server<ClientToServerEvents, ServerToClientEvents>;
type GameSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

async function userStillConnectedToRoom({
  io,
  userId,
  roomCode,
}: {
  io: GameServer;
  userId: string;
  roomCode: string;
}): Promise<boolean> {
  const sockets = await io.in(roomCode).fetchSockets();
  return sockets.some(
    (connectedSocket) =>
      getSocketHandshakeAuth(connectedSocket).userId === userId,
  );
}

async function shouldKeepMembership({
  io,
  userId,
  roomCode,
  status,
}: {
  io: GameServer;
  userId: string;
  roomCode: string;
  status: DisconnectFinalizeStatus;
}): Promise<boolean> {
  if (status.hasLeft() || hasLeftRoom(userId, roomCode)) {
    return false;
  }

  return (
    status.isCancelled() ||
    (await userStillConnectedToRoom({ io, userId, roomCode }))
  );
}

async function restoreRoomMembership({
  io,
  userId,
  roomCode,
  wasHost,
}: {
  io: GameServer;
  userId: string;
  roomCode: string;
  wasHost: boolean;
}) {
  const restoredRoom = await checkRoomForUserAndAdd({ userId, roomCode });
  if (!restoredRoom) {
    return;
  }

  if (wasHost && restoredRoom.hostId !== userId) {
    await updateRoomHost({ newHostId: userId, roomCode });
    const roomWithHost = await getRoom({ code: roomCode });
    if (roomWithHost) {
      io.to(roomCode).emit("roomState", roomWithHost);
      return;
    }
  }

  io.to(roomCode).emit("roomState", restoredRoom);
}

async function finalizeDisconnect({
  io,
  userId,
  roomCode,
  status,
}: {
  io: GameServer;
  userId: string;
  roomCode: string;
  status: DisconnectFinalizeStatus;
}) {
  await withRoomPresence(userId, roomCode, async () => {
    if (await shouldKeepMembership({ io, userId, roomCode, status })) {
      return;
    }

    const roomBeforeRelease = await getRoom({ code: roomCode });
    if (!roomBeforeRelease) {
      return;
    }

    const wasHost = roomBeforeRelease.hostId === userId;
    const resolvedGameId = await resolveActiveGameId(roomCode);

    const roomInfo = await releaseRoomMembership({
      userId,
      roomCode,
      deleteGameCache: false,
      ...(resolvedGameId === undefined ? {} : { gameId: resolvedGameId }),
    });

    if (await shouldKeepMembership({ io, userId, roomCode, status })) {
      await restoreRoomMembership({ io, userId, roomCode, wasHost });
      return;
    }

    if (!roomInfo) {
      await deleteActiveGameCache({
        roomCode,
        ...(resolvedGameId === undefined ? {} : { gameId: resolvedGameId }),
      });
      return;
    }

    io.to(roomCode).emit("roomState", roomInfo);
  });
}

function playerBelongsToGame({
  gameInfo,
  userId,
  roomCode,
}: {
  gameInfo: {
    game: { roomCode: string };
    players: { id: string }[];
  };
  userId: string;
  roomCode: string;
}) {
  return (
    gameInfo.game.roomCode === roomCode &&
    gameInfo.players.some((player) => player.id === userId)
  );
}

async function loadReconnectGameInfo({
  userId,
  roomCode,
  gameId,
}: {
  userId: string;
  roomCode: string;
  gameId?: string;
}) {
  let handshakeInfo = null;
  if (gameId !== undefined && gameId !== "") {
    const loadedHandshakeInfo = await getGameInfo({ gameId: Number(gameId) });
    if (
      loadedHandshakeInfo &&
      playerBelongsToGame({
        gameInfo: loadedHandshakeInfo,
        userId,
        roomCode,
      })
    ) {
      handshakeInfo = loadedHandshakeInfo;
    }
  }

  const roomGame = await getActiveGameForRoom({ roomCode });
  const activeInfo = roomGame
    ? await getGameInfo({ gameId: roomGame.id })
    : null;
  const activeBelongs =
    activeInfo !== null &&
    playerBelongsToGame({ gameInfo: activeInfo, userId, roomCode });

  if (handshakeInfo) {
    if (activeBelongs && activeInfo.game.id > handshakeInfo.game.id) {
      return activeInfo;
    }
    return handshakeInfo;
  }

  return activeBelongs ? activeInfo : null;
}

async function emitGameSnapshot({
  socket,
  userId,
  roomCode,
  gameId,
}: {
  socket: GameSocket;
  userId: string;
  roomCode: string;
  gameId?: string;
}) {
  let gameInfo = await loadReconnectGameInfo({
    userId,
    roomCode,
    ...(gameId === undefined ? {} : { gameId }),
  });
  if (!gameInfo) {
    return;
  }

  const progress = getPersistedFaceOffProgress(gameInfo.game.state);
  if (progress.inFaceOff) {
    try {
      await scoreCompletedFaceOff({
        gameId: gameInfo.game.id,
        round: gameInfo.game.round,
        questionIdx: progress.questionIdx,
        playerCount: gameInfo.players.length,
        gameState: gameInfo.game.state,
      });
    } catch (error) {
      if (error instanceof Error) {
        console.error(
          `Failed to resume face-off scoring for game ${String(gameInfo.game.id)}`,
          error,
        );
      }
    }
  }

  const latestGameInfo = await getGameInfo({ gameId: gameInfo.game.id });
  if (
    !latestGameInfo ||
    !playerBelongsToGame({ gameInfo: latestGameInfo, userId, roomCode })
  ) {
    return;
  }
  gameInfo = latestGameInfo;

  const gamePageInfo = await getGamePageInfo({
    game: gameInfo.game,
    players: gameInfo.players,
  });

  if (!gameId) {
    socket.emit("startGame", gameInfo.game.id);
  } else if (String(gameInfo.game.id) !== gameId) {
    socket.emit("playAnotherGame", gameInfo.game.id);
  }
  socket.emit("gameState", gamePageInfo);
}

function scheduleRoomDisconnect({
  io,
  userId,
  roomCode,
}: {
  io: GameServer;
  userId: string;
  roomCode: string;
}) {
  if (hasLeftRoom(userId, roomCode)) {
    return;
  }

  schedulePendingDisconnect({
    userId,
    roomCode,
    onExpire: async (status) => {
      try {
        await finalizeDisconnect({
          io,
          userId,
          roomCode,
          status,
        });
      } catch (error) {
        if (error instanceof Error) {
          console.error("Socket Error: ", error);
        }
      }
    },
  });
}

export function cancelRoomDisconnect(userId: string, roomCode: string) {
  markRoomMember(userId, roomCode);
}

export async function checkIfExistingUser(io: GameServer, socket: GameSocket) {
  const { roomCode, userId, gameId } = getSocketHandshakeAuth(socket);

  if (roomCode) {
    await socket.join(roomCode);

    if (userId) {
      cancelRoomDisconnect(userId, roomCode);

      try {
        console.log(`[CHECKING IF ${userId} IS IN ROOM ${roomCode}]`);
        const updatedRoomInfo = await checkRoomForUserAndAdd({
          userId,
          roomCode,
        });
        if (updatedRoomInfo) {
          io.to(roomCode).emit("roomState", updatedRoomInfo);
        }
      } catch (error) {
        if (error instanceof Error) handleSocketError(error, socket, roomCode);
      }

      try {
        await emitGameSnapshot({
          socket,
          userId,
          roomCode,
          ...(gameId === undefined ? {} : { gameId }),
        });
      } catch (error) {
        if (error instanceof Error) handleSocketError(error, socket);
      }
    }
  }
}

export function connectionSocketHandlers(io: GameServer, socket: GameSocket) {
  socket.on("disconnecting", () => {
    const { userId, roomCode } = getSocketHandshakeAuth(socket);

    if (!userId) {
      return;
    }

    const roomCodes = new Set(getJoinedRoomCodes(socket));
    if (roomCode && !hasLeftRoom(userId, roomCode)) {
      roomCodes.add(roomCode);
    }

    for (const joinedRoomCode of roomCodes) {
      scheduleRoomDisconnect({
        io,
        userId,
        roomCode: joinedRoomCode,
      });
    }
  });
}
