import * as Sentry from "@sentry/node";
import type { Socket } from "socket.io";
import type { ClientToServerEvents, ServerToClientEvents } from "./types";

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

export function getSocketHandshakeAuth(socket: {
  handshake: { auth: unknown };
}) {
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

export function requireHandshakeUserId(
  socket: { handshake: { auth: unknown } },
  payloadUserId: string,
): string {
  const { userId } = getSocketHandshakeAuth(socket);
  if (userId === undefined || userId !== payloadUserId) {
    throw new Error("Unauthorized");
  }
  return userId;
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

export function parsePersistedGamePhase(state: string): {
  value: string;
  round: number;
  questionIdx: number;
} | null {
  if (state === "START_GAME") {
    return { value: state, round: 1, questionIdx: 0 };
  }

  try {
    const parsed = parseJson(state);
    if (!isRecord(parsed) || typeof parsed.value !== "string") {
      return null;
    }

    const context = parsed.context;
    if (
      !isRecord(context) ||
      typeof context.round !== "number" ||
      typeof context.questionIdx !== "number"
    ) {
      return null;
    }

    return {
      value: parsed.value,
      round: context.round,
      questionIdx: context.questionIdx,
    };
  } catch {
    return null;
  }
}

export function shouldPersistClientGameState({
  cachedState,
  clientState,
}: {
  cachedState: string | null;
  clientState: string;
}): boolean {
  if (cachedState === null) {
    return true;
  }

  if (getGameStateValue(cachedState) !== getGameStateValue(clientState)) {
    return true;
  }

  const cachedPhase = parsePersistedGamePhase(cachedState);
  const clientPhase = parsePersistedGamePhase(clientState);
  if (cachedPhase === null || clientPhase === null) {
    return false;
  }

  if (clientPhase.round > cachedPhase.round) {
    return true;
  }

  return (
    clientPhase.round === cachedPhase.round &&
    clientPhase.questionIdx > cachedPhase.questionIdx
  );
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
