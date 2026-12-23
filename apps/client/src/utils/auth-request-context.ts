type HeaderValue = string | string[] | undefined;

type CookieMap = Record<string, string | undefined>;

type CookieStore = CookieMap & {
  get?: (name: string) => { value: string } | undefined;
};

type RequestLike = {
  headers?: Headers | Record<string, HeaderValue>;
  cookies?: CookieStore;
};

const STATE_COOKIE_NAMES = [
  "__Secure-next-auth.state.shared",
  "next-auth.state.shared",
  "__Secure-next-auth.state",
  "next-auth.state",
];
const PKCE_COOKIE_NAMES = [
  "__Secure-next-auth.pkce.code_verifier.shared",
  "next-auth.pkce.code_verifier.shared",
  "__Secure-next-auth.pkce.code_verifier",
  "next-auth.pkce.code_verifier",
];
const CALLBACK_COOKIE_NAMES = [
  "__Secure-next-auth.callback-url.shared",
  "next-auth.callback-url.shared",
  "__Secure-next-auth.callback-url",
  "next-auth.callback-url",
];

function readHeader(
  headers: RequestLike["headers"],
  name: string,
): string | undefined {
  if (!headers) {
    return undefined;
  }

  if (typeof Headers !== "undefined" && headers instanceof Headers) {
    return headers.get(name) ?? undefined;
  }

  const value = (headers as Record<string, HeaderValue>)[name];
  if (Array.isArray(value)) {
    return value[0];
  }

  return value;
}

function hasNamedCookie(
  req: RequestLike | undefined,
  names: string[],
): boolean {
  const cookies = req?.cookies;
  if (!cookies) {
    return false;
  }

  if (typeof cookies.get === "function") {
    return names.some((name) => Boolean(cookies.get?.(name)?.value));
  }

  return names.some(
    (name) => typeof cookies[name] === "string" && cookies[name] !== "",
  );
}

export type OAuthCallbackErrorContext = {
  host: string;
  forwardedHostPresent: boolean;
  refererPresent: boolean;
  hasStateCookie: boolean;
  hasPkceCookie: boolean;
  hasCallbackUrlCookie: boolean;
};

/**
 * Non-PII request context for OAuth callback failures.
 * Cookie values, IPs, and raw Referer URLs are intentionally omitted.
 */
export function getOAuthCallbackErrorContext(
  req?: RequestLike,
): OAuthCallbackErrorContext {
  const hostHeader =
    readHeader(req?.headers, "x-forwarded-host") ??
    readHeader(req?.headers, "host");
  const host = hostHeader?.split(",")[0]?.trim() || "unknown";

  return {
    host,
    forwardedHostPresent: Boolean(readHeader(req?.headers, "x-forwarded-host")),
    refererPresent: Boolean(
      readHeader(req?.headers, "referer") ??
      readHeader(req?.headers, "referrer"),
    ),
    hasStateCookie: hasNamedCookie(req, STATE_COOKIE_NAMES),
    hasPkceCookie: hasNamedCookie(req, PKCE_COOKIE_NAMES),
    hasCallbackUrlCookie: hasNamedCookie(req, CALLBACK_COOKIE_NAMES),
  };
}
