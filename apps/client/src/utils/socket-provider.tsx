"use client";

import { createContext, useEffect } from "react";
import toast from "react-hot-toast";

import { socket } from "./socket";
import { isRecord, parseSocketMessage } from "./parse";
import { useParams } from "next/navigation";
import type { Session } from "next-auth";
import * as Sentry from "@sentry/nextjs";

export const SocketContext = createContext(socket);

function readParam(value: string | string[] | undefined): string {
  return typeof value === "string" ? value : "";
}

function updateSocketAuth({
  userId,
  roomCode,
  gameId,
}: {
  userId: string;
  roomCode: string;
  gameId: string;
}) {
  socket.auth = {
    userId,
    roomCode,
    gameId,
  };
}

function rejoinRoomFromAuth() {
  const auth: unknown = socket.auth;
  if (!isRecord(auth)) {
    return;
  }

  const userId = typeof auth.userId === "string" ? auth.userId : "";
  const roomCode = typeof auth.roomCode === "string" ? auth.roomCode : "";
  if (!userId || !roomCode) {
    return;
  }

  socket.emit("connectToRoom", {
    userId,
    code: roomCode,
  });
}

export default function SocketProvider({
  children,
  session,
}: {
  children: React.ReactNode;
  session: Session;
}) {
  const params = useParams();
  const roomCode = readParam(params?.code);
  const gameId = readParam(params?.gameId);

  const socketMessage = (msg: unknown) => {
    try {
      const message = parseSocketMessage(msg);
      console.log("Received socket message:", message);
      toast(message);
    } catch (error) {
      Sentry.captureException(error);
    }
  };
  const socketError = (error: unknown) => {
    try {
      console.error("Received socket error:", parseSocketMessage(error));
    } catch (parseError) {
      Sentry.captureException(parseError);
    }
    toast.error("An Error Occurred");
  };

  const socketConnectError = (error: Error) => {
    console.error(error.message);
    toast.error("Failed to connect to server, please try again later");
  };

  useEffect(() => {
    updateSocketAuth({
      userId: session.user.id,
      roomCode,
      gameId,
    });
  }, [gameId, roomCode, session.user.id]);

  useEffect(() => {
    if (session.user.id) {
      socket.connect();
    }

    const handleConnect = () => {
      rejoinRoomFromAuth();
    };

    socket.on("connect", handleConnect);
    socket.io.on("reconnect", handleConnect);
    socket.on("connect_error", socketConnectError);
    socket.on("message", socketMessage);
    socket.on("error", socketError);

    return () => {
      socket.off("connect", handleConnect);
      socket.io.off("reconnect", handleConnect);
      socket.off("connect_error", socketConnectError);
      socket.off("message", socketMessage);
      socket.off("error", socketError);
      socket.disconnect();
    };
  }, [roomCode, session.user.id]);

  return (
    <SocketContext.Provider value={socket}>{children}</SocketContext.Provider>
  );
}
