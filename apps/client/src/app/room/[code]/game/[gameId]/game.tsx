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
  isGameStateValue,
  type GameStateValue,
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

function readSnapshotContext(snapshot: SnapshotFrom<typeof gameMachine>): {
  round: number;
  questionIdx: number;
} {
  const round =
    typeof snapshot.context.round === "number" ? snapshot.context.round : 1;
  const questionIdx =
    typeof snapshot.context.questionIdx === "number"
      ? snapshot.context.questionIdx
      : 0;

  return { round, questionIdx };
}

function gamePhaseScore(value: GameStateValue, questionIdx: number): number {
  switch (value) {
    case "connectingToMainframe":
      return 0;
    case "connectionEstablished":
      return 1;
    case "nextRound":
      return 2;
    case "prompt":
      return 3;
    case "promptSubmitted":
      return 4;
    case "promptDone":
      return 5;
    case "faceOff":
      return 10 + questionIdx * 2;
    case "faceOffResults":
      return 11 + questionIdx * 2;
    case "winnerLeadUp":
      return 200;
    case "winner":
      return 201;
    case "leaderboard":
      return 202;
  }
}

function gameProgressRank({
  value,
  round,
  questionIdx,
}: {
  value: GameStateValue;
  round: number;
  questionIdx: number;
}): number {
  return round * 1_000 + gamePhaseScore(value, questionIdx);
}

// ! ----------> COMPONENTS <----------

