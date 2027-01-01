import type { ErrorRequestHandler, Express, Request, Response } from "express";
import express from "express";
import { Server } from "socket.io";
import { createServer } from "http";
import cors from "cors";
import morgan from "morgan";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import * as Sentry from "@sentry/node";
import {
  setupExpressErrorHandler,
  setupExpressRequestContext,
} from "posthog-node";

import {
  capturePostHogException,
  posthog,
  runWithPostHogUser,
} from "./posthog";

import { userRoutes } from "./routes/user.route";
import { roomRoutes } from "./routes/room.route";
import type { ClientToServerEvents, ServerToClientEvents } from "./types";
import { gameRoutes } from "./routes/game.route";
import { generationRoutes } from "./routes/generation.route";
import {
  checkIfExistingUser,
  connectionSocketHandlers,
} from "./handlers/connection.handler";
import { roomSocketHandlers } from "./handlers/room.handler";
import { gameSocketHandlers } from "./handlers/game.handler";
import { generationSocketHandlers } from "./handlers/generation.handler";
import { voteSocketHandlers } from "./handlers/vote.handler";
import { authSocketMiddleware } from "./middleware/auth.middleware";
import { checkUserSession } from "./services/user.service";
import redis from "./redis";
import { getCookieValue, getSocketHandshakeAuth } from "./utils";

export function buildServer() {
  const app: Express = express();
  const server = createServer(app);

  // Express middleware
  if (posthog) {
    setupExpressRequestContext(posthog, app);
  }
  app.use(express.json());
  app.use(
    cors({
      methods: ["GET", "POST", "DELETE"],
      origin: process.env.APP_URL ?? "https://www.artificialunintelligence.gg",
      credentials: true,
    }),
  );
  app.use(helmet());
  app.use(morgan("tiny"));
  app.use(cookieParser());

  // Rate limiter
  // Based on https://redis.io/commands/incr#pattern-rate-limiter-1
  if (process.env.E2E_TESTING !== "true") {
    app.use(async (req, res, next) => {
      let redisIncr: number;
      if (req.ip) {
        try {
          redisIncr = await redis.incr(req.ip);
        } catch (error) {
          console.error(`Could not increment rate limit key for ${req.ip}`);
          throw error;
        }
        if (redisIncr === 1) {
          await redis.expire(req.ip, 10);
        }
        if (redisIncr > 100) {
          res.status(429).send("Too many requests - try again later");
          return;
        }
      }

      next();
    });
  }

  // Session check
  app.use(async (req, res, next) => {
    let sessionToken = "";

    const safeURLs = ["/ping", "/room"];

    if (safeURLs.some((url) => req.url.includes(url)) && req.method === "GET") {
      next();
      return;
    }

    const cookies: unknown = req.cookies;
    const sessionCookie = getCookieValue(cookies, "next-auth.session-token");
    const secureSessionCookie = getCookieValue(
      cookies,
      "__Secure-next-auth.session-token",
    );

    if (req.headers.authorization) {
      sessionToken = req.headers.authorization.split("Bearer ")[1] ?? "";
    } else if (sessionCookie) {
      sessionToken = sessionCookie;
    } else if (secureSessionCookie) {
      sessionToken = secureSessionCookie;
    }

    if (!sessionToken) {
      res.status(401).send("Unauthorized");
      return;
    }

    const redisSession = await redis.get(sessionToken);

    if (!redisSession) {
      let checkDBForSession;
      try {
        checkDBForSession = await checkUserSession({ sessionToken });
      } catch (error) {
        Sentry.captureException(error);
        capturePostHogException(error);
        res.status(500).send("Internal server error");
        return;
      }
      if (!checkDBForSession) {
        res.status(401).send("Unauthorized");
        return;
      }

      Sentry.setUser({ id: checkDBForSession.userId });
      await runWithPostHogUser(checkDBForSession.userId, async () => {
        await redis.set(sessionToken, checkDBForSession.userId);

        await redis.expireat(
          sessionToken,
          Math.floor(checkDBForSession.expires.getTime() / 1000),
        );
        next();
      });
      return;
    }

    Sentry.setUser({ id: redisSession });
    runWithPostHogUser(redisSession, () => {
      next();
    });
  });

  // Websockets with socket.io
  const io = new Server<ClientToServerEvents, ServerToClientEvents>(server, {
    cors: {
      origin: process.env.APP_URL ?? "https://www.artificialunintelligence.gg",
      credentials: true,
    },
    // Increase timeouts to handle browser throttling when tabs are hidden
    // Browsers heavily throttle JavaScript timers for background tabs,
    // which can delay heartbeat responses and cause false disconnections
    pingInterval: 25000,
    pingTimeout: 60000,
  });

  io.engine.use(helmet());

  // Check for authenticated session
  authSocketMiddleware(io);

  // Socket.io events
  io.on("connection", (socket) => {
    console.log("[CONNECTION]", socket.id);
    const socketUserId = getSocketHandshakeAuth(socket).userId;
    const startSocket = () => {
      void checkIfExistingUser(io, socket)
        .then(() => {
          connectionSocketHandlers(io, socket);
          roomSocketHandlers(io, socket);
          gameSocketHandlers(io, socket);
          generationSocketHandlers(io, socket);
          voteSocketHandlers(io, socket);
        })
        .catch((error: unknown) => {
          console.error("Failed to initialize socket connection", error);
          Sentry.captureException(error);
          capturePostHogException(error, socketUserId);
        });
    };

    if (socketUserId) {
      runWithPostHogUser(socketUserId, startSocket);
      return;
    }

    startSocket();
  });

  // http routes
  app.get("/", (_req: Request, res: Response) => {
    res.send("Artificial Unintelligence Server");
  });
  app.get("/ping", (_req: Request, res: Response) => {
    res.status(200).send("pong");
  });
  userRoutes(app);
  roomRoutes(app);
  gameRoutes(app);
  generationRoutes(app);

  // Error handlers
  Sentry.setupExpressErrorHandler(app);
  if (posthog) {
    setupExpressErrorHandler(posthog, app);
  }
  const expressErrorHandler: ErrorRequestHandler = (err, _req, res, next) => {
    if (res.headersSent) {
      next(err);
      return;
    }

    const errorValue: unknown = err;
    const error =
      errorValue instanceof Error ? errorValue : new Error("Unknown error");
    console.error(error.stack);
    const status =
      typeof errorValue === "object" &&
      errorValue !== null &&
      "status" in errorValue &&
      typeof errorValue.status === "number"
        ? errorValue.status
        : 500;
    res.status(status).send(error.message);
  };
  app.use(expressErrorHandler);

  return server;
}
