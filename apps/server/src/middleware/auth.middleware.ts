import type { Server } from "socket.io";
import { getSocketHandshakeAuth, parseCookie } from "../utils";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
import { checkUserSession } from "../services/user.service";
import type { ClientToServerEvents, ServerToClientEvents } from "../types";

export function authSocketMiddleware(
  io: Server<ClientToServerEvents, ServerToClientEvents>,
) {
  io.use((socket, next) => {
    void (async () => {
      const { userId } = getSocketHandshakeAuth(socket);

      const cookieObject = socket.request.headers.cookie
        ? parseCookie(socket.request.headers.cookie)
        : undefined;

      if (!cookieObject) {
        next(new Error("Unauthorized, no cookies sent"));
        return;
      }

      const sessionToken =
        cookieObject["next-auth.session-token"] ??
        cookieObject["__Secure-next-auth.session-token"];

      if (!userId || !sessionToken) {
        next(new Error("Unauthorized"));
        return;
      }

      let checkDBForSession;
      try {
        checkDBForSession = await checkUserSession({ sessionToken });
      } catch {
        next(new Error("Internal server error"));
        return;
      }

      if (checkDBForSession?.userId !== userId) {
        next(new Error("Unauthorized"));
        return;
      }

      const socketData: unknown = socket.data;
      if (isRecord(socketData)) {
        socketData.userId = checkDBForSession.userId;
      }
      next();
    })().catch((error: unknown) => {
      next(error instanceof Error ? error : new Error("Internal server error"));
    });
  });
}
