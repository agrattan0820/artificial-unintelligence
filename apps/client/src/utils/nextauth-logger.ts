import { captureException } from "@sentry/nextjs";
import type { LoggerInstance } from "next-auth";

import {
  getOAuthCallbackErrorContext,
  type OAuthCallbackErrorContext,
} from "./auth-request-context";

type AuthLoggerRequest = Parameters<typeof getOAuthCallbackErrorContext>[0];

type CaptureException = (
  exception: unknown,
  captureContext?: {
    tags?: Record<string, string>;
    extra?: Record<string, unknown>;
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
  req?: AuthLoggerRequest,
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

      const extra: Record<string, unknown> = {};

      if (code === "OAUTH_CALLBACK_ERROR") {
        const context: OAuthCallbackErrorContext =
          getOAuthCallbackErrorContext(req);
        extra.oauthCallback = context;
      }

      reportException(toCaptureValue(metadata), {
        tags: { code },
        extra,
      });
    },
  };
}
