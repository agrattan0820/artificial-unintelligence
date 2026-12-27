import type { Server } from "socket.io";
import { getSocketHandshakeAuth, parseCookie } from "../utils";
import { checkUserSession } from "../services/user.service";
import type { ClientToServerEvents, ServerToClientEvents } from "../types";

type SessionLookup = typeof checkUserSession;

export function sessionUserMatchesHandshake(
  sessionUserId: string,
  handshakeUserId: string,
): boolean {
  return sessionUserId === handshakeUserId;
}

export function authSocketMiddleware(
  io: Server<ClientToServerEvents, ServerToClientEvents>,
  lookupSession: SessionLookup = checkUserSession,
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
        checkDBForSession = await lookupSession({ sessionToken });
      } catch {
        next(new Error("Internal server error"));
        return;
      }

      if (!checkDBForSession) {
        next(new Error("Unauthorized"));
        return;
      }

      if (!sessionUserMatchesHandshake(checkDBForSession.userId, userId)) {
        next(new Error("Unauthorized"));
        return;
      }

      next();
    })().catch((error: unknown) => {
      next(error instanceof Error ? error : new Error("Internal server error"));
    });
  });
}
