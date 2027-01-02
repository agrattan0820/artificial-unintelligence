import { SeverityNumber, type Logger } from "@opentelemetry/api-logs";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { BatchLogRecordProcessor, LoggerProvider } from "@opentelemetry/sdk-logs";
import { OTLPLogExporter } from "@opentelemetry/exporter-logs-otlp-http";

/**
 * Dedicated PostHog logger. Only lines emitted through `postHogLog` are sent
 * to PostHog Logs; the app's existing loggers (console, Sentry) are untouched.
 */

type Attributes = Record<string, string | number | boolean>;

let loggerProvider: LoggerProvider | null = null;
let logger: Logger | null = null;
let initialized = false;

function init() {
  if (initialized) return;
  initialized = true;

  const token = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN;
  const host = process.env.NEXT_PUBLIC_POSTHOG_HOST;
  const missing = [
    !token && "NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN",
    !host && "NEXT_PUBLIC_POSTHOG_HOST",
  ].filter(Boolean);

  if (missing.length > 0) {
    if (process.env.NODE_ENV !== "production") {
      for (const name of missing) {
        console.warn(
          `${name} variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once ${name} is configured`,
        );
      }
    }
    return;
  }

  loggerProvider = new LoggerProvider({
    resource: resourceFromAttributes({ "service.name": "ai-client" }),
    processors: [
      new BatchLogRecordProcessor(
        new OTLPLogExporter({
          url: `${host!.replace(/\/$/, "")}/i/v1/logs`,
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        }),
      ),
    ],
  });
  // Take the logger from the provider we built, not the global logs API.
  logger = loggerProvider.getLogger("ai-client");
}

export function postHogLog(
  severity: "info" | "warn" | "error",
  body: string,
  attributes: Attributes = {},
) {
  try {
    init();
    logger?.emit({
      body,
      severityNumber:
        severity === "error"
          ? SeverityNumber.ERROR
          : severity === "warn"
            ? SeverityNumber.WARN
            : SeverityNumber.INFO,
      severityText: severity.toUpperCase(),
      attributes,
    });
  } catch {
    // Logging must never affect the app's own work.
  }
}

/** Flush queued lines. Call from `after()` so it never delays a response. */
export async function flushPostHogLogs() {
  try {
    await loggerProvider?.forceFlush();
  } catch {
    // Ignore delivery failures.
  }
}
