import { asc, desc, eq, sql, and, isNull } from "drizzle-orm";
import type { NewGame, User, Vote, Game } from "database";
import {
  db,
  games,
  generations,
  usersToGames,
  users,
  rooms,
  questionsToGames,
  questions,
  votes,
} from "database";
import {
  getFaceOffGenerations,
  getGameRoundGenerations,
  getSubmittedPlayers,
} from "./generation.service";
import { getVotesByGameRound, getVotesByQuestionId } from "./vote.service";
import { getPersistedFaceOffProgress, requireFirst } from "../utils";

export async function createGame({ code }: { code: string }) {
  const newGame: NewGame = {
    state: "START_GAME",
    roomCode: code,
    round: 1,
  };
  const createRoom = await db.insert(games).values(newGame).returning();

  return requireFirst(createRoom, "Failed to create game");
}

export async function getActiveGameForRoom({ roomCode }: { roomCode: string }) {
  const activeGames = await db
    .select()
    .from(games)
    .where(and(eq(games.roomCode, roomCode), isNull(games.completedAt)))
    .orderBy(desc(games.id))
    .limit(1);

  return activeGames[0] ?? null;
}

export async function getGameInfo({ gameId }: { gameId: number }) {
  const getGame = await db.select().from(games).where(eq(games.id, gameId));

  if (getGame.length === 0) {
    return null;
  }

  const game = requireFirst(
    getGame,
    `Game with id ${String(gameId)} was not found`,
  );

  const players = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.nickname,
      nickname: users.nickname,
      emailVerified: users.emailVerified,
      image: users.image,
      createdAt: users.createdAt,
    })
    .from(usersToGames)
    .innerJoin(users, eq(usersToGames.userId, users.id))
    .where(eq(usersToGames.gameId, game.id));

  return {
    game,
    players,
  };
}

export async function getGamePageInfo({
  game,
  players,
}: {
  game: Game;
  players: User[];
}) {
  const hostResponse = await db
    .select({ hostId: rooms.hostId })
    .from(rooms)
    .where(eq(rooms.code, game.roomCode));
  const hostId = hostResponse[0]?.hostId ?? null;

  const gameQuestions = await db
    .select({
      id: questions.id,
      text: questions.text,
      round: questionsToGames.round,
      gameId: questionsToGames.gameId,
      player1: questionsToGames.player1,
      player2: questionsToGames.player2,
      createdAt: questionsToGames.createdAt,
    })
    .from(questionsToGames)
    .innerJoin(questions, eq(questions.id, questionsToGames.questionId))
    .where(eq(questionsToGames.gameId, game.id))
    .orderBy(asc(questionsToGames.round), asc(questionsToGames.createdAt));

  const gameRoundGenerations = await getGameRoundGenerations({
    gameId: game.id,
    round: game.round,
  });

  let submittedPlayers: string[] = [];
  let votedPlayers: { user: User; vote: Vote }[] = [];

  if (gameRoundGenerations.length > 0) {
    // Grab only the generations where selected is true because those are the ones that are submitted for face-offs.
    submittedPlayers = getSubmittedPlayers({
      faceOffGenerations: gameRoundGenerations.filter(
        (generation) => generation.generation.selected,
      ),
    });
    votedPlayers = await getVotesByGameRound({
      gameId: game.id,
      round: game.round,
    });
  }
  return {
    hostId,
    game: game,
    players: players,
    questions: gameQuestions,
    gameRoundGenerations,
    submittedPlayers,
    votedPlayers,
    faceOffComplete: await isCurrentFaceOffComplete({
      game,
      playerCount: players.length,
    }),
  };
}

async function isCurrentFaceOffComplete({
  game,
  playerCount,
}: {
  game: Game;
  playerCount: number;
}) {
  const progress = getPersistedFaceOffProgress(game.state);
  if (!progress.inFaceOff) {
    return false;
  }

  const faceOffGenerations = await getFaceOffGenerations({
    gameId: game.id,
    round: game.round,
  });
  const questionIds = [
    ...new Set(
      faceOffGenerations.map((generation) => generation.generation.questionId),
    ),
  ];
  const questionId = questionIds[progress.questionIdx];
  if (questionId === undefined) {
    return false;
  }

  const questionVotes = await getVotesByQuestionId({
    questionId,
    gameId: game.id,
  });
  const totalNeeded = playerCount - 2;
  return questionVotes.length >= totalNeeded && questionVotes.length > 0;
}

export async function updateGame({
  state,
  gameId,
  round,
  completedAt,
}: {
  state: string;
  gameId: number;
  round: number;
  completedAt?: Date | undefined;
}) {
  const updatedGame = await db
    .update(games)
    .set({ state, round, completedAt })
    .where(eq(games.id, gameId))
    .returning();

  return requireFirst(updatedGame, "Failed to update game");
}

export async function getLeaderboardById({ gameId }: { gameId: number }) {
  const userListOrderedByPoints = await db
    .select({
      user: users,
      points: usersToGames.points,
    })
    .from(users)
    .innerJoin(usersToGames, eq(users.id, usersToGames.userId))
    .where(eq(usersToGames.gameId, gameId))
    .orderBy(desc(usersToGames.points));

  let standing = 0;
  const userListWithStandings = userListOrderedByPoints.map((result, i) => {
    const previous = userListOrderedByPoints[i - 1];
    if (i === 0 || previous?.points !== result.points) {
      standing++;
    }

    return {
      ...result,
      standing,
    };
  });

  const allGenerations = await db
    .select({
      question: questions,
      generation: generations,
      user: users,
      voteCount: sql<number>`count(${votes.id})::int`,
    })
    .from(generations)
    .innerJoin(questions, eq(generations.questionId, questions.id))
    .innerJoin(users, eq(generations.userId, users.id))
    .leftJoin(votes, eq(generations.id, votes.generationId))
    .where(and(eq(generations.gameId, gameId), eq(generations.selected, true)))
    .groupBy(generations.id, questions.id, users.id);

  return {
    leaderboard: userListWithStandings,
    allGenerations,
  };
}

export async function addUsersToGame({
  players,
  gameId,
}: {
  players: User[];
  gameId: number;
}) {
  const usersToGame = await db
    .insert(usersToGames)
    .values(
      players.map((player) => {
        return { userId: player.id, gameId };
      }),
    )
    .returning();

  return usersToGame;
}
