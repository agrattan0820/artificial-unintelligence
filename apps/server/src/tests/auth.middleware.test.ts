import { createServer } from "node:http";
import { afterEach, describe, expect, test } from "@jest/globals";
import { Server } from "socket.io";
import { io as ioClient, type Socket as ClientSocket } from "socket.io-client";

import {
  authSocketMiddleware,
  sessionUserMatchesHandshake,
} from "../middleware/auth.middleware";
import type { ClientToServerEvents, ServerToClientEvents } from "../types";

type TestServer = {
  url: string;
  close: () => Promise<void>;
};

async function listenWithAuth({
  sessionUserId,
}: {
  sessionUserId: string;
}): Promise<TestServer> {
  const httpServer = createServer();
  const io = new Server<ClientToServerEvents, ServerToClientEvents>(
    httpServer,
    {
      transports: ["websocket"],
    },
  );

  authSocketMiddleware(io, () =>
    Promise.resolve({
      sessionToken: "session-token",
      userId: sessionUserId,
      expires: new Date(Date.now() + 60_000),
    }),
  );

  io.on("connection", (socket) => {
    socket.emit("message", "connected");
  });

  await new Promise<void>((resolve) => {
    httpServer.listen(0, "127.0.0.1", () => {
      resolve();
    });
  });

  const address = httpServer.address();
  if (address === null || typeof address === "string") {
    throw new Error("Expected the test server to bind a TCP port");
  }

  return {
    url: `http://127.0.0.1:${String(address.port)}`,
    close: async () => {
      await io.close();
    },
  };
}

function connectClient({
  url,
  userId,
}: {
  url: string;
  userId: string;
}): ClientSocket {
  return ioClient(url, {
    transports: ["websocket"],
    auth: { userId },
    extraHeaders: {
      cookie: "next-auth.session-token=session-token",
    },
  });
}

describe("sessionUserMatchesHandshake", () => {
  test("accepts a matching session and handshake user", () => {
    expect(sessionUserMatchesHandshake("user-1", "user-1")).toBe(true);
  });

  test("rejects a mismatched handshake user", () => {
    expect(sessionUserMatchesHandshake("user-1", "user-2")).toBe(false);
  });
});

describe("authSocketMiddleware", () => {
  let client: ClientSocket | undefined;
  let server: TestServer | undefined;

  afterEach(async () => {
    client?.close();
    client = undefined;
    await server?.close();
    server = undefined;
  });

  test("allows a socket whose handshake user matches the session", async () => {
    server = await listenWithAuth({ sessionUserId: "user-1" });
    client = connectClient({ url: server.url, userId: "user-1" });

    await expect(
      new Promise<string>((resolve, reject) => {
        client?.on("message", (message) => {
          resolve(String(message));
        });
        client?.on("connect_error", (error) => {
          reject(error);
        });
      }),
    ).resolves.toBe("connected");
  });

  test("rejects a socket whose handshake user does not match the session", async () => {
    server = await listenWithAuth({ sessionUserId: "user-1" });
    client = connectClient({ url: server.url, userId: "user-2" });

    await expect(
      new Promise<string>((resolve, reject) => {
        client?.on("connect", () => {
          resolve("connected");
        });
        client?.on("connect_error", (error) => {
          reject(error);
        });
      }),
    ).rejects.toThrow("Unauthorized");
  });
});
