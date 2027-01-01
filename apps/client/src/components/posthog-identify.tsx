"use client";

import { useSession } from "next-auth/react";
import { useEffect } from "react";

import {
  identifyPostHogUser,
  resetPostHogUser,
} from "@ai/utils/posthog-browser";

export default function PostHogIdentify() {
  const { data: session, status } = useSession();

  useEffect(() => {
    if (status === "authenticated" && session.user.id) {
      identifyPostHogUser(session.user.id);
      return;
    }

    if (status === "unauthenticated") {
      resetPostHogUser();
    }
  }, [session, status]);

  return null;
}
