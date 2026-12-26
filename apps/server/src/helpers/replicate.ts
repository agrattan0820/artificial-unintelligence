const DEFAULT_RETRY_AFTER_SECONDS = 7;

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

export function isReplicateRateLimitError(error: unknown): boolean {
  const response = getErrorResponse(error);
  if (response?.status === 429) {
    return true;
  }

  return error instanceof Error && /status 429\b/.test(error.message);
}

export function getReplicateRetryAfterSeconds(
  error: unknown,
  fallbackSeconds = DEFAULT_RETRY_AFTER_SECONDS,
): number {
  const response = getErrorResponse(error);
  const retryAfterHeader = getHeaderValue(response?.headers, "Retry-After");

  if (retryAfterHeader) {
    const retryAfterSeconds = parsePositiveNumber(retryAfterHeader);
    if (retryAfterSeconds !== undefined) {
      return Math.max(Math.ceil(retryAfterSeconds), 1);
    }

    const retryAfterDate = new Date(retryAfterHeader);
    if (!Number.isNaN(retryAfterDate.getTime())) {
      return Math.max(
        Math.ceil((retryAfterDate.getTime() - Date.now()) / 1000),
        1,
      );
    }
  }

  if (error instanceof Error) {
    const jsonMatch = /"retry_after"\s*:\s*(\d+(?:\.\d+)?)/.exec(error.message);
    if (jsonMatch?.[1]) {
      const retryAfterSeconds = parsePositiveNumber(jsonMatch[1]);
      if (retryAfterSeconds !== undefined) {
        return Math.max(Math.ceil(retryAfterSeconds), 1);
      }
    }

    const resetsMatch = /resets in ~(\d+(?:\.\d+)?)s/.exec(error.message);
    if (resetsMatch?.[1]) {
      const retryAfterSeconds = parsePositiveNumber(resetsMatch[1]);
      if (retryAfterSeconds !== undefined) {
        return Math.max(Math.ceil(retryAfterSeconds), 1);
      }
    }
  }

  return fallbackSeconds;
}
