"use client"; // Error components must be Client Components

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";
import posthog from "posthog-js";
import { useParams } from "next/navigation";

import ErrorScreen from "@ai/components/error-screen";

export default function Error(props: { error: Error; reset: () => void }) {
  const { error } = props;
  const params = useParams();

  useEffect(() => {
    console.error(error);
    Sentry.captureException(error);
    posthog.captureException(error);
  }, [error]);

  return (
    <ErrorScreen
      details={`An error occured trying to access an invite for the room: ${Array.isArray(params?.code) ? (params.code[0] ?? "") : (params?.code ?? "")}.`}
    />
  );
}
