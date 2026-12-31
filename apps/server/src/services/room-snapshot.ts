import { eq } from "drizzle-orm";
import type { RoomPhase, RoomSnapshot } from "database";
import { db, usersToGames } from "database";
import { getGameInfo } from "./game.service";
import {
  getFaceOffGenerations,
  mapGenerationsByQuestion,
} from "./generation.service";
import { getVotesByQuestionId } from "./vote.service";
import { getGameStateValue } from "../utils";
import { isRecord } from "../parse";

const ROOM_PHASES: readonly RoomPhase[] = [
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
];

function isRoomPhase(value: string): value is RoomPhase {
  return (ROOM_PHASES as readonly string[]).includes(value);
}

function readPhase(state: string): { phase: RoomPhase; questionIdx: number } {
  if (state === "START_GAME") {
    return { phase: "connectingToMainframe", questionIdx: 0 };
  }
  const phase = getGameStateValue(state);
  const parsed: unknown = JSON.parse(state);
  if (
    !isRoomPhase(phase) ||
    !isRecord(parsed) ||
    !isRecord(parsed.context) ||
    typeof parsed.context.questionIdx !== "number"
  ) {
    throw new Error("Invalid game state payload");
  }
  return { phase, questionIdx: parsed.context.questionIdx };
}

export async function buildRoomSnapshot(
  gameId: number,
): Promise<RoomSnapshot | null> {
  const gameInfo = await getGameInfo({ gameId });
  if (!gameInfo) return null;

  const { game, players } = gameInfo;
  const { phase, questionIdx } = readPhase(game.state);
  const scores = await db
    .select({ userId: usersToGames.userId, points: usersToGames.points })
    .from(usersToGames)
    .where(eq(usersToGames.gameId, game.id));
  const scoreByUserId = new Map(scores.map((row) => [row.userId, row.points]));
  const snapshotPlayers = players.map((player) => ({
    id: player.id,
    nickname: player.nickname,
    score: scoreByUserId.get(player.id) ?? 0,
  }));
  const base = {
    version:
      game.round * 1_000 +
      questionIdx * 10 +
      snapshotPlayers.reduce((sum, player) => sum + player.score, 0),
    gameId: game.id,
    roomCode: game.roomCode,
    players: snapshotPlayers,
    round: game.round,
    questionIdx,
    phaseEndsAt: null,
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
        ({ id, userId, text, imageUrl }) => ({ id, userId, text, imageUrl }),
      ),
      votes: votes.map((entry) => ({
        userId: entry.user.id,
        generationId: entry.vote.generationId,
      })),
    },
  };
}
