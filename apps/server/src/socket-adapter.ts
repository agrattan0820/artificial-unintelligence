import { createAdapter } from "@socket.io/redis-adapter";
import { Redis } from "ioredis";
import type { Server } from "socket.io";

import type { ClientToServerEvents, ServerToClientEvents } from "./types";

export type RedisAdapterHandle = {
  close: () => Promise<void>;
};

async function closeRedisClient(client: Redis): Promise<void> {
  if (client.status === "end") {
    return;
  }

  await new Promise<void>((resolve) => {
    const finish = () => {
      resolve();
    };

    client.once("end", finish);
    void client.quit().catch(() => {
      client.disconnect();
      finish();
    });
  });
}

export function attachRedisAdapter(
  io: Server<ClientToServerEvents, ServerToClientEvents>,
): RedisAdapterHandle | undefined {
  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl) {
    return undefined;
  }

  const pubClient = new Redis(redisUrl);
  const subClient = pubClient.duplicate();

  const logRedisError = (role: "pub" | "sub") => (error: Error) => {
    console.error(`Socket.IO Redis ${role} client error`, error);
  };

  pubClient.on("error", logRedisError("pub"));
  subClient.on("error", logRedisError("sub"));

  io.adapter(createAdapter(pubClient, subClient));

  return {
    close: async () => {
      await Promise.all([
        closeRedisClient(pubClient),
        closeRedisClient(subClient),
      ]);
    },
  };
}
