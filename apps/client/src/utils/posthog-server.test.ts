import { createServer } from "node:http";
import { gunzipSync } from "node:zlib";

import { afterEach, describe, expect, test } from "@jest/globals";

const originalEnv = {
  NODE_ENV: process.env.NODE_ENV,
  VERCEL_ENV: process.env.VERCEL_ENV,
  NEXT_PUBLIC_POSTHOG_KEY: process.env.NEXT_PUBLIC_POSTHOG_KEY,
  POSTHOG_HOST: process.env.POSTHOG_HOST,
  NEXT_PUBLIC_POSTHOG_HOST: process.env.NEXT_PUBLIC_POSTHOG_HOST,
  E2E_TESTING: process.env.E2E_TESTING,
  POSTHOG_ENABLED: process.env.POSTHOG_ENABLED,
};

function setEnv(key: string, value: string | undefined) {
  if (value === undefined) {
    Reflect.deleteProperty(process.env, key);
    return;
  }

  Object.defineProperty(process.env, key, {
    value,
    writable: true,
    configurable: true,
    enumerable: true,
  });
}

function restoreEnv() {
  for (const [key, value] of Object.entries(originalEnv)) {
    setEnv(key, value);
  }
}

afterEach(() => {
  restoreEnv();
});

describe("PostHog server exception capture", () => {
  test("stays silent outside Vercel production and preview", async () => {
    setEnv("NODE_ENV", "production");
    setEnv("NEXT_PUBLIC_POSTHOG_KEY", "phc_test_client");
    setEnv("VERCEL_ENV", undefined);

    const { capturePostHogServerExceptionImmediate, getPostHogServer } =
      await import("./posthog-server");

    expect(getPostHogServer()).toBeNull();
    await expect(
      capturePostHogServerExceptionImmediate(new Error("local boom")),
    ).resolves.toBeUndefined();
  });

  test("posts a $exception event to the PostHog host on Vercel production", async () => {
    const bodies: string[] = [];
    const server = createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on("data", (chunk: Buffer) => {
        chunks.push(chunk);
      });
      req.on("end", () => {
        const raw = Buffer.concat(chunks);
        const decoded =
          req.headers["content-encoding"] === "gzip" ? gunzipSync(raw) : raw;
        bodies.push(decoded.toString("utf8"));
        res.statusCode = 200;
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ results: {} }));
      });
    });

    await new Promise<void>((resolve) => {
      server.listen(0, resolve);
    });

    try {
      const address = server.address();
      if (!address || typeof address === "string") {
        throw new Error("expected TCP address");
      }

      setEnv("NODE_ENV", "production");
      setEnv("VERCEL_ENV", "production");
      setEnv("NEXT_PUBLIC_POSTHOG_KEY", "phc_test_client");
      setEnv("POSTHOG_HOST", `http://127.0.0.1:${String(address.port)}`);
      setEnv("NEXT_PUBLIC_POSTHOG_HOST", process.env.POSTHOG_HOST);
      setEnv("E2E_TESTING", undefined);
      setEnv("POSTHOG_ENABLED", undefined);

      const { capturePostHogServerExceptionImmediate } =
        await import("./posthog-server");
      await capturePostHogServerExceptionImmediate(
        new Error("render failed"),
        undefined,
        "session-user",
      );

      expect(bodies.length).toBeGreaterThan(0);
      expect(bodies.join("\n")).toContain("$exception");
      expect(bodies.join("\n")).toContain("session-user");
      expect(bodies.join("\n")).toContain("render failed");
    } finally {
      server.close();
    }
  });
});
