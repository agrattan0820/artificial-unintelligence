import { describe, expect, test } from "@jest/globals";

import {
  getAuthCookies,
  getHostOnlyAuthCookieClearHeaders,
  readCallbackUrlCookie,
  serializeSessionCookie,
} from "./auth-cookies";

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
    expect(cookies.state.name).toBe("__Secure-next-auth.state.shared");
    expect(cookies.pkceCodeVerifier.name).toBe(
      "__Secure-next-auth.pkce.code_verifier.shared",
    );
    expect(cookies.callbackUrl.name).toBe(
      "__Secure-next-auth.callback-url.shared",
    );
    expect(cookies.csrfToken.name).toBe("__Secure-next-auth.csrf-token.shared");
  });

  test("keeps host-only cookies and the CSRF __Host- prefix when no domain is set", () => {
    const cookies = getAuthCookies({
      nodeEnv: "production",
      sessionCookieDomain: "  ",
    });

    expect(cookies.state.options.domain).toBeUndefined();
    expect(cookies.sessionToken.options.domain).toBeUndefined();
    expect(cookies.state.name).toBe("__Secure-next-auth.state");
    expect(cookies.callbackUrl.name).toBe("__Secure-next-auth.callback-url");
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

describe("getHostOnlyAuthCookieClearHeaders", () => {
  test("expires leftover host-only OAuth cookies when a shared domain is configured", () => {
    const headers = getHostOnlyAuthCookieClearHeaders({
      nodeEnv: "production",
      sessionCookieDomain: ".example.test",
    });

    expect(headers.length).toBeGreaterThan(0);
    expect(headers).toEqual(
      expect.arrayContaining([
        "__Secure-next-auth.state=; Path=/; Max-Age=0; SameSite=Lax; HttpOnly; Secure",
        "__Secure-next-auth.callback-url=; Path=/; Max-Age=0; SameSite=Lax; HttpOnly; Secure",
        "__Host-next-auth.csrf-token=; Path=/; Max-Age=0; SameSite=Lax; HttpOnly; Secure",
      ]),
    );
    expect(headers.every((header) => !header.includes("Domain="))).toBe(true);
    expect(
      headers.some((header) => header.startsWith("next-auth.session-token=")),
    ).toBe(false);
    expect(
      headers.some((header) =>
        header.startsWith("__Secure-next-auth.session-token="),
      ),
    ).toBe(false);
  });

  test("does not emit clear headers when cookies stay host-only", () => {
    expect(
      getHostOnlyAuthCookieClearHeaders({
        nodeEnv: "production",
        sessionCookieDomain: "",
      }),
    ).toEqual([]);
  });
});

describe("serializeSessionCookie", () => {
  test("keeps the E2E session cookie host-only when no shared domain is configured", () => {
    expect(
      serializeSessionCookie("e2e-session-token", {
        nodeEnv: "development",
        sessionCookieDomain: "",
      }),
    ).toBe(
      "next-auth.session-token=e2e-session-token; Path=/; HttpOnly; SameSite=lax",
    );
  });

  test("applies the shared session cookie domain when configured", () => {
    expect(
      serializeSessionCookie("e2e-session-token", {
        nodeEnv: "production",
        sessionCookieDomain: ".example.test",
      }),
    ).toBe(
      "__Secure-next-auth.session-token=e2e-session-token; Path=/; HttpOnly; SameSite=lax; Secure; Domain=.example.test",
    );
  });
});

describe("readCallbackUrlCookie", () => {
  test("prefers the versioned shared-domain cookie over a leftover host-only value", () => {
    expect(
      readCallbackUrlCookie(
        {
          "__Secure-next-auth.callback-url":
            "https://www.example.test/?nickname=stale",
          "__Secure-next-auth.callback-url.shared":
            "https://www.example.test/?nickname=fresh",
        },
        {
          nodeEnv: "production",
          sessionCookieDomain: ".example.test",
        },
      ),
    ).toBe("https://www.example.test/?nickname=fresh");
  });
});