export default function Game({ gameInfo, session }: GameProps) {
  // Socket for real-time communication
  const socket = useContext(SocketContext);

  // Next.js router
  const router = useRouter();

  // Wait until the client mounts to avoid hydration errors
  const isMounted = useIsMounted();

  const [liveGameInfo, setLiveGameInfo] = useState(gameInfo);
  const [hostId, setHostId] = useState<string | null>(gameInfo.hostId);
  const [submittedPlayerIds, setSubmittedPlayerIds] = useState<Set<string>>(
    new Set(gameInfo.submittedPlayers),
  );
  const [votedPlayers, setVotedPlayers] = useState<UserVote[]>(
    gameInfo.votedPlayers,
  );
  const [resyncGeneration, setResyncGeneration] = useState(0);
  const skipPersistRef = useRef(false);

  // Persisted state from server for state machine
  const serverState = parsePersistedGameState(gameInfo.game.state);

  // State machine
  const [state, send, actor] = useMachine(gameMachine, {
    ...(serverState === undefined ? {} : { snapshot: serverState }),
    input: {
      playerCount: gameInfo.players.length,
    },
  });

  // Send updated state to server
  const handleStateChange = useCallback(() => {
    if (skipPersistRef.current) {
      skipPersistRef.current = false;
      return;
    }

    // Don't send state change to backend if it is a `promptSubmitted` state
    if (!state.matches("promptSubmitted")) {
      socket.emit("clientEvent", {
        state: JSON.stringify(actor.getPersistedSnapshot()),
        gameId: liveGameInfo.game.id,
        round: state.context.round,
        ...(state.matches("leaderboard")
          ? { completedAt: new Date().toISOString() }
          : {}),
      });
    }
  }, [actor, liveGameInfo.game.id, socket, state]);

  const gameId = liveGameInfo.game.id;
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

  const navigateToGame = useCallback(
    (gameIdValue: unknown) => {
      const nextGameId = parseGameId(gameIdValue);
      if (nextGameId === liveGameInfo.game.id) {
        return;
      }
      router.push(
        `/room/${liveGameInfo.game.roomCode}/game/${String(nextGameId)}`,
      );
    },
    [liveGameInfo.game.id, liveGameInfo.game.roomCode, router],
  );

  // Handle "play another game" request from server
  const handlePlayAnotherGame = useCallback(
    (gameIdValue: unknown) => {
      try {
        send({ type: "NEXT" });
        navigateToGame(gameIdValue);
      } catch (error) {
        Sentry.captureException(error);
      }
    },
    [navigateToGame, send],
  );

  const handleStartGame = useCallback(
    (gameIdValue: unknown) => {
      try {
        navigateToGame(gameIdValue);
      } catch (error) {
        Sentry.captureException(error);
      }
    },
    [navigateToGame],
  );

  // Send new state to server
  useEffect(() => {
    handleStateChange();
  }, [handleStateChange, state]);

  // Socket.io subscription: the one external event source for this screen
  useEffect(() => {
    const handleRoomState = (payload: unknown) => {
      try {
        setHostId(parseRoomInfo(payload).hostId);
      } catch (error) {
        Sentry.captureException(error);
      }
    };

    const handleServerEvent = (event: unknown) => {
      try {
        send(parseServerEvent(event));
      } catch (error) {
        Sentry.captureException(error);
      }
    };

    const handleSubmittedPlayers = (players: unknown) => {
      try {
        setSubmittedPlayerIds(new Set(parseSubmittedPlayers(players)));
      } catch (error) {
        Sentry.captureException(error);
      }
    };

    const handleVotedPlayers = (votes: unknown) => {
      try {
        setVotedPlayers(parseUserVoteList(votes));
      } catch (error) {
        Sentry.captureException(error);
      }
    };

    const handleGameState = (payload: unknown) => {
      try {
        const nextGameInfo = parseGameInfo(payload);
        if (nextGameInfo.game.id !== gameInfo.game.id) {
          return;
        }

        setLiveGameInfo(nextGameInfo);
        setHostId(nextGameInfo.hostId);
        setSubmittedPlayerIds(new Set(nextGameInfo.submittedPlayers));
        setVotedPlayers(nextGameInfo.votedPlayers);
        setResyncGeneration((generation) => generation + 1);

        const persisted = parsePersistedGameState(nextGameInfo.game.state);
        const current = actor.getSnapshot();
        const currentValue = isGameStateValue(current.value)
          ? current.value
          : undefined;

        if (!persisted) {
          if (nextGameInfo.faceOffComplete && current.matches("faceOff")) {
            send({ type: "NEXT" });
          }
          return;
        }

        if (!isGameStateValue(persisted.value)) {
          return;
        }

        let targetValue: GameStateValue =
          nextGameInfo.faceOffComplete && persisted.value === "faceOff"
            ? "faceOffResults"
            : persisted.value;
        const { round: persistedRound, questionIdx } =
          readSnapshotContext(persisted);

        if (
          (targetValue === "prompt" || targetValue === "promptSubmitted") &&
          nextGameInfo.submittedPlayers.includes(session.user.id)
        ) {
          targetValue =
            nextGameInfo.submittedPlayers.length >= nextGameInfo.players.length
              ? "promptDone"
              : "promptSubmitted";
        }

        const alreadySynced =
          current.value === targetValue &&
          current.context.round === persistedRound &&
          current.context.questionIdx === questionIdx;

        if (alreadySynced) {
          return;
        }

        if (
          currentValue !== undefined &&
          gameProgressRank({
            value: currentValue,
            round: current.context.round,
            questionIdx: current.context.questionIdx,
          }) >
            gameProgressRank({
              value: targetValue,
              round: persistedRound,
              questionIdx,
            })
        ) {
          return;
        }

        skipPersistRef.current = true;
        send({
          type: "SYNC",
          value: targetValue,
          round: persistedRound,
          questionIdx,
          playerCount: nextGameInfo.players.length,
        });
      } catch (error) {
        Sentry.captureException(error);
      }
    };

    socket.on("roomState", handleRoomState);
    socket.on("serverEvent", handleServerEvent);
    socket.on("submittedPlayers", handleSubmittedPlayers);
    socket.on("votedPlayers", handleVotedPlayers);
    socket.on("playAnotherGame", handlePlayAnotherGame);
    socket.on("startGame", handleStartGame);
    socket.on("gameState", handleGameState);

    return () => {
      socket.off("roomState", handleRoomState);
      socket.off("serverEvent", handleServerEvent);
      socket.off("submittedPlayers", handleSubmittedPlayers);
      socket.off("votedPlayers", handleVotedPlayers);
      socket.off("playAnotherGame", handlePlayAnotherGame);
      socket.off("startGame", handleStartGame);
      socket.off("gameState", handleGameState);
    };
  }, [
    actor,
    gameInfo.game.id,
    handlePlayAnotherGame,
    handleStartGame,
    send,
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
          <Menu session={session} roomCode={liveGameInfo.game.roomCode} />
        </div>
        {isMounted ? (
          <CurrentGameComponent
            key={
              typeof state.value === "string"
                ? state.value
                : JSON.stringify(state.value)
            }
            gameInfo={liveGameInfo}
            state={state}
            send={send}
            hostId={hostId}
            submittedPlayerIds={submittedPlayerIds}
            currFaceOffQuestion={currFaceOffQuestion}
            votedPlayers={votedPlayers}
            resyncGeneration={resyncGeneration}
            leaderboard={leaderboard}
            session={session}
          />
        ) : null}
      </section>
    </main>
  );
}
