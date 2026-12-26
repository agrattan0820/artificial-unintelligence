export class ImageGenerationRateLimitError extends Error {
  readonly retryAfterSeconds: number | undefined;

  constructor(retryAfterSeconds?: number) {
    super("Image generation is rate limited");
    this.name = "ImageGenerationRateLimitError";
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export function isImageGenerationRateLimitError(
  error: unknown,
): error is ImageGenerationRateLimitError {
  return error instanceof ImageGenerationRateLimitError;
}

export function parseRetryAfterSeconds(payload: unknown): number | undefined {
  if (typeof payload !== "object" || payload === null) {
    return undefined;
  }

  if (!("retryAfter" in payload)) {
    return undefined;
  }

  const value = payload.retryAfter;
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : undefined;
}

export function parseRetryAfterHeader(
  headerValue: string | null,
): number | undefined {
  if (!headerValue) {
    return undefined;
  }

  const parsed = Number.parseInt(headerValue, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}

export function shouldCaptureImageGenerationFailure(status: number): boolean {
  return status !== 429;
}

export function shouldTreatRoomInfoAsMissing(status: number): boolean {
  return status === 404;
}

export function getImageGenerationRateLimitMessage(
  retryAfterSeconds?: number,
): string {
  if (retryAfterSeconds !== undefined) {
    return `The image generator is busy. Please wait about ${String(retryAfterSeconds)} seconds and try again.`;
  }

  return "The image generator is busy. Please wait a few seconds and try again.";
}
