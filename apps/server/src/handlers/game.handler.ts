import type { Server, Socket } from "socket.io";

import {
  createGame,
  addUsersToGame,
  updateGame,
} from "../services/game.service";
import { assignQuestionsToPlayers } from "../services/question.service";
import { getRoom } from "../services/room.service";
import type { ClientToServerEvents, ServerToClientEvents } from "../types";
import {
  getGameStateValue,
  getSocketHandshakeAuth,
  handleSocketError,
  isGameProgressBehind,
  parseCachedGameState,
} from "../utils";
import { parseClientEvent, parseNonEmptyString } from "../parse";
import redis from "../redis";

export function gameSocketHandlers(
  io: Server<ClientToServerEvents, ServerToClientEvents>,
  socket: Socket<ClientToServerEvents, ServerToClientEvents>,
) {
  socket.on("initiateGame", async (codeValue) => {
    let code: string | undefined;
    try {
      code = parseNonEmptyString(codeValue, "code");
      const newGame = await createGame({ code });

      await redis.set(
        `GAME_${String(newGame.id)}`,
        JSON.stringify({
          state: newGame.state,
          round: newGame.round,
        }),
      );

      await redis.expire(`GAME_${String(newGame.id)}`, 3600); // expire in 1 hour

      const roomInfo = await getRoom({ code });

      if (!roomInfo?.players) {
        throw new Error(
          "The room's players were not defined when initiating the game",
        );
      }

      await addUsersToGame({
        gameId: newGame.id,
        players: roomInfo.players,
      });

      await assignQuestionsToPlayers({
        gameId: newGame.id,
        players: roomInfo.players,
      });

      io.to(code).emit("startGame", newGame.id);
    } catch (error) {
      if (error instanceof Error) handleSocketError(error, socket, code);
    }
  });

  socket.on("initiatePlayAnotherGame", async (codeValue) => {
    let code: string | undefined;
    try {
      code = parseNonEmptyString(codeValue, "code");
      const newGame = await createGame({ code });

      console.log("[PLAY ANOTHER GAME]", newGame);

      await redis.set(
        `GAME_${String(newGame.id)}`,
        JSON.stringify({
          state: newGame.state,
          round: newGame.round,
        }),
      );

      await redis.expire(`GAME_${String(newGame.id)}`, 3600); // expire in 1 hour

      const roomInfo = await getRoom({ code });

      if (!roomInfo?.players) {
        throw new Error(
          "The room's players were not defined when initiating the game",
        );
      }

      await addUsersToGame({
        gameId: newGame.id,
        players: roomInfo.players,
      });

      await assignQuestionsToPlayers({
        gameId: newGame.id,
        players: roomInfo.players,
      });

      io.to(code).emit("playAnotherGame", newGame.id);
    } catch (error) {
      if (error instanceof Error) handleSocketError(error, socket, code);
    }
  });

  socket.on("clientEvent", async (payload) => {
    const { roomCode } = getSocketHandshakeAuth(socket);

    try {
      const { state, gameId, round, completedAt } = parseClientEvent(payload);
      let gameStateValue: string | null = null;

      const cacheValue = await redis.get(`GAME_${String(gameId)}`);

      if (cacheValue) {
        const parsedGameState = parseCachedGameState(cacheValue);
        gameStateValue = getGameStateValue(parsedGameState.state);

        if (
          isGameProgressBehind({
            incomingState: state,
            incomingRound: round,
            currentState: parsedGameState.state,
            currentRound: parsedGameState.round,
          })
        ) {
          return;
        }
      }

      const clientStateValue = getGameStateValue(state);

      if (gameStateValue !== clientStateValue) {
        await updateGame({
          state,
          gameId,
          round,
          ...(completedAt === undefined
            ? {}
            : { completedAt: new Date(completedAt) }),
        });

        if (completedAt && cacheValue) {
          await redis.del(`GAME_${String(gameId)}`);
        } else {
          await redis.set(
            `GAME_${String(gameId)}`,
            JSON.stringify({
              state,
              round,
            }),
          );

          await redis.expire(`GAME_${String(gameId)}`, 3600); // expire in 1 hour
        }
      }
    } catch (error) {
      if (error instanceof Error) handleSocketError(error, socket, roomCode);
    }
  });
}
