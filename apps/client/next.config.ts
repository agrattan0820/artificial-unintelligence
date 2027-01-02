import { withSentryConfig } from "@sentry/nextjs/config";
import type { NextConfig } from "next";

// Proxy PostHog to the region in NEXT_PUBLIC_POSTHOG_HOST: us.i.posthog.com or eu.i.posthog.com
const posthogApiHost = new URL(
  process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com",
).hostname;
const posthogAssetHost = posthogApiHost.replace(
  ".i.posthog.com",
  "-assets.i.posthog.com",
);

const nextConfig: NextConfig = {
  // Browser Sentry cannot read server-only flags, so forward them at build time.
  env: {
    NEXT_PUBLIC_SENTRY_ENABLED:
      process.env.NEXT_PUBLIC_SENTRY_ENABLED ??
      process.env.SENTRY_ENABLED ??
      "",
    NEXT_PUBLIC_SENTRY_ENVIRONMENT:
      process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ??
      process.env.SENTRY_ENVIRONMENT ??
      "",
    NEXT_PUBLIC_E2E_TESTING:
      process.env.NEXT_PUBLIC_E2E_TESTING ?? process.env.E2E_TESTING ?? "",
  },
  rewrites() {
    return [
      {
        source: "/ingest/static/:path*",
        destination: `https://${posthogAssetHost}/static/:path*`,
      },
      {
        source: "/ingest/array/:path*",
        destination: `https://${posthogAssetHost}/array/:path*`,
      },
      {
        source: "/ingest/:path*",
        destination: `https://${posthogApiHost}/:path*`,
      },
    ];
  },
  // Required to support PostHog trailing slash API requests
  skipTrailingSlashRedirect: true,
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

// Make sure adding Sentry options is the last code to run before exporting
export default withSentryConfig(nextConfig, {
  org: "alexander-grattan",
  project: "artificial-unintelligence-client",
  // Only print logs for uploading source maps in CI
  // Set to `true` to suppress logs
  silent: !process.env.CI,
  ...(process.env.SENTRY_AUTH_TOKEN
    ? { authToken: process.env.SENTRY_AUTH_TOKEN }
    : {}),
});
