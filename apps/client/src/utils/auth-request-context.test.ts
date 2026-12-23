import { describe, expect, test } from "@jest/globals";

import { getOAuthCallbackErrorContext } from "./auth-request-context";

describe("getOAuthCallbackErrorContext", () => {
  test("records host and cookie presence without cookie values or referer URLs", () => {
    const context = getOAuthCallbackErrorContext({
      headers: {
        host: "www.example.test",
        "x-forwarded-host": "www.example.test",
        referer: "https://accounts.google.com/o/oauth2/auth",
      },
      cookies: {
        "__Secure-next-auth.state.shared": "synthetic-state",
      },
    });

    expect(context).toEqual({
      host: "www.example.test",
      forwardedHostPresent: true,
      refererPresent: true,
      hasStateCookie: true,
      hasPkceCookie: false,
      hasCallbackUrlCookie: false,
    });
    expect(JSON.stringify(context)).not.toContain("synthetic-state");
    expect(JSON.stringify(context)).not.toContain("accounts.google.com");
  });
});
