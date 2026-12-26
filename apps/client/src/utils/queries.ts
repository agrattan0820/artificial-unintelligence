import { URL } from "@ai/utils/socket";
import * as Sentry from "@sentry/nextjs";
import { Game, Generation, Question, Room, User, Vote } from "database";
import {
  ImageGenerationRateLimitError,
  parseRetryAfterHeader,
  parseRetryAfterSeconds,
  shouldCaptureImageGenerationFailure,
  shouldTreatRoomInfoAsMissing,
} from "@ai/utils/generation-errors";

async function parseResponseJson<T>(response: Response): Promise<T> {
  const data: unknown = await response.json();
  return data as T;
}

export type RoomInfo = {
  hostId: string | null;
  code: string;
  createdAt: string;
  players: User[];
};

type GameQuestion = {
  id: number;
  text: string;
  createdAt: string;
  gameId: number;
  round: number;
  player1: string;
  player2: string;
  votedOn: boolean;
};

export type UserVote = { vote: Vote; user: User };

type GameRoundGeneration = {
  generation: Generation;
  question: {
    id: number;
    text: string;
    round: number;
    gameId: number;
    player1: string;
    player2: string;
    createdAt: Date;
  };
  user: User;
};

export type GameInfo = {
  hostId: string | null;
  game: Game;
  players: User[];
  questions: GameQuestion[];
  gameRoundGenerations: GameRoundGeneration[];
  submittedPlayers: string[];
  votedPlayers: UserVote[];
};

export type QuestionGenerations = {
  question: Question;
  player1: User;
  player1Generation: Generation;
  player2: User;
  player2Generation: Generation;
};

// ! ----------> USERS <----------

export type ExistingHostResponse = {
  room: Room;
};

export async function existingHost({
  userId,
  nickname,
  sessionToken,
}: {
  userId: string;
  nickname: string;
  sessionToken: string;
}) {
  const response = await fetch(`${URL}/user/existing-host`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${sessionToken}`,
      "Content-Type": "application/json",
    },
    credentials: "include",
    body: JSON.stringify({
      nickname,
      userId,
    }),
  });

  if (!response.ok) {
    throw new Error("Failed to create room for existing host");
  }

  const data = await parseResponseJson<ExistingHostResponse>(response);

  return data;
}

export type DeleteUserResponse = {
  user: User;
};

export async function deleteUser(userId: string) {
  const response = await fetch(`${URL}/user/${userId}`, {
    method: "DELETE",
    headers: {
      "Content-Type": "application/json",
    },
    credentials: "include",
  });

  if (!response.ok) {
    throw new Error("Failed to delete user");
  }

  const data = await parseResponseJson<DeleteUserResponse>(response);

  return data;
}

// ! ----------> ROOMS <----------

export type JoinRoomResponse = {
  user: User;
};

export async function joinRoom({
  userId,
  nickname,
  code,
  sessionToken,
}: {
  userId: string;
  nickname: string;
  code: string;
  sessionToken: string;
}) {
  const response = await fetch(`${URL}/room/join`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${sessionToken}`,
      "Content-Type": "application/json",
    },
    credentials: "include",
    body: JSON.stringify({
      userId,
      nickname,
      code,
    }),
  });

  if (!response.ok) {
    if (response.status === 400) {
      throw new Error("Room is full");
    }
    throw new Error("Failed to join room");
  }

  const data = await parseResponseJson<JoinRoomResponse>(response);

  return data;
}

export type GetRoomInfoResponse = RoomInfo;

export async function getRoomInfo(code: string) {
  const response = await fetch(`${URL}/room/${code}`, {
    cache: "no-store",
    credentials: "include",
  });

  if (shouldTreatRoomInfoAsMissing(response.status)) {
    return null;
  }

  if (!response.ok) {
    throw new Error("Failed to obtain room info");
  }

  const data = await parseResponseJson<GetRoomInfoResponse>(response);

  return data;
}

// ! ----------> GAMES <----------

export type GetGameInfoResponse = GameInfo;

export async function getGameInfo(gameId: number, sessionToken: string) {
  const response = await fetch(`${URL}/game/${String(gameId)}`, {
    headers: {
      Authorization: `Bearer ${sessionToken}`,
    },
    cache: "no-store",
    credentials: "include",
  });

  if (!response.ok) {
    throw new Error("Failed to obtain game info");
  }

  const data = await parseResponseJson<GetGameInfoResponse>(response);

  return data;
}

export type GetGameLeaderboardResponse = {
  leaderboard: { user: User; points: number; standing: number }[];
  allGenerations: { question: Question; generation: Generation; user: User }[];
};

export async function getLeaderboardById({ gameId }: { gameId: number }) {
  const response = await fetch(`${URL}/game/${String(gameId)}/leaderboard`, {
    cache: "no-store",
    credentials: "include",
  });

  if (!response.ok) {
    throw new Error("Failed to obtain leaderboard");
  }

  const data = await parseResponseJson<GetGameLeaderboardResponse>(response);

  return data;
}

// ! ----------> GENERATIONS <----------

export type CreateGenerationsResponse = Generation[];

export async function createGenerations({
  userId,
  gameId,
  questionId,
  images,
}: {
  userId: string;
  gameId: number;
  questionId: number;
  images: { text: string; imageUrl: string }[];
}) {
  const response = await fetch(`${URL}/generations`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    credentials: "include",
    body: JSON.stringify({ userId, gameId, questionId, images }),
  });

  if (!response.ok) {
    throw new Error("Failed to create generations");
  }

  const data = await parseResponseJson<CreateGenerationsResponse>(response);

  return data;
}

export type GetFaceOffsResponse = QuestionGenerations[];

export async function getFaceOffs({
  gameId,
  round,
}: {
  gameId: number;
  round: number;
}) {
  const response = await fetch(
    `${URL}/generations/gameId/${String(gameId)}/round/${String(round)}`,
    { cache: "no-store", credentials: "include" },
  );

  if (!response.ok) {
    throw new Error("Failed to obtain face-offs");
  }

  const data = await parseResponseJson<GetFaceOffsResponse>(response);

  return data;
}

export const generateSDXLImages = async (prompt: string) => {
  const response = await fetch(`${URL}/replicate`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    credentials: "include",
    body: JSON.stringify({ prompt }),
  });

  if (response.status === 429) {
    let retryAfterSeconds = parseRetryAfterHeader(
      response.headers.get("Retry-After"),
    );

    try {
      const payload: unknown = await response.json();
      retryAfterSeconds = parseRetryAfterSeconds(payload) ?? retryAfterSeconds;
    } catch {
      // Rate-limit responses may omit a JSON body.
    }

    throw new ImageGenerationRateLimitError(retryAfterSeconds);
  }

  if (!response.ok) {
    const error = new Error(
      `Request failed with status ${String(response.status)}`,
    );
    if (shouldCaptureImageGenerationFailure(response.status)) {
      Sentry.captureException(error);
    }
    throw error;
  }

  const data = await parseResponseJson<{ result: string[] }>(response);

  return data.result;
};
