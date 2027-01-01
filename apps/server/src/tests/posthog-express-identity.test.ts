import { createServer } from "node:http";

import express from "express";
import {
  setupExpressErrorHandler,
  setupExpressRequestContext,
} from "posthog-node";
import { afterAll, beforeAll, expect, test, vi } from "vitest";

const originalEnv = {
  NODE_ENV: process.env.NODE_ENV,
  POSTHOG_ENABLED: process.env.POSTHOG_ENABLED,
  POSTHOG_HOST: process.env.POSTHOG_HOST,
  POSTHOG_KEY: process.env.POSTHOG_KEY,
  RAILWAY_PROJECT_ID: process.env.RAILWAY_PROJECT_ID,
};

beforeAll(() => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("POSTHOG_ENABLED", "true");
  vi.stubEnv("POSTHOG_HOST", "http://127.0.0.1:9");
  vi.stubEnv("POSTHOG_KEY", "phc_test_server");
  vi.stubEnv("RAILWAY_PROJECT_ID", "synthetic-project");
});

afterAll(() => {
  vi.unstubAllEnvs();
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) {
      Reflect.deleteProperty(process.env, key);
    } else {
      process.env[key] = value;
    }
  }
});

test("authenticated Express errors keep the session user", async () => {
  vi.resetModules();
  const { posthog, runWithPostHogUser } = await import("../posthog");
  expect(posthog).not.toBeNull();
  if (!posthog) {
    return;
  }

  const captured: Array<{ distinctId?: string; event: string }> = [];
  posthog._capturePreparedEvent = (props) => {
    captured.push({
      event: props.event,
      ...(props.distinctId ? { distinctId: props.distinctId } : {}),
    });
    return Promise.resolve();
  };

  const app = express();
  setupExpressRequestContext(posthog, app);
  app.use((_req, _res, next) => {
    runWithPostHogUser("session-user", () => {
      next();
    });
  });
  app.get("/boom", async () => {
    await Promise.resolve();
    throw new Error("controller failed");
  });
  setupExpressErrorHandler(posthog, app);
  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction,
    ) => {
      if (res.headersSent) {
        next(err);
        return;
      }

      res.status(500).send("fail");
    },
  );

  const server = createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, resolve);
  });

  try {
    const address = server.address();
    if (!address || typeof address === "string") {
      throw new Error("expected TCP address");
    }

    const response = await fetch(
      `http://127.0.0.1:${String(address.port)}/boom`,
    );
    expect(response.status).toBe(500);
    await vi.waitFor(() => {
      expect(captured.some((event) => event.event === "$exception")).toBe(true);
    });

    const exception = captured.find((event) => event.event === "$exception");
    expect(exception?.distinctId).toBe("session-user");
  } finally {
    server.close();
    await posthog.shutdown();
  }
});
