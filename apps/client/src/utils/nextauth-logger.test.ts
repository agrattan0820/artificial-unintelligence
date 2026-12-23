import { describe, expect, jest, test } from "@jest/globals";

import {
  createNextAuthLogger,
  shouldReportNextAuthError,
} from "./nextauth-logger";

describe("NextAuth logger", () => {
  test("does not report transient CLIENT_FETCH_ERROR events", () => {
    expect(shouldReportNextAuthError("CLIENT_FETCH_ERROR")).toBe(false);

    const reportException = jest.fn();
    const logger = createNextAuthLogger(undefined, reportException);
    logger.error("CLIENT_FETCH_ERROR", {
      error: new Error("Failed to fetch"),
      url: "https://www.example.test/api/auth/session",
    });

    expect(reportException).not.toHaveBeenCalled();
  });

  test("reports server auth errors and attaches non-PII OAuth callback context", () => {
    expect(shouldReportNextAuthError("OAUTH_CALLBACK_ERROR")).toBe(true);

    const reportException = jest.fn();
    const logger = createNextAuthLogger(
      {
        headers: {
          host: "www.example.test",
          referer: "https://accounts.google.com/",
        },
        cookies: {},
      },
      reportException,
    );

    const error = new Error("State cookie was missing.");
    logger.error("OAUTH_CALLBACK_ERROR", {
      error,
      providerId: "google",
    });

    expect(reportException).toHaveBeenCalledTimes(1);
    expect(reportException).toHaveBeenCalledWith(error, {
      tags: { code: "OAUTH_CALLBACK_ERROR" },
      extra: {
        oauthCallback: {
          host: "www.example.test",
          forwardedHostPresent: false,
          refererPresent: true,
          hasStateCookie: false,
          hasPkceCookie: false,
          hasCallbackUrlCookie: false,
        },
      },
    });
  });
});
