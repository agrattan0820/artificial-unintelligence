import { createServer } from "node:http";
import { afterEach, describe, expect, test } from "@jest/globals";
import { Server } from "socket.io";
import { io as ioClient, type Socket as ClientSocket } from "socket.io-client";

import type { ClientToServerEvents, ServerToClientEvents } from "../types";

type TestServer = {
  io: Server<ClientToServerEvents, ServerToClientEvents>;
  url: string;
  close: () => Promise<void>;
};

async function listen(): Promise<TestServer> {
  const httpServer = createServer();
  const io = new Server<ClientToServerEvents, ServerToClientEvents>(
    httpServer,
    {
      transports: ["websocket"],
    },
  );

  io.on("connection", (socket) => {
    socket.on("connectToRoom", async (payload) => {
      const data = payload as { code: string };
      await socket.join(data.code);
      io.to(data.code).emit("roomState", {
        hostId: "host",
        code: data.code,
        createdAt: new Date(),
        players: [],
      });
    });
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
    io,
    url: `http://127.0.0.1:${String(address.port)}`,
    close: async () => {
      await io.close();
    },
  };
}

function connect(url: string): ClientSocket {
  return ioClient(url, {
    transports: ["websocket"],
  });
}

function waitForConnect(socket: ClientSocket): Promise<void> {
  return new Promise((resolve, reject) => {
    socket.on("connect", () => {
      resolve();
    });
    socket.on("connect_error", (error) => {
      reject(error);
    });
  });
}

describe("websocket transport and room broadcasts", () => {
  let server: TestServer | undefined;
  const clients: ClientSocket[] = [];

  afterEach(async () => {
    for (const client of clients) {
      client.close();
    }
    clients.length = 0;
    await server?.close();
    server = undefined;
  });

  test("connects with websocket-only transport", async () => {
    server = await listen();
    const client = connect(server.url);
    clients.push(client);

    await waitForConnect(client);
    expect(client.io.engine.transport.name).toBe("websocket");
  });

  test("io.to broadcasts a room event to every member including the sender", async () => {
    server = await listen();
    const sender = connect(server.url);
    const peer = connect(server.url);
    clients.push(sender, peer);

    await Promise.all([waitForConnect(sender), waitForConnect(peer)]);

    const senderState = new Promise<unknown>((resolve) => {
      sender.on("roomState", resolve);
    });
    const peerState = new Promise<unknown>((resolve) => {
      peer.on("roomState", resolve);
    });

    sender.emit("connectToRoom", { code: "abcd1234", userId: "user-1" });
    peer.emit("connectToRoom", { code: "abcd1234", userId: "user-2" });

    await expect(senderState).resolves.toMatchObject({ code: "abcd1234" });
    await expect(peerState).resolves.toMatchObject({ code: "abcd1234" });
  });
});
