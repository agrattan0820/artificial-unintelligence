import * as Sentry from "@sentry/node";
import type { Socket } from "socket.io";
import type { ClientToServerEvents, ServerToClientEvents } from "./types";

export function getRandomInt(min: number, max: number) {
  min = Math.ceil(min);
  max = Math.floor(max);
  return Math.floor(Math.random() * (max - min) + min); // The maximum is exclusive and the minimum is inclusive
}

export function shuffleArray<T>(arr: T[]) {
  for (let i = 0; i < arr.length - 2; i++) {
    const randNum = getRandomInt(i, arr.length);
    const current = arr[i];
    const swap = arr[randNum];
    if (current === undefined || swap === undefined) {
      throw new Error("Shuffle index out of bounds");
    }
    arr[i] = swap;
    arr[randNum] = current;
  }

  return arr;
}

export function requireFirst<T>(rows: readonly T[], message: string): T {
  const row = rows[0];
  if (row === undefined) {
    throw new Error(message);
  }
  return row;
}

export function handleSocketError(
  error: Error,
  socket: Socket<ClientToServerEvents, ServerToClientEvents>,
  code?: string,
) {
  console.error("Socket Error: ", error);
  socket.emit("error", error.message);
  Sentry.captureException(error);
  if (code) socket.to(code).emit("error", error.message);
}

export function parseCookie(cookieHeader: string) {
  return cookieHeader
    .split(";")
    .map((v) => v.split("="))
    .reduce<Record<string, string>>((acc, v) => {
      const key = v[0];
      const value = v[1];
      if (key === undefined || value === undefined) {
        return acc;
      }
      acc[decodeURIComponent(key.trim())] = decodeURIComponent(value.trim());
      return acc;
    }, {});
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function getSocketHandshakeAuth(
  socket: Socket<ClientToServerEvents, ServerToClientEvents>,
) {
  const auth: unknown = socket.handshake.auth;
  if (!isRecord(auth)) {
    return {};
  }

  return {
    userId: typeof auth.userId === "string" ? auth.userId : undefined,
    roomCode: typeof auth.roomCode === "string" ? auth.roomCode : undefined,
    gameId: typeof auth.gameId === "string" ? auth.gameId : undefined,
  };
}

export function getCookieValue(
  cookies: unknown,
  name: string,
): string | undefined {
  if (!isRecord(cookies)) {
    return undefined;
  }

  const value = cookies[name];
  return typeof value === "string" ? value : undefined;
}

function parseJson(value: string): unknown {
  return JSON.parse(value) as unknown;
}

export function getGameStateValue(state: string): string {
  if (state === "START_GAME") {
    return state;
  }

  const parsed = parseJson(state);
  if (!isRecord(parsed) || typeof parsed.value !== "string") {
    throw new Error("Invalid game state payload");
  }

  return parsed.value;
}

export function parseCachedGameState(cacheValue: string): {
  state: string;
  round: number;
} {
  const parsed = parseJson(cacheValue);
  if (
    !isRecord(parsed) ||
    typeof parsed.state !== "string" ||
    typeof parsed.round !== "number"
  ) {
    throw new Error("Invalid cached game state");
  }

  return {
    state: parsed.state,
    round: parsed.round,
  };
}
