import { describe, expect, test } from "@jest/globals";

import { getAuthCookies } from "./auth-cookies";

describe("getAuthCookies", () => {
  test("shares the session cookie domain and SameSite=Lax across OAuth cookies", () => {
    const cookies = getAuthCookies({
      nodeEnv: "production",
      sessionCookieDomain: ".example.test",
    });

    for (const cookie of [
      cookies.sessionToken,
      cookies.callbackUrl,
      cookies.csrfToken,
      cookies.pkceCodeVerifier,
      cookies.state,
      cookies.nonce,
    ]) {
      expect(cookie.options.sameSite).toBe("lax");
      expect(cookie.options.domain).toBe(".example.test");
      expect(cookie.options.secure).toBe(true);
      expect(cookie.options.path).toBe("/");
    }

    expect(cookies.sessionToken.name).toBe("__Secure-next-auth.session-token");
    expect(cookies.state.name).toBe("__Secure-next-auth.state");
    expect(cookies.pkceCodeVerifier.name).toBe(
      "__Secure-next-auth.pkce.code_verifier",
    );
    expect(cookies.callbackUrl.name).toBe("__Secure-next-auth.callback-url");
    expect(cookies.csrfToken.name).toBe("__Secure-next-auth.csrf-token");
  });

  test("keeps host-only cookies and the CSRF __Host- prefix when no domain is set", () => {
    const cookies = getAuthCookies({
      nodeEnv: "production",
      sessionCookieDomain: "  ",
    });

    expect(cookies.state.options.domain).toBeUndefined();
    expect(cookies.sessionToken.options.domain).toBeUndefined();
    expect(cookies.csrfToken.name).toBe("__Host-next-auth.csrf-token");
    expect(cookies.state.options.sameSite).toBe("lax");
  });

  test("uses non-secure cookie names outside production", () => {
    const cookies = getAuthCookies({
      nodeEnv: "development",
      sessionCookieDomain: undefined,
    });

    expect(cookies.state.name).toBe("next-auth.state");
    expect(cookies.csrfToken.name).toBe("next-auth.csrf-token");
    expect(cookies.sessionToken.options.secure).toBe(false);
  });
});
