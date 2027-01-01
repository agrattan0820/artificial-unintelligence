import type { LoggerInstance } from "next-auth";

import { captureException as captureServerException } from "@ai/utils/report-error-server";

function captureException(
  exception: unknown,
  captureContext?: {
    tags?: Record<string, string>;
  },
) {
  captureServerException(exception, captureContext?.tags);
}

type CaptureException = (
  exception: unknown,
  captureContext?: {
    tags?: Record<string, string>;
  },
) => unknown;

export const TRANSIENT_NEXTAUTH_ERROR_CODES = new Set(["CLIENT_FETCH_ERROR"]);

export function shouldReportNextAuthError(code: string): boolean {
  return !TRANSIENT_NEXTAUTH_ERROR_CODES.has(code);
}

function toCaptureValue(metadata: unknown): unknown {
  if (metadata instanceof Error) {
    return metadata;
  }

  if (
    typeof metadata === "object" &&
    metadata !== null &&
    "error" in metadata &&
    metadata.error instanceof Error
  ) {
    return metadata.error;
  }

  return metadata;
}

export function createNextAuthLogger(
  reportException: CaptureException = captureException,
): Pick<LoggerInstance, "error"> {
  return {
    error(code, metadata) {
      if (!shouldReportNextAuthError(code)) {
        console.warn("Ignoring transient NextAuth client fetch error", {
          code,
        });
        return;
      }

      reportException(toCaptureValue(metadata), {
        tags: { code },
      });
    },
  };
}
