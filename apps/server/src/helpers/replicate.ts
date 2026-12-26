const DEFAULT_RETRY_AFTER_MS = 7_000;
const DEFAULT_MAX_ATTEMPTS = 3;
const DEFAULT_MAX_DELAY_MS = 15_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isHeaderGetter(
  headers: unknown,
): headers is { get: (headerName: string) => unknown } {
  return isRecord(headers) && typeof headers.get === "function";
}

function getHeaderValue(headers: unknown, name: string): string | null {
  if (!isHeaderGetter(headers)) {
    return null;
  }

  const value: unknown = headers.get(name);
  return typeof value === "string" ? value : null;
}

function getErrorResponse(error: unknown): {
  status: number;
  headers: unknown;
} | null {
  if (!isRecord(error) || !isRecord(error.response)) {
    return null;
  }

  const status = error.response.status;
  if (typeof status !== "number") {
    return null;
  }

  return {
    status,
    headers: error.response.headers,
  };
}

function parsePositiveNumber(value: string): number | undefined {
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return undefined;
  }

  return parsed;
}

export class ReplicateRateLimitError extends Error {
  readonly status = 429;
  readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number, cause?: unknown) {
    super("Image generation is rate limited. Please try again shortly.", {
      cause,
    });
    this.name = "ReplicateRateLimitError";
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export function isReplicateRateLimitError(error: unknown): boolean {
  if (error instanceof ReplicateRateLimitError) {
    return true;
  }

  const response = getErrorResponse(error);
  if (response?.status === 429) {
    return true;
  }

  return error instanceof Error && /status 429\b/.test(error.message);
}

export function getReplicateRetryAfterMs(
  error: unknown,
  fallbackMs = DEFAULT_RETRY_AFTER_MS,
): number {
  const response = getErrorResponse(error);
  const retryAfterHeader = getHeaderValue(response?.headers, "Retry-After");

  if (retryAfterHeader) {
    const retryAfterSeconds = parsePositiveNumber(retryAfterHeader);
    if (retryAfterSeconds !== undefined) {
      return Math.ceil(retryAfterSeconds * 1000);
    }

    const retryAfterDate = new Date(retryAfterHeader);
    if (!Number.isNaN(retryAfterDate.getTime())) {
      return Math.max(retryAfterDate.getTime() - Date.now(), 0);
    }
  }

  if (error instanceof Error) {
    const jsonMatch = /"retry_after"\s*:\s*(\d+(?:\.\d+)?)/.exec(error.message);
    if (jsonMatch?.[1]) {
      const retryAfterSeconds = parsePositiveNumber(jsonMatch[1]);
      if (retryAfterSeconds !== undefined) {
        return Math.ceil(retryAfterSeconds * 1000);
      }
    }

    const resetsMatch = /resets in ~(\d+(?:\.\d+)?)s/.exec(error.message);
    if (resetsMatch?.[1]) {
      const retryAfterSeconds = parsePositiveNumber(resetsMatch[1]);
      if (retryAfterSeconds !== undefined) {
        return Math.ceil(retryAfterSeconds * 1000);
      }
    }
  }

  return fallbackMs;
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export async function withReplicateRateLimitRetry<T>({
  operation,
  maxAttempts = DEFAULT_MAX_ATTEMPTS,
  maxDelayMs = DEFAULT_MAX_DELAY_MS,
  sleep = defaultSleep,
}: {
  operation: () => Promise<T>;
  maxAttempts?: number;
  maxDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
}): Promise<T> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;

      const delayMs = getReplicateRetryAfterMs(error);
      if (
        !isReplicateRateLimitError(error) ||
        attempt === maxAttempts ||
        delayMs > maxDelayMs
      ) {
        break;
      }

      await sleep(delayMs);
    }
  }

  if (isReplicateRateLimitError(lastError)) {
    throw new ReplicateRateLimitError(
      Math.max(Math.ceil(getReplicateRetryAfterMs(lastError) / 1000), 1),
      lastError,
    );
  }

  if (lastError instanceof Error) {
    throw lastError;
  }

  throw new Error("Replicate request failed");
}
