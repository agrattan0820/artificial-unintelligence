import {
  TIE_WINNER,
  type PairwiseJudgment,
  type PanelStats,
  type Rating,
  type ResolvedMatch,
} from "./types.js";

export const DEFAULT_ELO = 1500;
export const ELO_K = 32;

export function pairKey(leftId: string, rightId: string): string {
  return leftId < rightId ? `${leftId}|${rightId}` : `${rightId}|${leftId}`;
}

export function expectedScore(rating: number, opponent: number): number {
  return 1 / (1 + 10 ** ((opponent - rating) / 400));
}

export function updateElo(
  rating: number,
  opponent: number,
  score: 0 | 0.5 | 1,
  k = ELO_K,
): number {
  return rating + k * (score - expectedScore(rating, opponent));
}

export function pairSwiss(
  ids: readonly string[],
  elo: ReadonlyMap<string, number>,
  played: ReadonlySet<string>,
): Array<readonly [string, string]> {
  const sorted = [...ids].sort((left, right) => {
    const delta =
      (elo.get(right) ?? DEFAULT_ELO) - (elo.get(left) ?? DEFAULT_ELO);
    return delta !== 0 ? delta : left.localeCompare(right);
  });
  const unpaired = new Set(sorted);
  const pairs: Array<readonly [string, string]> = [];

  for (const id of sorted) {
    if (!unpaired.has(id)) {
      continue;
    }
    unpaired.delete(id);
    let partner: string | undefined;
    for (const other of sorted) {
      if (!unpaired.has(other)) {
        continue;
      }
      if (!played.has(pairKey(id, other))) {
        partner = other;
        break;
      }
    }
    if (partner === undefined) {
      for (const other of sorted) {
        if (unpaired.has(other)) {
          partner = other;
          break;
        }
      }
    }
    if (partner !== undefined) {
      unpaired.delete(partner);
      pairs.push([id, partner]);
    }
  }

  return pairs;
}

export function unpairedId(
  ids: readonly string[],
  pairs: readonly (readonly [string, string])[],
): string | undefined {
  const paired = new Set(pairs.flatMap(([left, right]) => [left, right]));
  return ids.find((id) => !paired.has(id));
}

export function applyBye(ratings: Map<string, Rating>, id: string): void {
  const current = ratings.get(id);
  if (current === undefined) {
    throw new Error("Missing rating for bye recipient");
  }
  ratings.set(id, {
    id,
    elo: updateElo(current.elo, DEFAULT_ELO, 1),
    wins: current.wins + 1,
    losses: current.losses,
    ties: current.ties,
    games: current.games + 1,
  });
}

export function shouldSwapOrder(
  leftId: string,
  rightId: string,
  round: number,
  seed: number,
): boolean {
  const key = `${String(seed)}:${String(round)}:${pairKey(leftId, rightId)}`;
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 33 + key.charCodeAt(i)) >>> 0;
  }
  return hash % 2 === 1;
}

export function resolvePositionSwap(
  forward: PairwiseJudgment,
  swapped: PairwiseJudgment,
): { winnerId: string; positionBias: boolean } {
  if (forward.winnerId === swapped.winnerId) {
    return { winnerId: forward.winnerId, positionBias: false };
  }
  const forwardPickedLeft = forward.winnerId === forward.leftId;
  const swappedPickedLeft = swapped.winnerId === swapped.leftId;
  if (
    forward.winnerId !== TIE_WINNER &&
    swapped.winnerId !== TIE_WINNER &&
    forwardPickedLeft &&
    swappedPickedLeft
  ) {
    return { winnerId: TIE_WINNER, positionBias: true };
  }
  if (forward.winnerId === TIE_WINNER) {
    return { winnerId: swapped.winnerId, positionBias: false };
  }
  if (swapped.winnerId === TIE_WINNER) {
    return { winnerId: forward.winnerId, positionBias: false };
  }
  return { winnerId: TIE_WINNER, positionBias: false };
}

