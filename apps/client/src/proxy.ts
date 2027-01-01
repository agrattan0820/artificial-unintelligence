import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { withPostHogProxy } from "@posthog/next";

import { getHostOnlyAuthCookieClearHeaders } from "@ai/utils/auth-cookies";
import { getCanonicalRedirectUrl } from "@ai/utils/canonical-host";
import {
  getPostHogHost,
  getPostHogKey,
  isPostHogEnabled,
} from "@ai/utils/posthog-environment";

function withHostOnlyAuthCookieClears(response: NextResponse) {
  for (const cookie of getHostOnlyAuthCookieClearHeaders()) {
    response.headers.append("Set-Cookie", cookie);
  }

  return response;
}

function proxy(request: NextRequest) {
  const redirectUrl = getCanonicalRedirectUrl({
    requestUrl: request.url,
    requestHost: request.headers.get("host"),
  });

  if (redirectUrl) {
    return withHostOnlyAuthCookieClears(
      new NextResponse(null, {
        status: 308,
        headers: { Location: redirectUrl },
      }),
    );
  }

  return withHostOnlyAuthCookieClears(NextResponse.next());
}

const posthogKey = getPostHogKey();
export const proxyWithPostHog = withPostHogProxy(proxy, {
  ...(posthogKey ? { projectToken: posthogKey } : {}),
  host: getPostHogHost(),
  disabled: !isPostHogEnabled(),
});

export { proxyWithPostHog as proxy };

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|mp4|webm|ogg)$).*)",
  ],
};
