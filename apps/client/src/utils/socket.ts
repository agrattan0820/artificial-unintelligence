import { io, type Socket } from "socket.io-client";

export interface ServerToClientEvents {
  message: (str: unknown) => void;
  roomState: (roomInfo: unknown) => void;
  gameState: (gameInfo: unknown) => void;
  startGame: (gameId: unknown) => void;
  playAnotherGame: (gameId: unknown) => void;
  serverEvent: (event: unknown) => void;
  submittedPlayers: (players: unknown) => void;
  votedPlayers: (votes: unknown) => void;
  error: (str: unknown) => void;
}

export interface ClientToServerEvents {
  connectToRoom: (data: { code: string; userId: string }) => void;
  initiateGame: (code: string) => void;
  clientEvent: (data: {
    state: string;
    gameId: number;
    round: number;
    completedAt?: string;
  }) => void;
  initiatePlayAnotherGame: (code: string) => void;
  generationSubmitted: (data: {
    generationId: number;
    gameId: number;
    round: number;
  }) => void;
  voteSubmitted: (data: {
    userId: string;
    generationId: number;
    gameId: number;
    questionId: number;
  }) => void;
  leaveRoom: (data: { userId: string; code: string }) => void;
}

export const URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080";

export const socket: Socket<ServerToClientEvents, ClientToServerEvents> = io(
  URL,
  {
    autoConnect: false,
    withCredentials: true,
    transports: ["websocket"],
  },
);