export function majorityWinner(judgments: readonly PairwiseJudgment[]): string {
  const votes = new Map<string, number>();
  for (const judgment of judgments) {
    votes.set(judgment.winnerId, (votes.get(judgment.winnerId) ?? 0) + 1);
  }
  let bestId = TIE_WINNER;
  let bestVotes = 0;
  let tied = false;
  for (const [id, count] of votes) {
    if (count > bestVotes) {
      bestId = id;
      bestVotes = count;
      tied = false;
    } else if (count === bestVotes) {
      tied = true;
    }
  }
  return tied ? TIE_WINNER : bestId;
}

export function applyMatch(
  ratings: Map<string, Rating>,
  leftId: string,
  rightId: string,
  winnerId: string,
): void {
  const left = ratings.get(leftId);
  const right = ratings.get(rightId);
  if (left === undefined || right === undefined) {
    throw new Error("Missing rating for match participant");
  }

  const leftScore: 0 | 0.5 | 1 =
    winnerId === TIE_WINNER ? 0.5 : winnerId === leftId ? 1 : 0;
  const rightScore: 0 | 0.5 | 1 =
    winnerId === TIE_WINNER ? 0.5 : winnerId === rightId ? 1 : 0;

  ratings.set(leftId, {
    id: leftId,
    elo: updateElo(left.elo, right.elo, leftScore),
    wins: left.wins + (leftScore === 1 ? 1 : 0),
    losses: left.losses + (leftScore === 0 ? 1 : 0),
    ties: left.ties + (leftScore === 0.5 ? 1 : 0),
    games: left.games + 1,
  });
  ratings.set(rightId, {
    id: rightId,
    elo: updateElo(right.elo, left.elo, rightScore),
    wins: right.wins + (rightScore === 1 ? 1 : 0),
    losses: right.losses + (rightScore === 0 ? 1 : 0),
    ties: right.ties + (rightScore === 0.5 ? 1 : 0),
    games: right.games + 1,
  });
}

export function initialRatings(ids: readonly string[]): Map<string, Rating> {
  const ratings = new Map<string, Rating>();
  for (const id of ids) {
    ratings.set(id, {
      id,
      elo: DEFAULT_ELO,
      wins: 0,
      losses: 0,
      ties: 0,
      games: 0,
    });
  }
  return ratings;
}

export function rankRatings(ratings: Iterable<Rating>): Rating[] {
  return [...ratings].sort((left, right) => {
    if (right.elo !== left.elo) {
      return right.elo - left.elo;
    }
    return left.id.localeCompare(right.id);
  });
}

export function panelStats(matches: readonly ResolvedMatch[]): PanelStats {
  let unanimous = 0;
  let disagreements = 0;
  let positionBiasTies = 0;
  for (const match of matches) {
    const winners = new Set(
      match.judgments.map((judgment) => judgment.winnerId),
    );
    if (winners.size <= 1) {
      unanimous += 1;
    } else {
      disagreements += 1;
    }
    if (match.positionBias) {
      positionBiasTies += 1;
    }
  }
  const total = matches.length;
  return {
    matches: total,
    unanimous,
    disagreements,
    positionBiasTies,
    agreementRate: total === 0 ? 1 : unanimous / total,
  };
}

export function bradleyTerryScores(
  ids: readonly string[],
  matches: readonly ResolvedMatch[],
  iterations = 25,
): Map<string, number> {
  const strengths = new Map<string, number>();
  for (const id of ids) {
    strengths.set(id, 1);
  }

  for (let step = 0; step < iterations; step += 1) {
    const next = new Map<string, number>();
    for (const id of ids) {
      let wins = 0.5;
      let denom = 0;
      for (const match of matches) {
        if (match.leftId !== id && match.rightId !== id) {
          continue;
        }
        const opponent = match.leftId === id ? match.rightId : match.leftId;
        const self = strengths.get(id) ?? 1;
        const other = strengths.get(opponent) ?? 1;
        if (match.winnerId === id) {
          wins += 1;
        } else if (match.winnerId === TIE_WINNER) {
          wins += 0.5;
        }
        denom += 1 / (self + other);
      }
      next.set(id, denom === 0 ? 1 : wins / denom);
    }
    const values = [...next.values()];
    const mean =
      values.reduce((sum, value) => sum + value, 0) /
      Math.max(values.length, 1);
    for (const id of ids) {
      strengths.set(id, (next.get(id) ?? 1) / (mean === 0 ? 1 : mean));
    }
  }

  return strengths;
}
