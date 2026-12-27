"use client";

import { useCallback, useContext, useEffect, useRef, useState } from "react";
import type { SnapshotFrom } from "xstate";
import { useMachine } from "@xstate/react";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";

import type { GameInfo, UserVote } from "@ai/utils/queries";
import { getFaceOffs, getLeaderboardById } from "@ai/utils/queries";
import {
  parseGameId,
  parseGameInfo,
  parseRoomInfo,
  parseServerEvent,
  parseSubmittedPlayers,
  parseUserVoteList,
} from "@ai/utils/parse";
import {
  CurrentGameComponent,
  gameMachine,
} from "@ai/components/game/game-machine";
import { SocketContext } from "@ai/utils/socket-provider";
import { cn } from "@ai/utils/cn";
import type { Session } from "next-auth";
import Menu from "@ai/components/menu";
import useIsMounted from "@ai/utils/hooks/use-is-mounted";
import * as Sentry from "@sentry/nextjs";

// ! ----------> TYPES <----------

type GameProps = {
  gameInfo: GameInfo;
  session: Session;
};

type GameSessionProps = GameProps & {
  pendingFaceOffNext: boolean;
  onFaceOffNextSettled: () => void;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parsePersistedGameState(
  state: string,
): SnapshotFrom<typeof gameMachine> | undefined {
  if (state === "START_GAME") {
    return undefined;
  }

  const parsed: unknown = JSON.parse(state);
  if (
    !isRecord(parsed) ||
    typeof parsed.status !== "string" ||
    !("value" in parsed) ||
    !isRecord(parsed.context)
  ) {
    throw new Error("Invalid persisted game state");
  }

  // Persisted snapshots are JSON from getPersistedSnapshot(); they omit live
  // fields such as `machine`, so they cannot be narrowed to MachineSnapshot.
  return parsed as unknown as SnapshotFrom<typeof gameMachine>;
}

function GameSession({
  gameInfo,
  session,
  pendingFaceOffNext,
  onFaceOffNextSettled,
}: GameSessionProps) {
  // Socket for real-time communication
  const socket = useContext(SocketContext);

  // Next.js router
  const router = useRouter();

  // Wait until the client mounts to avoid hydration errors
  const isMounted = useIsMounted();

  // Id of the user who is the current host of the game
  const [hostId, setHostId] = useState<string | null>(gameInfo.hostId);

  // Store players who have submitted their prompts for a round
  const [submittedPlayerIds, setSubmittedPlayerIds] = useState<Set<string>>(
    new Set(gameInfo.submittedPlayers),
  );

  // Store players who have submitted votes for the current question
  const [votedPlayers, setVotedPlayers] = useState<UserVote[]>(
    gameInfo.votedPlayers,
  );

  // Persisted state from server for state machine
  const serverState = parsePersistedGameState(gameInfo.game.state);

  // State machine
  const [state, send, actor] = useMachine(gameMachine, {
    ...(serverState === undefined ? {} : { snapshot: serverState }),
    input: {
      playerCount: gameInfo.players.length,
    },
  });
  const replayedFaceOffNext = useRef(false);

  const handleRoomState = (payload: unknown) => {
    try {
      setHostId(parseRoomInfo(payload).hostId);
    } catch (error) {
      Sentry.captureException(error);
    }
  };

  useEffect(() => {
    if (!pendingFaceOffNext) {
      replayedFaceOffNext.current = false;
      return;
    }

    if (state.matches("faceOff")) {
      if (!replayedFaceOffNext.current) {
        replayedFaceOffNext.current = true;
        send({ type: "NEXT" });
      }
      return;
    }

    onFaceOffNextSettled();
  }, [onFaceOffNextSettled, pendingFaceOffNext, send, state]);

  // Send updated state to server
  const handleStateChange = useCallback(() => {
    // Don't send state change to backend if it is a `promptSubmitted` state
    if (!state.matches("promptSubmitted")) {
      socket.emit("clientEvent", {
        state: JSON.stringify(actor.getPersistedSnapshot()),
        gameId: gameInfo.game.id,
        round: state.context.round,
        ...(state.matches("leaderboard")
          ? { completedAt: new Date().toISOString() }
          : {}),
      });
    }
  }, [actor, gameInfo.game.id, socket, state]);

  // Receive state changes from server
  const handleServerEvent = useCallback(
    (event: unknown) => {
      try {
        send(parseServerEvent(event));
      } catch (error) {
        Sentry.captureException(error);
      }
    },
    [send],
  );

  // Update which players have submitted their generations
  const handleOnSubmittedPlayers = (players: unknown) => {
    try {
      setSubmittedPlayerIds(new Set(parseSubmittedPlayers(players)));
    } catch (error) {
      Sentry.captureException(error);
    }
  };

  const gameId = gameInfo.game.id;
  const round = state.context.round;
  const { data: faceOffs, isLoading: faceOffsLoading } = useQuery({
    queryKey: ["faceOffs", "gameId", gameId, "round", round],
    queryFn: () => getFaceOffs({ gameId, round }),
    enabled:
      !!gameId &&
      !!round &&
      (state.matches("faceOff") || state.matches("faceOffResults")),
  });
  const { data: leaderboard } = useQuery({
    queryKey: ["leaderboard", "gameId", gameId],
    queryFn: () => getLeaderboardById({ gameId }),
    enabled:
      !!gameId &&
      (state.matches("winnerLeadUp") ||
        state.matches("winner") ||
        state.matches("leaderboard")),
  });

  const currFaceOffQuestion =
    !faceOffsLoading && faceOffs && faceOffs.length > 0
      ? faceOffs[state.context.questionIdx]
      : undefined;

  // Update which players have voted for the current face off
  const handleVotedPlayers = (votes: unknown) => {
    try {
      setVotedPlayers(parseUserVoteList(votes));
    } catch (error) {
      Sentry.captureException(error);
    }
  };

  // Handle "play another game" request from server
  const handlePlayAnotherGame = useCallback(
    (gameIdValue: unknown) => {
      try {
        const nextGameId = parseGameId(gameIdValue);
        send({ type: "NEXT" });
        router.push(
          `/room/${gameInfo.game.roomCode}/game/${String(nextGameId)}`,
        );
      } catch (error) {
        Sentry.captureException(error);
      }
    },
    [gameInfo.game.roomCode, router, send],
  );

  // Send new state to server
  useEffect(() => {
    handleStateChange();
  }, [handleStateChange, state]);

  // Socket.io Effects
  useEffect(() => {
    const rejoinRoom = () => {
      socket.emit("connectToRoom", {
        userId: session.user.id,
        code: gameInfo.game.roomCode,
      });
    };

    socket.on("connect", rejoinRoom);
    socket.io.on("reconnect", rejoinRoom);
    socket.on("roomState", handleRoomState);
    socket.on("serverEvent", handleServerEvent);
    socket.on("submittedPlayers", handleOnSubmittedPlayers);
    socket.on("votedPlayers", handleVotedPlayers);
    socket.on("playAnotherGame", handlePlayAnotherGame);

    return () => {
      socket.off("connect", rejoinRoom);
      socket.io.off("reconnect", rejoinRoom);
      socket.off("roomState", handleRoomState);
      socket.off("serverEvent", handleServerEvent);
      socket.off("submittedPlayers", handleOnSubmittedPlayers);
      socket.off("votedPlayers", handleVotedPlayers);
      socket.off("playAnotherGame", handlePlayAnotherGame);
    };
  }, [
    gameInfo.game.roomCode,
    handlePlayAnotherGame,
    handleServerEvent,
    session.user.id,
    socket,
  ]);

  return (
    <main
      className={cn(
        !state.matches("leaderboard") &&
          "page-height flex flex-col justify-center",
      )}
    >
      <section className="container mx-auto px-4 py-24 md:py-16">
        <div className="absolute top-4 right-4 z-50 mt-4 md:top-8 md:right-8">
          <Menu session={session} roomCode={gameInfo.game.roomCode} />
        </div>
        {isMounted ? (
          <CurrentGameComponent
            key={
              typeof state.value === "string"
                ? state.value
                : JSON.stringify(state.value)
            }
            gameInfo={gameInfo}
            state={state}
            send={send}
            hostId={hostId}
            submittedPlayerIds={submittedPlayerIds}
            currFaceOffQuestion={currFaceOffQuestion}
            votedPlayers={votedPlayers}
            leaderboard={leaderboard}
            session={session}
          />
        ) : null}
      </section>
    </main>
  );
}

export default function Game({ gameInfo, session }: GameProps) {
  const socket = useContext(SocketContext);
  const [liveGameInfo, setLiveGameInfo] = useState(gameInfo);
  const [pendingFaceOffNext, setPendingFaceOffNext] = useState(false);

  const handleFaceOffNextSettled = useCallback(() => {
    setPendingFaceOffNext(false);
  }, []);

  useEffect(() => {
    const handleGameState = (payload: unknown) => {
      try {
        setLiveGameInfo(parseGameInfo(payload));
      } catch (error) {
        Sentry.captureException(error);
      }
    };

    const handleServerEvent = (payload: unknown) => {
      try {
        if (parseServerEvent(payload).type === "NEXT") {
          setPendingFaceOffNext(true);
        }
      } catch (error) {
        Sentry.captureException(error);
      }
    };

    socket.on("gameState", handleGameState);
    socket.on("serverEvent", handleServerEvent);

    return () => {
      socket.off("gameState", handleGameState);
      socket.off("serverEvent", handleServerEvent);
    };
  }, [socket]);

  return (
    <GameSession
      key={`${String(liveGameInfo.game.id)}:${liveGameInfo.game.state}:${String(liveGameInfo.game.round)}:${liveGameInfo.submittedPlayers.join(",")}:${String(liveGameInfo.votedPlayers.length)}`}
      gameInfo={liveGameInfo}
      session={session}
      pendingFaceOffNext={pendingFaceOffNext}
      onFaceOffNextSettled={handleFaceOffNextSettled}
    />
  );
}
