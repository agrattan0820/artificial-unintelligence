import { eq } from "drizzle-orm";
import { db, usersToGames, type Generation, type Vote } from "database";
import { getGameInfo } from "./game.service";
import {
  getFaceOffGenerations,
  mapGenerationsByQuestion,
} from "./generation.service";
import { getVotesByQuestionId } from "./vote.service";
import { getGameStateValue } from "../utils";
import { isRecord } from "../parse";

export const ROOM_PHASES = [
  "connectingToMainframe",
  "connectionEstablished",
  "prompt",
  "promptSubmitted",
  "promptDone",
  "faceOff",
  "faceOffResults",
  "nextRound",
  "winnerLeadUp",
  "winner",
  "leaderboard",
] as const;
export type RoomPhase = (typeof ROOM_PHASES)[number];
type RoomSnapshotBase = {
  gameId: number;
  players: { id: string; nickname: string; score: number }[];
  round: number;
  questionIdx: number;
};
type FaceOffSnapshot = {
  questionId: number;
  questionText: string;
  player1Id: string;
  player2Id: string;
  generations: Pick<Generation, "id" | "userId" | "text" | "imageUrl">[];
  votes: Pick<Vote, "userId" | "generationId">[];
};

export type RoomSnapshot = RoomSnapshotBase &
  (
    | { phase: Exclude<RoomPhase, "faceOff" | "faceOffResults"> }
    | { phase: "faceOff" | "faceOffResults"; faceOff: FaceOffSnapshot }
  );

function readPhase(state: string): { phase: RoomPhase; questionIdx: number } {
  if (state === "START_GAME") {
    return { phase: "connectingToMainframe", questionIdx: 0 };
  }
  const phase = getGameStateValue(state);
  const parsed: unknown = JSON.parse(state);
  if (
    !(ROOM_PHASES as readonly string[]).includes(phase) ||
    !isRecord(parsed) ||
    !isRecord(parsed.context) ||
    typeof parsed.context.questionIdx !== "number"
  ) {
    throw new Error("Invalid game state payload");
  }
  return { phase: phase as RoomPhase, questionIdx: parsed.context.questionIdx };
}

export async function buildRoomSnapshot(
  gameId: number,
): Promise<RoomSnapshot | null> {
  const gameInfo = await getGameInfo({ gameId });
  if (!gameInfo) return null;

  const { game, players } = gameInfo;
  const { phase, questionIdx } = readPhase(game.state);
  const scores = await db
    .select()
    .from(usersToGames)
    .where(eq(usersToGames.gameId, game.id));
  const scoreByUserId = new Map(scores.map((row) => [row.userId, row.points]));
  const base = {
    gameId: game.id,
    players: players.map((player) => ({
      id: player.id,
      nickname: player.nickname,
      score: scoreByUserId.get(player.id) ?? 0,
    })),
    round: game.round,
    questionIdx,
  };

  if (phase !== "faceOff" && phase !== "faceOffResults") {
    return { ...base, phase };
  }

  const current = mapGenerationsByQuestion({
    faceOffGenerations: await getFaceOffGenerations({
      gameId: game.id,
      round: game.round,
    }),
  })[questionIdx];
  if (!current) throw new Error("Current face-off question was not found");
  const votes = await getVotesByQuestionId({
    questionId: current.question.id,
    gameId: game.id,
  });

  return {
    ...base,
    phase,
    faceOff: {
      questionId: current.question.id,
      questionText: current.question.text,
      player1Id: current.player1.id,
      player2Id: current.player2.id,
      generations: [current.player1Generation, current.player2Generation].map(
        (generation) => ({
          id: generation.id,
          userId: generation.userId,
          text: generation.text,
          imageUrl: generation.imageUrl,
        }),
      ),
      votes: votes.map(({ user, vote }) => ({
        userId: user.id,
        generationId: vote.generationId,
      })),
    },
  };
}
