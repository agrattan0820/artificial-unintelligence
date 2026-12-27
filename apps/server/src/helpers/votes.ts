import type { Generation } from "database";
import type { UserVote } from "../types";

export function createVoteMap({
  generations,
  userVotes,
}: {
  generations: Generation[];
  userVotes: UserVote[];
}) {
  const userGenerationMap = generations.reduce<Record<number, string>>(
    (acc, curr) => {
      acc[curr.id] = curr.userId;
      return acc;
    },
    {},
  );

  const voteMap = userVotes.reduce<Record<string, number>>((acc, curr) => {
    const userId = userGenerationMap[curr.vote.generationId];
    if (!userId) {
      return acc;
    }

    acc[userId] = (acc[userId] ?? 0) + 1;

    return acc;
  }, {});

  return voteMap;
}

/**
 * The scoring system (along with the rest of the game) is
 * inspired by Quiplash from the Jackbox Party Pack
 *
 * Source: https://jackboxgames.fandom.com/wiki/Quiplash_(series)
 */
export function accumulateFaceOffPoints({
  playerIds,
  faceOffs,
}: {
  playerIds: string[];
  faceOffs: { voteMap: Record<string, number>; totalVotes: number }[];
}): Record<string, number> {
  const points = playerIds.reduce<Record<string, number>>((acc, playerId) => {
    acc[playerId] = 0;
    return acc;
  }, {});

  for (const faceOff of faceOffs) {
    if (faceOff.totalVotes <= 0) {
      continue;
    }

    for (const playerId of playerIds) {
      points[playerId] = calculateVotePoints({
        previousPointsValue: points[playerId] ?? 0,
        userVoteCount: faceOff.voteMap[playerId] ?? 0,
        totalVotes: faceOff.totalVotes,
      });
    }
  }

  return points;
}

export function calculateVotePoints({
  previousPointsValue,
  userVoteCount,
  totalVotes,
}: {
  previousPointsValue: number;
  userVoteCount: number;
  totalVotes: number;
}) {
  const pointsPerOnePercent = 10;

  const percentage = Math.round((userVoteCount / totalVotes) * 100);
  const newPointsValue = previousPointsValue + percentage * pointsPerOnePercent;

  return newPointsValue;
}
