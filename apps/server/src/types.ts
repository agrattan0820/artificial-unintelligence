import type {
  Game,
  Generation,
  Question,
  RoomInfo,
  User,
  Vote,
} from "database";

type StateMachineEvent =
  | {
      type: "NEXT";
    }
  | {
      type: "SUBMIT";
    }
  | {
      type: "MORE";
    };
export interface ServerToClientEvents {
  message: (str: string) => void;
  roomState: (roomInfo: RoomInfo) => void;
  gameState: (gameInfo: GamePageInfo) => void;
  startGame: (gameId: number) => void;
  playAnotherGame: (gameId: number) => void;
  serverEvent: (event: StateMachineEvent) => void;
  submittedPlayers: (players: string[]) => void;
  votedPlayers: (votes: { vote: Vote; user: User }[]) => void;
  error: (str: string) => void;
}

export interface ClientToServerEvents {
  connectToRoom: (data: unknown) => void;
  leaveRoom: (data: unknown) => void;
  initiateGame: (code: unknown) => void;
  initiatePlayAnotherGame: (code: unknown) => void;
  clientEvent: (data: unknown) => void;
  generationSubmitted: (data: unknown) => void;
  voteSubmitted: (data: unknown) => void;
}

export type UserVote = { vote: Vote; user: User };

export type GameRoundGeneration = {
  generation: Generation;
  question: {
    id: number;
    text: string;
    round: number;
    gameId: number;
    player1: string;
    player2: string;
    createdAt: Date;
  };
  user: User;
};

export type QuestionGenerations = {
  question: Question;
  player1: User;
  player1Generation: Generation;
  player2: User;
  player2Generation: Generation;
};

export type GamePageInfo = {
  hostId: string | null;
  game: Game;
  players: User[];
  questions: {
    id: number;
    text: string;
    round: number;
    gameId: number;
    player1: string;
    player2: string;
    createdAt: Date;
  }[];
  gameRoundGenerations: GameRoundGeneration[];
  submittedPlayers: string[];
  votedPlayers: UserVote[];
  faceOffComplete: boolean;
};
