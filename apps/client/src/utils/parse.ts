import type { Game, Generation, Question, Room, User, Vote } from "database";

import type {
  ExistingHostResponse,
  GameInfo,
  GetGameLeaderboardResponse,
  JoinRoomResponse,
  QuestionGenerations,
  RoomInfo,
  UserVote,
} from "@ai/utils/queries";

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseString(value: unknown, field: string): string {
  if (typeof value !== "string") {
    throw new Error(`Invalid ${field}`);
  }

  return value;
}

function parseNonEmptyString(value: unknown, field: string): string {
  const parsed = parseString(value, field);
  if (parsed.trim() === "") {
    throw new Error(`Invalid ${field}`);
  }

  return parsed;
}

function parseNullableString(value: unknown, field: string): string | null {
  if (value === null) {
    return null;
  }

  return parseString(value, field);
}

function parseOptionalNullableString(
  value: unknown,
  field: string,
): string | null | undefined {
  if (value === undefined) {
    return undefined;
  }

  return parseNullableString(value, field);
}

function parseNumber(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`Invalid ${field}`);
  }

  return value;
}

function parseBoolean(value: unknown, field: string): boolean {
  if (typeof value !== "boolean") {
    throw new Error(`Invalid ${field}`);
  }

  return value;
}

function parseDate(value: unknown, field: string): Date {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value;
  }

  if (typeof value === "string" || typeof value === "number") {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) {
      return date;
    }
  }

  throw new Error(`Invalid ${field}`);
}

function parseOptionalDate(
  value: unknown,
  field: string,
): Date | null | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (value === null) {
    return null;
  }

  return parseDate(value, field);
}

function parseArray<T>(
  value: unknown,
  field: string,
  parseItem: (item: unknown, index: number) => T,
): T[] {
  if (!Array.isArray(value)) {
    throw new Error(`Invalid ${field}`);
  }

  return value.map((item, index) => parseItem(item, index));
}

export function parseUser(value: unknown): User {
  if (!isRecord(value)) {
    throw new Error("Invalid user");
  }

  return {
    id: parseNonEmptyString(value.id, "user.id"),
    nickname: parseString(value.nickname, "user.nickname"),
    email: parseString(value.email, "user.email"),
    ...(value.name === undefined
      ? {}
      : { name: parseOptionalNullableString(value.name, "user.name") }),
    ...(value.emailVerified === undefined
      ? {}
      : {
          emailVerified: parseOptionalDate(
            value.emailVerified,
            "user.emailVerified",
          ),
        }),
    ...(value.image === undefined
      ? {}
      : { image: parseOptionalNullableString(value.image, "user.image") }),
    ...(value.createdAt === undefined
      ? {}
      : { createdAt: parseDate(value.createdAt, "user.createdAt") }),
  };
}

export function parseRoom(value: unknown): Room {
  if (!isRecord(value)) {
    throw new Error("Invalid room");
  }

  return {
    code: parseNonEmptyString(value.code, "room.code"),
    hostId: parseNullableString(value.hostId, "room.hostId"),
    createdAt: parseDate(value.createdAt, "room.createdAt"),
  };
}

export function parseGame(value: unknown): Game {
  if (!isRecord(value)) {
    throw new Error("Invalid game");
  }

  return {
    id: parseNumber(value.id, "game.id"),
    roomCode: parseNonEmptyString(value.roomCode, "game.roomCode"),
    state: parseString(value.state, "game.state"),
    round: parseNumber(value.round, "game.round"),
    createdAt: parseDate(value.createdAt, "game.createdAt"),
    completedAt:
      value.completedAt === null
        ? null
        : parseDate(value.completedAt, "game.completedAt"),
  };
}

export function parseQuestion(value: unknown): Question {
  if (!isRecord(value)) {
    throw new Error("Invalid question");
  }

  return {
    id: parseNumber(value.id, "question.id"),
    text: parseString(value.text, "question.text"),
    createdAt: parseDate(value.createdAt, "question.createdAt"),
  };
}

export function parseGeneration(value: unknown): Generation {
  if (!isRecord(value)) {
    throw new Error("Invalid generation");
  }

  return {
    id: parseNumber(value.id, "generation.id"),
    userId: parseNonEmptyString(value.userId, "generation.userId"),
    gameId: parseNumber(value.gameId, "generation.gameId"),
    questionId: parseNumber(value.questionId, "generation.questionId"),
    text: parseString(value.text, "generation.text"),
    imageUrl: parseString(value.imageUrl, "generation.imageUrl"),
    selected: parseBoolean(value.selected, "generation.selected"),
    createdAt: parseDate(value.createdAt, "generation.createdAt"),
  };
}

