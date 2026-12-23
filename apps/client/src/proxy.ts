import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { getCanonicalRedirectUrl } from "@ai/utils/canonical-host";

export function proxy(request: NextRequest) {
  const redirectUrl = getCanonicalRedirectUrl({
    requestUrl: request.url,
    requestHost: request.headers.get("host"),
  });

  if (redirectUrl) {
    return new NextResponse(null, {
      status: 308,
      headers: { Location: redirectUrl },
    });
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|mp4|webm|ogg)$).*)",
  ],
};
