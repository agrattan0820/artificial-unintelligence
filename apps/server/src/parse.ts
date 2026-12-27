export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "HttpError";
    this.status = status;
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseNonEmptyString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new HttpError(400, `Invalid ${field}`);
  }

  return value;
}

export function parsePositiveInt(value: unknown, field: string): number {
  if (typeof value === "number" && Number.isInteger(value) && value > 0) {
    return value;
  }

  if (typeof value === "string" && /^[1-9]\d*$/.test(value)) {
    return Number.parseInt(value, 10);
  }

  throw new HttpError(400, `Invalid ${field}`);
}

export function parseOptionalIsoDate(
  value: unknown,
  field: string,
): string | undefined {
  if (value === undefined) {
    return undefined;
  }

  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) {
    throw new HttpError(400, `Invalid ${field}`);
  }

  return value;
}

export function parseImageInputs(
  value: unknown,
): { text: string; imageUrl: string }[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new HttpError(400, "Invalid images");
  }

  return value.map((image, index) => {
    if (!isRecord(image)) {
      throw new HttpError(400, `Invalid images[${String(index)}]`);
    }

    return {
      text: parseNonEmptyString(image.text, `images[${String(index)}].text`),
      imageUrl: parseNonEmptyString(
        image.imageUrl,
        `images[${String(index)}].imageUrl`,
      ),
    };
  });
}

export function parseConnectToRoom(value: unknown): {
  code: string;
  userId: string;
} {
  if (!isRecord(value)) {
    throw new HttpError(400, "Invalid connectToRoom payload");
  }

  return {
    code: parseNonEmptyString(value.code, "code"),
    userId: parseNonEmptyString(value.userId, "userId"),
  };
}

export function parseLeaveRoom(value: unknown): {
  userId: string;
  code: string;
} {
  if (!isRecord(value)) {
    throw new HttpError(400, "Invalid leaveRoom payload");
  }

  return {
    userId: parseNonEmptyString(value.userId, "userId"),
    code: parseNonEmptyString(value.code, "code"),
  };
}

export function parseClientEvent(value: unknown): {
  state: string;
  gameId: number;
  round: number;
  completedAt?: string;
} {
  if (!isRecord(value)) {
    throw new HttpError(400, "Invalid clientEvent payload");
  }

  const completedAt = parseOptionalIsoDate(value.completedAt, "completedAt");

  return {
    state: parseNonEmptyString(value.state, "state"),
    gameId: parsePositiveInt(value.gameId, "gameId"),
    round: parsePositiveInt(value.round, "round"),
    ...(completedAt === undefined ? {} : { completedAt }),
  };
}

export function parseGenerationSubmitted(value: unknown): {
  generationId: number;
  gameId: number;
  round: number;
} {
  if (!isRecord(value)) {
    throw new HttpError(400, "Invalid generationSubmitted payload");
  }

  return {
    generationId: parsePositiveInt(value.generationId, "generationId"),
    gameId: parsePositiveInt(value.gameId, "gameId"),
    round: parsePositiveInt(value.round, "round"),
  };
}

export function parseVoteSubmitted(value: unknown): {
  userId: string;
  generationId: number;
  gameId: number;
  questionId: number;
} {
  if (!isRecord(value)) {
    throw new HttpError(400, "Invalid voteSubmitted payload");
  }

  return {
    userId: parseNonEmptyString(value.userId, "userId"),
    generationId: parsePositiveInt(value.generationId, "generationId"),
    gameId: parsePositiveInt(value.gameId, "gameId"),
    questionId: parsePositiveInt(value.questionId, "questionId"),
  };
}
