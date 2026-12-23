import type { CookieOption, CookiesOptions } from "next-auth";

const FIFTEEN_MINUTES_IN_SECONDS = 60 * 15;

export function shouldUseSecureAuthCookies(
  nodeEnv: string | undefined = process.env.NODE_ENV,
): boolean {
  return nodeEnv === "production";
}

export function getSessionCookieDomain(
  domain: string | undefined = process.env.SESSION_COOKIE_DOMAIN,
): string | undefined {
  const trimmed = domain?.trim();
  return trimmed ? trimmed : undefined;
}

function sharedCookieOptions(
  useSecureCookies: boolean,
  domain: string | undefined,
): CookieOption["options"] {
  return {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: useSecureCookies,
    ...(domain ? { domain } : {}),
  };
}

/**
 * Keep NextAuth OAuth cookies aligned with the session cookie.
 * `__Host-` cookies cannot set Domain, so CSRF drops that prefix when a
 * shared cookie domain is configured.
 */
export function getAuthCookies(
  options: {
    nodeEnv?: string;
    sessionCookieDomain?: string;
  } = {},
): CookiesOptions {
  const useSecureCookies = shouldUseSecureAuthCookies(options.nodeEnv);
  const domain = getSessionCookieDomain(options.sessionCookieDomain);
  const cookiePrefix = useSecureCookies ? "__Secure-" : "";
  const sharedOptions = sharedCookieOptions(useSecureCookies, domain);

  return {
    sessionToken: {
      name: `${cookiePrefix}next-auth.session-token`,
      options: sharedOptions,
    },
    callbackUrl: {
      name: `${cookiePrefix}next-auth.callback-url`,
      options: {
        sameSite: "lax",
        path: "/",
        secure: useSecureCookies,
        ...(domain ? { domain } : {}),
      },
    },
    csrfToken: {
      name: domain
        ? `${cookiePrefix}next-auth.csrf-token`
        : `${useSecureCookies ? "__Host-" : ""}next-auth.csrf-token`,
      options: sharedOptions,
    },
    pkceCodeVerifier: {
      name: `${cookiePrefix}next-auth.pkce.code_verifier`,
      options: {
        ...sharedOptions,
        maxAge: FIFTEEN_MINUTES_IN_SECONDS,
      },
    },
    state: {
      name: `${cookiePrefix}next-auth.state`,
      options: {
        ...sharedOptions,
        maxAge: FIFTEEN_MINUTES_IN_SECONDS,
      },
    },
    nonce: {
      name: `${cookiePrefix}next-auth.nonce`,
      options: sharedOptions,
    },
  };
}
