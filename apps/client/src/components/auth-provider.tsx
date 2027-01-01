"use client";

import { SessionProvider } from "next-auth/react";
import React from "react";

import PostHogIdentify from "@ai/components/posthog-identify";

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
