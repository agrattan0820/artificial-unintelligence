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

  const userId =
    typeof auth.userId === "string" && auth.userId !== ""
      ? auth.userId
      : undefined;
  const roomCode =
    typeof auth.roomCode === "string" && auth.roomCode !== ""
      ? auth.roomCode
      : undefined;
  const gameId =
    typeof auth.gameId === "string" && auth.gameId !== ""
      ? auth.gameId
      : undefined;

  return {
    ...(userId === undefined ? {} : { userId }),
    ...(roomCode === undefined ? {} : { roomCode }),
    ...(gameId === undefined ? {} : { gameId }),
  };
}

export function getJoinedRoomCodes(socket: {
  id: string;
  rooms: Iterable<string>;
}): string[] {
  return [...socket.rooms].filter(
    (roomCode) => roomCode !== socket.id && roomCode !== "",
  );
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

export function getPersistedFaceOffProgress(state: string): {
  inFaceOff: boolean;
  questionIdx: number;
} {
  if (state === "START_GAME") {
    return { inFaceOff: false, questionIdx: 0 };
  }

  try {
    const parsed = parseJson(state);
    if (!isRecord(parsed) || typeof parsed.value !== "string") {
      return { inFaceOff: false, questionIdx: 0 };
    }

    const questionIdx =
      isRecord(parsed.context) && typeof parsed.context.questionIdx === "number"
        ? parsed.context.questionIdx
        : 0;

    return {
      inFaceOff: parsed.value === "faceOff",
      questionIdx,
    };
  } catch {
    return { inFaceOff: false, questionIdx: 0 };
  }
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

function gamePhaseScore(value: string, questionIdx: number): number {
  switch (value) {
    case "START_GAME":
      return 0;
    case "connectingToMainframe":
      return 1;
    case "connectionEstablished":
      return 2;
    case "nextRound":
      return 3;
    case "prompt":
      return 4;
    case "promptSubmitted":
      return 5;
    case "promptDone":
      return 6;
    case "faceOff":
      return 10 + questionIdx * 2;
    case "faceOffResults":
      return 11 + questionIdx * 2;
    case "winnerLeadUp":
      return 200;
    case "winner":
      return 201;
    case "leaderboard":
      return 202;
    default:
      return 0;
  }
}

function readGameProgress(
  state: string,
  round: number,
): {
  round: number;
  phaseScore: number;
} {
  if (state === "START_GAME") {
    return { round, phaseScore: 0 };
  }

  const parsed = parseJson(state);
  if (!isRecord(parsed) || typeof parsed.value !== "string") {
    throw new Error("Invalid game state payload");
  }

  const context = isRecord(parsed.context) ? parsed.context : {};
  const questionIdx =
    typeof context.questionIdx === "number" ? context.questionIdx : 0;

  return {
    round,
    phaseScore: gamePhaseScore(parsed.value, questionIdx),
  };
}

export function isGameProgressBehind({
  incomingState,
  incomingRound,
  currentState,
  currentRound,
}: {
  incomingState: string;
  incomingRound: number;
  currentState: string;
  currentRound: number;
}): boolean {
  const incoming = readGameProgress(incomingState, incomingRound);
  const current = readGameProgress(currentState, currentRound);

  if (incoming.round !== current.round) {
    return incoming.round < current.round;
  }
  return incoming.phaseScore < current.phaseScore;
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
