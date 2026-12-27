import { createAdapter } from "@socket.io/redis-adapter";
import { Redis } from "ioredis";
import type { Server } from "socket.io";

import { closeRedis } from "./redis";
import type { ClientToServerEvents, ServerToClientEvents } from "./types";

export type RedisAdapterHandle = {
  close: () => Promise<void>;
};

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
      await Promise.all([closeRedis(pubClient), closeRedis(subClient)]);
    },
  };
}
