import { withPostHogConfig } from "@posthog/nextjs-config";
import { withSentryConfig } from "@sentry/nextjs/config";
import type { NextConfig } from "next";

const uploadPostHogSourceMaps =
  process.env.POSTHOG_ENABLED !== "false" &&
  (process.env.VERCEL_ENV === "production" ||
    process.env.VERCEL_ENV === "preview") &&
  Boolean(process.env.POSTHOG_API_KEY && process.env.POSTHOG_PROJECT_ID);

function postHogApiHost() {
  const host =
    process.env.POSTHOG_HOST ??
    process.env.NEXT_PUBLIC_POSTHOG_HOST ??
    "https://us.posthog.com";

  return host
    .replace("://us.i.posthog.com", "://us.posthog.com")
    .replace("://eu.i.posthog.com", "://eu.posthog.com");
}

const nextConfig: NextConfig = {
  // Browser error tracking cannot read server-only flags, so forward them at build time.
  env: {
    NEXT_PUBLIC_SENTRY_ENABLED:
      process.env.NEXT_PUBLIC_SENTRY_ENABLED ??
      process.env.SENTRY_ENABLED ??
      "",
    NEXT_PUBLIC_SENTRY_ENVIRONMENT:
      process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ??
      process.env.SENTRY_ENVIRONMENT ??
      "",
    NEXT_PUBLIC_POSTHOG_ENABLED:
      process.env.NEXT_PUBLIC_POSTHOG_ENABLED ??
      process.env.POSTHOG_ENABLED ??
      "",
    NEXT_PUBLIC_POSTHOG_ENVIRONMENT:
      process.env.NEXT_PUBLIC_POSTHOG_ENVIRONMENT ??
      process.env.POSTHOG_ENVIRONMENT ??
      "",
    NEXT_PUBLIC_E2E_TESTING:
      process.env.NEXT_PUBLIC_E2E_TESTING ?? process.env.E2E_TESTING ?? "",
  },
  redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "artificialunintelligence.gg" }],
        destination: "https://www.artificialunintelligence.gg/:path*",
        permanent: true,
      },
      {
        source: "/:path*",
        has: [{ type: "host", value: "dev.artificialunintelligence.gg" }],
        destination: "https://www.dev.artificialunintelligence.gg/:path*",
        permanent: true,
      },
    ];
  },
  images: {
    remotePatterns: [
      {
        hostname: "media.giphy.com",
      },
      {
        hostname: "oaidalleapiprodscus.blob.core.windows.net",
      },
      {
        hostname: "replicate.delivery",
      },
      {
        hostname: "pbxt.replicate.delivery",
      },
      {
        hostname: "api.dicebear.com",
      },
      {
        hostname: "lh3.googleusercontent.com",
      },
    ],
  },
};

const sentryConfig = withSentryConfig(nextConfig, {
  org: "alexander-grattan",
  project: "artificial-unintelligence-client",
  // Only print logs for uploading source maps in CI
  // Set to `true` to suppress logs
  silent: !process.env.CI,
  ...(process.env.SENTRY_AUTH_TOKEN
    ? { authToken: process.env.SENTRY_AUTH_TOKEN }
    : {}),
});

// withPostHogConfig must be the outermost wrapper so source map upload hooks run.
export default withPostHogConfig(sentryConfig, {
  personalApiKey: process.env.POSTHOG_API_KEY ?? "",
  projectId: process.env.POSTHOG_PROJECT_ID ?? "",
  host: postHogApiHost(),
  sourcemaps: {
    enabled: uploadPostHogSourceMaps,
    deleteAfterUpload: true,
    failOnError: uploadPostHogSourceMaps,
  },
});
