"use client";

import { motion } from "framer-motion";
import { useCallback, useContext, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { Session } from "next-auth";
import type { User } from "database";

import InviteLink from "./invite-link";
import UserCount from "@ai/components/user-count";
import type { RoomInfo } from "@ai/utils/queries";
import {
  parseGameId,
  parseRoomInfo,
  parseSocketMessage,
} from "@ai/utils/parse";
import UserList from "./user-list";
import StartGame from "./start-game";
import { SocketContext } from "@ai/utils/socket-provider";
import Header from "@ai/components/header";
import * as Sentry from "@sentry/nextjs";

export default function Lobby({
  roomInfo,
  session,
}: {
  roomInfo: RoomInfo;
  session: Session;
}) {
  const router = useRouter();
  const [hostId, setHostId] = useState<string | null>(roomInfo.hostId);
  const [players, setPlayers] = useState<User[]>(roomInfo.players);
  const [startGameLoading, setStartGameLoading] = useState(false);

  const socket = useContext(SocketContext);

  const roomIsFull = players.length >= 8;

  const handleRoomState = (payload: unknown) => {
    try {
      const nextRoomInfo = parseRoomInfo(payload);
      setHostId(nextRoomInfo.hostId);
      setPlayers(nextRoomInfo.players);
    } catch (error) {
      Sentry.captureException(error);
    }
  };

  const handleStartGame = useCallback(
    (gameIdValue: unknown) => {
      try {
        const gameId = parseGameId(gameIdValue);
        router.push(`/room/${roomInfo.code}/game/${String(gameId)}`);
      } catch (error) {
        Sentry.captureException(error);
      }
    },
    [roomInfo.code, router],
  );

  const initiateStartGame = () => {
    setStartGameLoading(true);
    socket.emit("initiateGame", roomInfo.code);
  };

  const handleError = (payload: unknown) => {
    try {
      parseSocketMessage(payload);
    } catch (error) {
      Sentry.captureException(error);
    }
    setStartGameLoading(false);
  };

  useEffect(() => {
    const joinRoom = () => {
      socket.emit("connectToRoom", {
        userId: session.user.id,
        code: roomInfo.code,
      });
    };

    joinRoom();
    socket.on("connect", joinRoom);
    socket.io.on("reconnect", joinRoom);
    socket.on("roomState", handleRoomState);
    socket.on("startGame", handleStartGame);
    socket.on("error", handleError);

    return () => {
      socket.off("connect", joinRoom);
      socket.io.off("reconnect", joinRoom);
      socket.off("roomState", handleRoomState);
      socket.off("startGame", handleStartGame);
      socket.off("error", handleError);
    };
  }, [handleStartGame, roomInfo.code, socket, session]);

  return (
    <>
      <Header session={session} />
      <main className="page-height flex flex-col justify-center">
        <motion.section layout="position" className="container mx-auto px-4">
          {!roomIsFull && (
            <p className="mb-2 hidden text-center text-xl sm:block">
              Your Invite Link is
            </p>
          )}
          <InviteLink code={roomInfo.code} roomIsFull={roomIsFull} />
          <div className="mx-auto mt-4 flex items-center justify-center lg:absolute lg:top-4 lg:left-1/2 lg:w-full lg:-translate-x-1/2 lg:px-4">
            <UserCount count={players.length} />
          </div>
          <UserList session={session} hostId={hostId} players={players} />
          <StartGame
            players={players}
            code={roomInfo.code}
            hostId={hostId}
            onStartGame={initiateStartGame}
            loading={startGameLoading}
            roomIsFull={roomIsFull}
            session={session}
          />
        </motion.section>
      </main>
    </>
  );
}