export function parseVote(value: unknown): Vote {
  if (!isRecord(value)) {
    throw new Error("Invalid vote");
  }

  return {
    id: parseNumber(value.id, "vote.id"),
    userId: parseNonEmptyString(value.userId, "vote.userId"),
    generationId: parseNumber(value.generationId, "vote.generationId"),
    createdAt: parseDate(value.createdAt, "vote.createdAt"),
  };
}

export function parseUserVote(value: unknown): UserVote {
  if (!isRecord(value)) {
    throw new Error("Invalid user vote");
  }

  return {
    vote: parseVote(value.vote),
    user: parseUser(value.user),
  };
}

export function parseRoomInfo(value: unknown): RoomInfo {
  if (!isRecord(value)) {
    throw new Error("Invalid room info");
  }

  return {
    hostId: parseNullableString(value.hostId, "roomInfo.hostId"),
    code: parseNonEmptyString(value.code, "roomInfo.code"),
    createdAt: parseString(value.createdAt, "roomInfo.createdAt"),
    players: parseArray(value.players, "roomInfo.players", parseUser),
  };
}

function parseGameQuestion(value: unknown): GameInfo["questions"][number] {
  if (!isRecord(value)) {
    throw new Error("Invalid game question");
  }

  return {
    id: parseNumber(value.id, "gameQuestion.id"),
    text: parseString(value.text, "gameQuestion.text"),
    createdAt: parseString(value.createdAt, "gameQuestion.createdAt"),
    gameId: parseNumber(value.gameId, "gameQuestion.gameId"),
    round: parseNumber(value.round, "gameQuestion.round"),
    player1: parseNonEmptyString(value.player1, "gameQuestion.player1"),
    player2: parseNonEmptyString(value.player2, "gameQuestion.player2"),
  };
}

function parseGameRoundGeneration(
  value: unknown,
): GameInfo["gameRoundGenerations"][number] {
  if (!isRecord(value) || !isRecord(value.question)) {
    throw new Error("Invalid game round generation");
  }

  return {
    generation: parseGeneration(value.generation),
    question: {
      id: parseNumber(value.question.id, "gameRoundGeneration.question.id"),
      text: parseString(
        value.question.text,
        "gameRoundGeneration.question.text",
      ),
      round: parseNumber(
        value.question.round,
        "gameRoundGeneration.question.round",
      ),
      gameId: parseNumber(
        value.question.gameId,
        "gameRoundGeneration.question.gameId",
      ),
      player1: parseNonEmptyString(
        value.question.player1,
        "gameRoundGeneration.question.player1",
      ),
      player2: parseNonEmptyString(
        value.question.player2,
        "gameRoundGeneration.question.player2",
      ),
      createdAt: parseDate(
        value.question.createdAt,
        "gameRoundGeneration.question.createdAt",
      ),
    },
    user: parseUser(value.user),
  };
}

export function parseGameInfo(value: unknown): GameInfo {
  if (!isRecord(value)) {
    throw new Error("Invalid game info");
  }

  return {
    hostId: parseNullableString(value.hostId, "gameInfo.hostId"),
    game: parseGame(value.game),
    players: parseArray(value.players, "gameInfo.players", parseUser),
    questions: parseArray(
      value.questions,
      "gameInfo.questions",
      parseGameQuestion,
    ),
    gameRoundGenerations: parseArray(
      value.gameRoundGenerations,
      "gameInfo.gameRoundGenerations",
      parseGameRoundGeneration,
    ),
    submittedPlayers: parseArray(
      value.submittedPlayers,
      "gameInfo.submittedPlayers",
      (player) => parseNonEmptyString(player, "gameInfo.submittedPlayers[]"),
    ),
    votedPlayers: parseArray(
      value.votedPlayers,
      "gameInfo.votedPlayers",
      parseUserVote,
    ),
  };
}

export function parseQuestionGenerations(value: unknown): QuestionGenerations {
  if (!isRecord(value)) {
    throw new Error("Invalid question generations");
  }

  return {
    question: parseQuestion(value.question),
    player1: parseUser(value.player1),
    player1Generation: parseGeneration(value.player1Generation),
    player2: parseUser(value.player2),
    player2Generation: parseGeneration(value.player2Generation),
  };
}

