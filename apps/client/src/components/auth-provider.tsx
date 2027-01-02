"use client";

import { SessionProvider, useSession } from "next-auth/react";
import posthog from "posthog-js";
import React, { useEffect } from "react";

// Ties PostHog to the signed-in user. The session user id is the app's own
// stable database id; email/name/nickname go on the person, not on events.
function PostHogIdentify() {
  const { data: session } = useSession();
  const user = session?.user;
  const userId = user?.id;
  const email = user?.email;
  const name = user?.name;
  const nickname = user?.nickname;

  useEffect(() => {
    if (!userId) {
      return;
    }
    if (posthog.get_distinct_id() !== userId) {
      posthog.identify(userId, {
        ...(email ? { email } : {}),
        ...(name ? { name } : {}),
        ...(nickname ? { nickname } : {}),
      });
    }
  }, [userId, email, name, nickname]);

  return null;
}

export default function AuthProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <SessionProvider>
      <PostHogIdentify />
      {children}
    </SessionProvider>
  );
}
