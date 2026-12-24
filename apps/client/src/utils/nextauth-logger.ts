import { captureException } from "@sentry/nextjs";
import type { LoggerInstance } from "next-auth";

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

function toCaptureValue(
  metadata: Parameters<LoggerInstance["error"]>[1],
): unknown {
  if (metadata instanceof Error) {
    return metadata;
  }

  if (
    metadata &&
    typeof metadata === "object" &&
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
