const FIFTEEN_MINUTES_IN_SECONDS = 60 * 15;
const SHARED_DOMAIN_COOKIE_SUFFIX = ".shared";

type AuthCookieOptions = {
  httpOnly?: boolean;
  sameSite?: "lax";
  path?: string;
  secure?: boolean;
  domain?: string;
  maxAge?: number;
};

type AuthCookie = {
  name: string;
  options: AuthCookieOptions;
};

type AuthCookies = {
  sessionToken: AuthCookie;
  callbackUrl: AuthCookie;
  csrfToken: AuthCookie;
  pkceCodeVerifier: AuthCookie;
  state: AuthCookie;
  nonce: AuthCookie;
};

export function shouldUseSecureAuthCookies(
  nodeEnv: string | undefined = process.env.NODE_ENV,
): boolean {
  return nodeEnv === "production";
}

export function getSessionCookieDomain(
  domain: string | undefined = process.env.SESSION_COOKIE_DOMAIN,
): string | undefined {
  const trimmed = domain?.trim();
  if (trimmed === undefined || trimmed === "") {
    return undefined;
  }

  return trimmed;
}

function sharedCookieOptions(
  useSecureCookies: boolean,
  domain: string | undefined,
): AuthCookieOptions {
  return {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: useSecureCookies,
    ...(domain ? { domain } : {}),
  };
}

function authCookieName(
  baseName: string,
  useSecureCookies: boolean,
  domain: string | undefined,
): string {
  const prefix = useSecureCookies ? "__Secure-" : "";
  const suffix = domain ? SHARED_DOMAIN_COOKIE_SUFFIX : "";
  return `${prefix}${baseName}${suffix}`;
}

/**
 * Keep NextAuth OAuth cookies aligned with the session cookie.
 * `__Host-` cookies cannot set Domain, so CSRF drops that prefix when a
 * shared cookie domain is configured. OAuth cookie names are versioned in
 * that case so leftover host-only cookies with the old names are ignored.
 */
export function getAuthCookies(
  options: {
    nodeEnv?: string;
    sessionCookieDomain?: string;
  } = {},
): AuthCookies {
  const useSecureCookies = shouldUseSecureAuthCookies(options.nodeEnv);
  const domain = getSessionCookieDomain(options.sessionCookieDomain);
  const sharedOptions = sharedCookieOptions(useSecureCookies, domain);

  return {
    sessionToken: {
      name: `${useSecureCookies ? "__Secure-" : ""}next-auth.session-token`,
      options: sharedOptions,
    },
    callbackUrl: {
      name: authCookieName("next-auth.callback-url", useSecureCookies, domain),
      options: {
        sameSite: "lax",
        path: "/",
        secure: useSecureCookies,
        ...(domain ? { domain } : {}),
      },
    },
    csrfToken: {
      name: domain
        ? authCookieName("next-auth.csrf-token", useSecureCookies, domain)
        : `${useSecureCookies ? "__Host-" : ""}next-auth.csrf-token`,
      options: sharedOptions,
    },
    pkceCodeVerifier: {
      name: authCookieName(
        "next-auth.pkce.code_verifier",
        useSecureCookies,
        domain,
      ),
      options: {
        ...sharedOptions,
        maxAge: FIFTEEN_MINUTES_IN_SECONDS,
      },
    },
    state: {
      name: authCookieName("next-auth.state", useSecureCookies, domain),
      options: {
        ...sharedOptions,
        maxAge: FIFTEEN_MINUTES_IN_SECONDS,
      },
    },
    nonce: {
      name: authCookieName("next-auth.nonce", useSecureCookies, domain),
      options: sharedOptions,
    },
  };
}

export function getCallbackUrlCookieNames(
  options: {
    nodeEnv?: string;
    sessionCookieDomain?: string;
  } = {},
): string[] {
  const cookies = getAuthCookies(options);
  const names = [cookies.callbackUrl.name];

  for (const legacyName of [
    "__Secure-next-auth.callback-url",
    "next-auth.callback-url",
  ]) {
    if (!names.includes(legacyName)) {
      names.push(legacyName);
    }
  }

  return names;
}

export function serializeSessionCookie(
  sessionToken: string,
  options: {
    nodeEnv?: string;
    sessionCookieDomain?: string;
  } = {},
): string {
  const sessionCookie = getAuthCookies(options).sessionToken;
  const parts = [
    `${sessionCookie.name}=${sessionToken}`,
    `Path=${sessionCookie.options.path ?? "/"}`,
    "HttpOnly",
    `SameSite=${sessionCookie.options.sameSite ?? "lax"}`,
  ];

  if (sessionCookie.options.secure) {
    parts.push("Secure");
  }

  if (sessionCookie.options.domain) {
    parts.push(`Domain=${sessionCookie.options.domain}`);
  }

  return parts.join("; ");
}

export function readCallbackUrlCookie(
  cookies: Record<string, unknown> | undefined,
  options: {
    nodeEnv?: string;
    sessionCookieDomain?: string;
  } = {},
): string | undefined {
  if (!cookies) {
    return undefined;
  }

  for (const name of getCallbackUrlCookieNames(options)) {
    const value = cookies[name];
    if (typeof value === "string" && value !== "") {
      return value;
    }
  }

  return undefined;
}

const HOST_ONLY_AUTH_COOKIE_NAMES = [
  "next-auth.callback-url",
  "next-auth.csrf-token",
  "next-auth.pkce.code_verifier",
  "next-auth.state",
  "next-auth.nonce",
  "__Secure-next-auth.callback-url",
  "__Secure-next-auth.csrf-token",
  "__Secure-next-auth.pkce.code_verifier",
  "__Secure-next-auth.state",
  "__Secure-next-auth.nonce",
  "__Host-next-auth.csrf-token",
] as const;

/**
 * Expire leftover host-only OAuth cookies after SESSION_COOKIE_DOMAIN is
 * introduced. Session cookies keep their original names, so they are not
 * cleared here: E2E test-login and existing sessions still rely on them.
 */
export function getHostOnlyAuthCookieClearHeaders(
  options: {
    nodeEnv?: string;
    sessionCookieDomain?: string;
  } = {},
): string[] {
  if (!getSessionCookieDomain(options.sessionCookieDomain)) {
    return [];
  }

  const secure = shouldUseSecureAuthCookies(options.nodeEnv);

  return HOST_ONLY_AUTH_COOKIE_NAMES.map((name) => {
    const requiresSecure =
      secure || name.startsWith("__Host-") || name.startsWith("__Secure-");
    return `${name}=; Path=/; Max-Age=0; SameSite=Lax; HttpOnly${
      requiresSecure ? "; Secure" : ""
    }`;
  });
}
