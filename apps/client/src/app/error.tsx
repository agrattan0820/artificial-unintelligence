"use client"; // Error components must be Client Components

import { useEffect } from "react";
import { captureException } from "@ai/utils/report-error";

import ErrorScreen from "@ai/components/error-screen";

export default function Error(props: { error: Error; reset: () => void }) {
  const { error } = props;
  useEffect(() => {
    console.error(error);
    captureException(error);
  }, [error]);

  return (
    <ErrorScreen
      details={`Sorry, an error occurred! We've been notified about it, please try playing again later.`}
    />
  );
}