export function parseFaceOffs(value: unknown): QuestionGenerations[] {
  return parseArray(value, "faceOffs", parseQuestionGenerations);
}

export function parseLeaderboard(value: unknown): GetGameLeaderboardResponse {
  if (!isRecord(value)) {
    throw new Error("Invalid leaderboard");
  }

  return {
    leaderboard: parseArray(value.leaderboard, "leaderboard", (entry) => {
      if (!isRecord(entry)) {
        throw new Error("Invalid leaderboard entry");
      }

      return {
        user: parseUser(entry.user),
        points: parseNumber(entry.points, "leaderboard.points"),
        standing: parseNumber(entry.standing, "leaderboard.standing"),
      };
    }),
    allGenerations: parseArray(
      value.allGenerations,
      "allGenerations",
      (entry) => {
        if (!isRecord(entry)) {
          throw new Error("Invalid leaderboard generation");
        }

        return {
          question: parseQuestion(entry.question),
          generation: parseGeneration(entry.generation),
          user: parseUser(entry.user),
        };
      },
    ),
  };
}

export function parseExistingHostResponse(
  value: unknown,
): ExistingHostResponse {
  if (!isRecord(value)) {
    throw new Error("Invalid existing host response");
  }

  return {
    room: parseRoom(value.room),
  };
}

export function parseJoinRoomResponse(value: unknown): JoinRoomResponse {
  if (!isRecord(value)) {
    throw new Error("Invalid join room response");
  }

  return {
    user: parseUser(value.user),
  };
}

export function parseDeleteUserResponse(value: unknown): { user: User } {
  if (!isRecord(value)) {
    throw new Error("Invalid delete user response");
  }

  return {
    user: parseUser(value.user),
  };
}

export function parseGenerations(value: unknown): Generation[] {
  return parseArray(value, "generations", parseGeneration);
}

export function parseReplicateResult(value: unknown): string[] {
  if (!isRecord(value)) {
    throw new Error("Invalid replicate response");
  }

  return parseArray(value.result, "replicate.result", (item) =>
    parseNonEmptyString(item, "replicate.result[]"),
  );
}

export function parseBooleanStickyValue(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

export function parseUserVoteList(value: unknown): UserVote[] {
  return parseArray(value, "votedPlayers", parseUserVote);
}

export function parseSubmittedPlayers(value: unknown): string[] {
  return parseArray(value, "submittedPlayers", (player) =>
    parseNonEmptyString(player, "submittedPlayers[]"),
  );
}

export function parseGameId(value: unknown): number {
  return parseNumber(value, "gameId");
}

export function parseSocketMessage(value: unknown): string {
  return parseString(value, "socket message");
}

export type ServerEvent =
  { type: "NEXT"; questionId?: number } | { type: "SUBMIT" } | { type: "MORE" };

export function parseServerEvent(value: unknown): ServerEvent {
  if (!isRecord(value) || typeof value.type !== "string") {
    throw new Error("Invalid server event");
  }

  if (value.type === "NEXT") {
    if (value.questionId === undefined) {
      return { type: "NEXT" };
    }

    return {
      type: "NEXT",
      questionId: parseNumber(value.questionId, "questionId"),
    };
  }

  if (value.type === "SUBMIT" || value.type === "MORE") {
    return { type: value.type };
  }

  throw new Error("Invalid server event");
}

export function shouldApplyServerEvent({
  event,
  inFaceOff,
  currentQuestionId,
}: {
  event: ServerEvent;
  inFaceOff: boolean;
  currentQuestionId: number | undefined;
}): boolean {
  if (event.type !== "NEXT" || event.questionId === undefined) {
    return true;
  }

  return inFaceOff && currentQuestionId === event.questionId;
}

export function getCurrentFaceOffQuestionId({
  faceOffQuestionId,
  questions,
  round,
  questionIdx,
}: {
  faceOffQuestionId: number | undefined;
  questions: { id: number; round: number }[];
  round: number;
  questionIdx: number;
}): number | undefined {
  if (faceOffQuestionId !== undefined) {
    return faceOffQuestionId;
  }

  return questions
    .filter((question) => question.round === round)
    .sort((left, right) => left.id - right.id)[questionIdx]?.id;
}
