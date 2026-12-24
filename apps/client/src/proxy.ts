import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { getHostOnlyAuthCookieClearHeaders } from "@ai/utils/auth-cookies";
import { getCanonicalRedirectUrl } from "@ai/utils/canonical-host";

function withHostOnlyAuthCookieClears(response: NextResponse) {
  for (const cookie of getHostOnlyAuthCookieClearHeaders()) {
    response.headers.append("Set-Cookie", cookie);
  }

  return response;
}

export function proxy(request: NextRequest) {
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

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|mp4|webm|ogg)$).*)",
  ],
};
