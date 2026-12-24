const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]"]);

export type CanonicalHostInput = {
  requestUrl: string;
  requestHost: string | null;
  nextAuthUrl?: string;
  vercelEnv?: string;
};

function hostnameFromHostHeader(hostHeader: string): string {
  if (hostHeader.startsWith("[")) {
    const end = hostHeader.indexOf("]");
    return end === -1 ? hostHeader : hostHeader.slice(0, end + 1);
  }

  return hostHeader.split(":")[0] ?? hostHeader;
}

/**
 * Send auth traffic to the NextAuth canonical host so OAuth state cookies
 * are set and read on the same site. Preview `*.vercel.app` URLs stay put.
 */
export function getCanonicalRedirectUrl({
  requestUrl,
  requestHost,
  nextAuthUrl = process.env.NEXTAUTH_URL,
  vercelEnv = process.env.VERCEL_ENV,
}: CanonicalHostInput): string | null {
  if (!nextAuthUrl || !requestHost) {
    return null;
  }

  let canonical: URL;
  try {
    canonical = new URL(nextAuthUrl);
  } catch {
    return null;
  }

  const hostname = hostnameFromHostHeader(requestHost).toLowerCase();
  if (LOCAL_HOSTNAMES.has(hostname) || hostname === canonical.hostname) {
    return null;
  }

  if (vercelEnv === "preview" && hostname.endsWith(".vercel.app")) {
    return null;
  }

  const incomingUrl = new URL(requestUrl);
  const redirectUrl = new URL(canonical.origin);
  redirectUrl.pathname = incomingUrl.pathname;
  redirectUrl.search = incomingUrl.search;
  redirectUrl.hash = incomingUrl.hash;
  return redirectUrl.toString();
}
